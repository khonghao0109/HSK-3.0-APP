import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import {
  importMeaningBatch,
  loadHsk1LexiconFromDb,
  MeaningImportError,
  type MeaningImportPlan,
  rollbackMeaningBatch,
} from '../content-hsk1/import-meaning-batch';
import {
  batchIdOfDataSource,
  comparablePinyin,
  hanOnly,
  type MeaningLexicon,
  type MeaningBatch,
  meaningBatchContentSha256,
  type MeaningBatchIssue,
  validateMeaningBatch,
} from '../content-hsk1/meaning-batch';

import { lockActiveCmsActor } from './cms-actor-lock';
import { assertAdminActor, CmsActor, runCmsMutation } from './cms-workflow';
import { pageMeta } from './course-authoring.service';
import {
  AdminMeaningBatchesQueryDto,
  ApproveMeaningBatchDto,
  RejectMeaningBatchDto,
  RollbackMeaningBatchDto,
  UploadMeaningBatchDto,
} from './dto/meaning-batch-admin.dto';
import { parseImportIdempotencyKey } from './exercise-import/exercise-import.service';

type MutationContext = { correlationId: string };

type JobSummary = {
  batch: MeaningBatch;
  contentSha256: string;
  issues: MeaningBatchIssue[];
  plan?: MeaningImportPlan;
  lastError?: string;
  rejection?: { by: number; at: string; note: string };
  rollback?: {
    by: number;
    at: string;
    reason: string;
    counts: { examples: number; meanings: number };
  };
};

/** One lock for every meaning-batch mutation: uploads, approvals and rollbacks never interleave. */
const MEANING_BATCH_ADVISORY_LOCK_KEY = 5_300_412;
const TX_OPTIONS = { maxWait: 5_000, timeout: 30_000 };

const PERSON = { select: { id: true, name: true } } as const;
const JOB_SELECT = {
  id: true,
  status: true,
  idempotencyKey: true,
  fileName: true,
  fileChecksum: true,
  totalRows: true,
  importedRows: true,
  dataSourceId: true,
  summary: true,
  createdById: true,
  createdAt: true,
  reviewedAt: true,
  createdBy: PERSON,
  reviewedBy: PERSON,
} satisfies Prisma.ImportJobSelect;
type JobRow = Prisma.ImportJobGetPayload<{ select: typeof JOB_SELECT }>;

/**
 * `entityType: word` is also the word import (M5.4, summary without `batch`),
 * whose jobs are not meaning batches.
 */
const MEANING_JOB = {
  entityType: 'word',
  summary: { path: ['batch', 'batchId'], string_starts_with: '' },
} satisfies Prisma.ImportJobWhereInput;

const PENDING_REVIEW: MeaningBatch['review'] = {
  status: 'pending',
  reviewer: null,
  reviewedAt: null,
  contentSha256: null,
  notes: [],
};

/** Stored in data that account anonymization does not reach: never an email. */
const displayName = (user: { id: number; name: string | null }) => {
  const name = user.name?.trim();
  return name && !name.includes('@') ? name : `admin #${user.id}`;
};

const person = (user: JobRow['createdBy']) =>
  user ? { id: user.id, name: displayName(user) } : null;

/** `summary` is always written by this service as a `JobSummary`. */
function summaryOf(job: { summary: Prisma.JsonValue }): JobSummary {
  const summary = job.summary;
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    throw new ConflictException('Meaning batch summary is missing.');
  }
  return summary as JobSummary;
}

/**
 * Câu ví dụ (chữ Hán) của các lô nghĩa HSK1 khác đang nạp; rollback xoá
 * WordExample nên chỉ còn lô đang sống.
 */
async function loadedExampleKeys(
  tx: Prisma.TransactionClient,
  ownCode: string,
): Promise<Set<string>> {
  const rows = await tx.wordExample.findMany({
    where: {
      dataSource: {
        code: { startsWith: 'HSK30_VI_HSK1_B', not: ownCode },
      },
    },
    select: { hanzi: true },
  });
  return new Set(rows.map((row) => hanOnly(row.hanzi) ?? row.hanzi));
}

/** Ngày duyệt ghi theo giờ Việt Nam như file CLI (YYYY-MM-DD). */
const hcmDate = (at: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(at);

function conflict(code: string, message: string): ConflictException {
  return new ConflictException({ code, message });
}

function jobRow(job: JobRow) {
  const summary = summaryOf(job);
  const review = summary.batch.review;
  return {
    id: job.id,
    batchId: summary.batch.batchId,
    dataSourceCode: summary.batch.dataSource.code,
    fileName: job.fileName,
    entries: job.totalRows,
    createdBy: person(job.createdBy),
    createdAt: job.createdAt,
    status: job.status as string,
    reviewer: review.status === 'approved' ? review.reviewer : null,
    reviewedAt: review.status === 'approved' ? review.reviewedAt : null,
    origin: 'cms' as const,
  };
}

/**
 * M1.2a (Q460, Q185, Q89): admin duyệt cả lô nghĩa tiếng Việt như
 * `content:import:meanings`. Luật nội dung, hash và nạp/gỡ dùng lại đúng hàm
 * của CLI; người duyệt là admin đang đăng nhập (không bao giờ là AI), tự duyệt
 * lô mình tải lên được nhưng trả `selfApproved` để UI cảnh báo.
 */
@Injectable()
export class MeaningBatchAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: CmsActor, query: AdminMeaningBatchesQueryDto) {
    assertAdminActor(actor);
    // shortcut: merges every job and CLI source in memory; there are dozens of
    // batches (one per ~50 words). Move to SQL UNION if that grows past ~1 000.
    const [jobs, sources] = await Promise.all([
      this.prisma.importJob.findMany({
        where: MEANING_JOB,
        select: JOB_SELECT,
      }),
      this.prisma.dataSource.findMany({
        where: { code: { startsWith: 'HSK30_VI_' } },
        select: {
          code: true,
          importJobs: {
            where: MEANING_JOB,
            select: { status: true, fileChecksum: true },
          },
          contentHash: true,
          notes: true,
          createdAt: true,
          createdBy: PERSON,
          _count: { select: { wordMeanings: true } },
        },
      }),
    ]);
    // A source is a CLI row unless a CMS job explains its current state: never
    // touched by CMS, or loaded content that no `completed` job imported (CLI reload).
    const cliSources = sources.filter(
      (source) =>
        source.importJobs.length === 0 ||
        (source.contentHash !== null &&
          !source.importJobs.some(
            (job) =>
              job.status === 'completed' &&
              job.fileChecksum === source.contentHash,
          )),
    );
    const rows = [
      ...jobs.map(jobRow),
      ...cliSources.map((source) => {
        const reviews = [
          ...(source.notes ?? '').matchAll(
            /Người duyệt: (.+?); ngày duyệt: (\d{4}-\d{2}-\d{2})/gu,
          ),
        ];
        const last = reviews[reviews.length - 1];
        return {
          id: null,
          batchId: batchIdOfDataSource(source.code),
          dataSourceCode: source.code,
          fileName: null,
          entries: source._count.wordMeanings,
          createdBy: person(source.createdBy),
          createdAt: source.createdAt,
          status: source.contentHash === null ? 'rolled_back' : 'approved',
          reviewer: last?.[1] ?? null,
          reviewedAt: last?.[2] ?? null,
          origin: 'cli' as const,
        };
      }),
    ]
      .filter((row) => !query.status || row.status === query.status)
      .sort(
        (a, b) =>
          b.createdAt.getTime() - a.createdAt.getTime() ||
          (b.id ?? 0) - (a.id ?? 0),
      );
    const start = (query.page - 1) * query.limit;
    return {
      success: true as const,
      data: rows.slice(start, start + query.limit),
      meta: pageMeta(query, rows.length),
    };
  }

  async upload(
    actor: CmsActor,
    dto: UploadMeaningBatchDto,
    rawIdempotencyKey: string | undefined,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    const idempotencyKey = parseImportIdempotencyKey(rawIdempotencyKey);
    // Q185: approval never comes from the file (an AI may have filled it in).
    const batch: MeaningBatch = { ...dto.batch, review: PENDING_REVIEW };
    const sha = meaningBatchContentSha256(batch);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        await this.lock(tx, actor);
        const existing = await tx.importJob.findUnique({
          where: { idempotencyKey },
          select: JOB_SELECT,
        });
        if (existing) {
          if (
            existing.createdById !== actor.id ||
            existing.fileChecksum !== sha ||
            existing.fileName !== dto.fileName
          ) {
            throw conflict(
              'IDEMPOTENCY_KEY_REUSED',
              'Idempotency-Key was already used for a different upload.',
            );
          }
          return this.uploadResult(existing, true);
        }
        const issues = validateMeaningBatch(
          batch,
          await loadHsk1LexiconFromDb(tx),
          await loadedExampleKeys(tx, batch.dataSource.code),
        );
        if (issues.some((issue) => issue.code === 'batch_level_mismatch')) {
          throw new BadRequestException({
            code: 'MEANING_BATCH_LEVEL_MISMATCH',
            message:
              'This screen only takes HSK1 batches. Load other levels with content:import:meanings.',
          });
        }
        if (issues.length === 0) {
          const [job, source] = await Promise.all([
            tx.importJob.findFirst({
              where: {
                entityType: 'word',
                fileChecksum: sha,
                status: 'ready',
              },
              select: { id: true },
            }),
            tx.dataSource.findFirst({
              where: { code: batch.dataSource.code, contentHash: sha },
              select: { id: true },
            }),
          ]);
          if (job || source) {
            throw conflict(
              'MEANING_BATCH_DUPLICATE',
              'This batch content is already waiting for review or loaded.',
            );
          }
        }
        const summary: JobSummary = { batch, contentSha256: sha, issues };
        const created = await tx.importJob.create({
          data: {
            createdById: actor.id,
            entityType: 'word',
            status: issues.length === 0 ? 'ready' : 'failed',
            idempotencyKey,
            fileName: dto.fileName,
            fileChecksum: sha,
            totalRows: batch.entries.length,
            validRows: issues.length === 0 ? batch.entries.length : 0,
            errorRows: issues.length === 0 ? 0 : batch.entries.length,
            summary: summary,
          },
          select: JOB_SELECT,
        });
        await this.audit(
          tx,
          actor,
          context,
          'meaning_batch.uploaded',
          String(created.id),
          {
            importJobId: created.id,
            dataSourceCode: batch.dataSource.code,
            contentSha256: sha,
            status: created.status,
            issues: issues.length,
          },
        );
        return this.uploadResult(created, false);
      }, TX_OPTIONS),
    );
  }

  async detail(actor: CmsActor, id: number) {
    assertAdminActor(actor);
    const job = await this.findJob(this.prisma, id);
    const summary = summaryOf(job);
    const lexicon = await loadHsk1LexiconFromDb(this.prisma);
    let plan: MeaningImportPlan | null = null;
    let planError: string | null = null;
    if (summary.issues.length === 0) {
      try {
        plan = await importMeaningBatch(
          this.prisma,
          {
            ...summary.batch,
            review: {
              ...PENDING_REVIEW,
              status: 'approved',
              reviewer: 'preview',
              reviewedAt: hcmDate(new Date()),
              contentSha256: summary.contentSha256,
            },
          },
          lexicon,
          { fileName: job.fileName, dryRun: true },
        );
      } catch (error) {
        if (!(error instanceof MeaningImportError)) throw error;
        planError = error.message;
      }
    }
    return {
      success: true as const,
      data: {
        ...jobRow(job),
        contentSha256: summary.contentSha256,
        issues: summary.issues,
        lastError: summary.lastError ?? null,
        rejection: summary.rejection ?? null,
        rollback: summary.rollback ?? null,
        reviewedBy: person(job.reviewedBy),
        batch: summary.batch,
        plan,
        planError,
        diff: await this.diff(summary.batch, lexicon),
      },
    };
  }

  async approve(
    actor: CmsActor,
    id: number,
    dto: ApproveMeaningBatchDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    try {
      return await runCmsMutation(() =>
        this.prisma.$transaction(async (tx) => {
          const reviewer = await this.lock(tx, actor);
          const job = await this.findJob(tx, id);
          if (job.fileChecksum !== dto.contentSha256) {
            throw conflict(
              'MEANING_BATCH_HASH_MISMATCH',
              'The batch changed since it was reviewed; reload it.',
            );
          }
          // Claim: only a `ready` job moves on, so a second approval cannot import twice.
          const claimed = await tx.importJob.updateMany({
            where: { id, status: 'ready' },
            data: { status: 'importing', startedAt: new Date() },
          });
          if (claimed.count !== 1) {
            throw conflict(
              'MEANING_BATCH_NOT_READY',
              'Only a batch waiting for review can be approved.',
            );
          }
          const now = new Date();
          const summary = summaryOf(job);
          const batch: MeaningBatch = {
            ...summary.batch,
            review: {
              status: 'approved',
              reviewer: displayName(reviewer),
              reviewedAt: hcmDate(now),
              contentSha256: job.fileChecksum,
              notes: [],
            },
          };
          let plan: MeaningImportPlan;
          try {
            const lexicon = await loadHsk1LexiconFromDb(tx);
            // Như `content:check:meanings`: câu ví dụ không trùng lô khác đang nạp.
            const issues = validateMeaningBatch(
              batch,
              lexicon,
              await loadedExampleKeys(tx, batch.dataSource.code),
            );
            if (issues.length > 0) {
              throw new MeaningImportError(
                issues
                  .map((i) => `${i.code} ${i.path} ${i.message}`)
                  .join('\n'),
              );
            }
            plan = await importMeaningBatch(tx, batch, lexicon, {
              fileName: job.fileName,
              dryRun: false,
            });
          } catch (error) {
            if (!(error instanceof MeaningImportError)) throw error;
            throw conflict('MEANING_BATCH_IMPORT_FAILED', error.message);
          }
          const source = await tx.dataSource.findUniqueOrThrow({
            where: { code: batch.dataSource.code },
            select: { id: true },
          });
          await tx.importJob.update({
            where: { id },
            data: {
              status: 'completed',
              completedAt: now,
              reviewedById: actor.id,
              reviewedAt: now,
              importedRows: plan.meaningsToCreate,
              dataSourceId: source.id,
              summary: {
                ...summary,
                batch,
                plan,
                lastError: undefined,
              },
            },
          });
          const selfApproved = job.createdById === actor.id;
          await this.audit(
            tx,
            actor,
            context,
            'meaning_batch.approved',
            String(id),
            {
              importJobId: id,
              dataSourceId: source.id,
              dataSourceCode: batch.dataSource.code,
              contentSha256: job.fileChecksum,
              reviewer: batch.review.reviewer,
              reviewedAt: batch.review.reviewedAt,
              selfApproved,
              meaningsCreated: plan.meaningsToCreate,
              examplesCreated: plan.examplesToCreate,
            },
          );
          return {
            success: true as const,
            data: {
              id,
              plan,
              reviewer: batch.review.reviewer,
              reviewedAt: batch.review.reviewedAt,
              selfApproved,
            },
          };
        }, TX_OPTIONS),
      );
    } catch (error) {
      // The transaction rolled back (job is `ready` again); keep why for the UI.
      if (
        error instanceof ConflictException &&
        (error.getResponse() as { code?: string }).code ===
          'MEANING_BATCH_IMPORT_FAILED'
      ) {
        const job = await this.findJob(this.prisma, id);
        await this.prisma.importJob.updateMany({
          where: { id, status: 'ready' },
          data: {
            summary: {
              ...summaryOf(job),
              lastError: error.message,
            },
          },
        });
      }
      throw error;
    }
  }

  async reject(
    actor: CmsActor,
    id: number,
    dto: RejectMeaningBatchDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        await this.lock(tx, actor);
        const job = await this.findJob(tx, id);
        const rejection = {
          by: actor.id,
          at: new Date().toISOString(),
          note: dto.note,
        };
        const updated = await tx.importJob.updateMany({
          where: { id, status: { in: ['ready', 'failed'] } },
          data: {
            status: 'cancelled',
            summary: {
              ...summaryOf(job),
              rejection,
            },
          },
        });
        if (updated.count !== 1) {
          throw conflict(
            'MEANING_BATCH_NOT_READY',
            'Only a batch waiting for review can be rejected.',
          );
        }
        await this.audit(
          tx,
          actor,
          context,
          'meaning_batch.rejected',
          String(id),
          {
            importJobId: id,
            contentSha256: job.fileChecksum,
            note: dto.note,
          },
        );
        return {
          success: true as const,
          data: { id, status: 'cancelled' as const, rejection },
        };
      }, TX_OPTIONS),
    );
  }

  /** "Hoàn tác" theo `DataSource.code`, nên gỡ được cả lô nạp qua CLI. */
  async rollback(
    actor: CmsActor,
    dto: RollbackMeaningBatchDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        await this.lock(tx, actor);
        const source = await tx.dataSource.findUnique({
          where: { code: dto.dataSourceCode },
          select: { id: true, contentHash: true },
        });
        if (!source || source.contentHash === null) {
          throw conflict(
            'MEANING_BATCH_NOT_LOADED',
            'This batch is not loaded; there is nothing to roll back.',
          );
        }
        const counts = await rollbackMeaningBatch(tx, dto.dataSourceCode, {
          dryRun: false,
        });
        // Every `completed` job of the source: a CLI rollback + CMS re-approval can leave several.
        const jobs = await tx.importJob.findMany({
          where: {
            ...MEANING_JOB,
            dataSourceId: source.id,
            status: 'completed',
          },
          orderBy: { id: 'desc' },
          select: { id: true, summary: true },
        });
        const job = jobs[0];
        const rollback = {
          by: actor.id,
          at: new Date().toISOString(),
          reason: dto.reason,
          counts,
        };
        for (const each of jobs) {
          await tx.importJob.update({
            where: { id: each.id },
            data: {
              status: 'rolled_back',
              summary: {
                ...summaryOf(each),
                rollback,
              },
            },
          });
        }
        await this.audit(
          tx,
          actor,
          context,
          'meaning_batch.rolled_back',
          job ? String(job.id) : dto.dataSourceCode,
          {
            importJobId: job?.id ?? null,
            importJobIds: jobs.map((each) => each.id),
            dataSourceId: source.id,
            dataSourceCode: dto.dataSourceCode,
            reason: dto.reason,
            ...counts,
          },
        );
        return {
          success: true as const,
          data: {
            dataSourceCode: dto.dataSourceCode,
            importJobId: job?.id ?? null,
            counts,
          },
        };
      }, TX_OPTIONS),
    );
  }

  /** Actor re-check, then the meaning-batch lock; returns the reviewer's name. */
  private async lock(tx: Prisma.TransactionClient, actor: CmsActor) {
    await lockActiveCmsActor(tx, actor.id);
    // `pg_advisory_xact_lock` returns void, which `$queryRaw` cannot read.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${MEANING_BATCH_ADVISORY_LOCK_KEY}::bigint)`;
    return tx.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { id: true, name: true },
    });
  }

  private async findJob(
    db: Prisma.TransactionClient | PrismaService,
    id: number,
  ) {
    const job = await db.importJob.findFirst({
      where: { id, ...MEANING_JOB },
      select: JOB_SELECT,
    });
    if (!job) throw new NotFoundException('Meaning batch not found.');
    return job;
  }

  private uploadResult(job: JobRow, idempotent: boolean) {
    const summary = summaryOf(job);
    return {
      success: true as const,
      data: {
        ...jobRow(job),
        contentSha256: summary.contentSha256,
        issues: summary.issues,
        idempotent,
      },
    };
  }

  /** Từng từ: nghĩa hiện có (mọi nguồn) cạnh nghĩa đề xuất của lô. */
  private async diff(batch: MeaningBatch, lexicon: MeaningLexicon) {
    const words = await this.prisma.word.findMany({
      where: {
        hanzi: { in: batch.entries.map((entry) => entry.hanzi) },
        deletedAt: null,
        wordLevels: { some: { level: { code: 'HSK1' } } },
      },
      select: {
        id: true,
        hanzi: true,
        pinyin: true,
        pinyinTone: true,
        meanings: {
          orderBy: { meaningOrder: 'asc' },
          select: {
            meaningOrder: true,
            meaningVi: true,
            meaningEn: true,
            dataSource: { select: { code: true } },
          },
        },
      },
    });
    return batch.entries.map((entry) => {
      const reading = lexicon.readings
        .get(entry.hanzi)
        ?.find(
          (r) => comparablePinyin(r.marked) === comparablePinyin(entry.pinyin),
        );
      const word = reading
        ? words.find(
            (w) =>
              w.hanzi === entry.hanzi &&
              w.pinyin === reading.pinyin &&
              w.pinyinTone === reading.tone,
          )
        : undefined;
      const current = (word?.meanings ?? []).map((m) => ({
        order: m.meaningOrder,
        meaningVi: m.meaningVi,
        meaningEn: m.meaningEn,
        source: m.dataSource?.code ?? null,
      }));
      return {
        hanzi: entry.hanzi,
        pinyin: entry.pinyin,
        wordId: word?.id ?? null,
        current,
        proposed: {
          meaningVi: entry.meaningVi,
          partOfSpeech: entry.partOfSpeech,
        },
        change: !word
          ? ('unresolved' as const)
          : current.some((m) => m.source === batch.dataSource.code)
            ? ('same-source-exists' as const)
            : ('new' as const),
        examples: entry.examples.length,
      };
    });
  }

  private audit(
    tx: Prisma.TransactionClient,
    actor: CmsActor,
    context: MutationContext,
    action: string,
    targetId: string,
    afterSummary: Prisma.InputJsonObject,
  ) {
    return tx.auditLog.create({
      data: {
        actorId: actor.id,
        action,
        targetType: 'meaning_batch',
        targetId,
        correlationId: context.correlationId,
        afterSummary,
      },
      select: { id: true },
    });
  }
}

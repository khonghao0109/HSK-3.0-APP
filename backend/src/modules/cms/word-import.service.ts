import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync, ValidationError } from 'class-validator';

import {
  canonicalJson,
  sha256CanonicalJson,
} from '../../common/utils/canonical-json';
import { normalizePinyin } from '../../common/utils/normalize-pinyin';
import { normalizeLessonExerciseText } from '../../common/validation/lesson-exercise-authoring.validator';
import { PrismaService } from '../../prisma/prisma.service';

import { lockActiveCmsActor } from './cms-actor-lock';
import { assertAdminActor, CmsActor, runCmsMutation } from './cms-workflow';
import { REVISION_SELECT } from './cms.service';
import {
  CommitWordImportDto,
  PreviewWordImportDto,
  WordImportRowDto,
} from './dto/word-import.dto';
import {
  EXERCISE_IMPORT_V1_TRANSACTION_MAX_WAIT_MS,
  EXERCISE_IMPORT_V1_TRANSACTION_TIMEOUT_MS,
} from './exercise-import/exercise-import.constants';
import { parseImportIdempotencyKey } from './exercise-import/exercise-import.service';
import { IMPORT_JOB_SELECT } from './question-import.service';
import {
  liveSnapshot,
  lockLevels,
  RevisionRow,
  WORD_ADMIN_SELECT,
  WordAuthoringService,
  WordRow,
} from './word-authoring.service';
import { parseWordSnapshot, WordSnapshot, wordSnapshot } from './word-snapshot';

/** Also tells these jobs from the meaning batches (both `entityType: word`). */
const CONTRACT_VERSION = 'word-import-v1';

type Tx = Prisma.TransactionClient;
type RowError = { rowNumber: number; code: string; path: string };
type ValidRow = { rowNumber: number; key: string; row: WordImportRowDto };
type Validation = { errors: RowError[]; rows: ValidRow[]; total: number };
type PlannedRow = {
  snapshot: WordSnapshot;
  /** The existing word and its latest revision; null = a new word. */
  existing: { word: WordRow; latest: RevisionRow | null } | null;
  unchanged: boolean;
  hanVietKept: boolean;
};
type Plan = { errors: RowError[]; rows: PlannedRow[]; total: number };
type ImportedWord = {
  id: number;
  revisionId: number | null;
  action: 'created' | 'updated' | 'unchanged';
};

/**
 * M5.4 (Q99): bulk word import on the "Nhập dữ liệu" page, on the question
 * import contract: preview writes nothing, commit is one all-or-nothing
 * transaction. A row is a new draft word, or a new draft revision of the word
 * with the same hanzi + pinyin + pinyinTone; review and publish stay manual.
 */
@Injectable()
export class WordImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly words: WordAuthoringService,
  ) {}

  async preview(actor: CmsActor, dto: PreviewWordImportDto) {
    assertAdminActor(actor);
    const structural = validateWordRows(dto.rows);
    const plan = await this.prisma.$transaction(async (tx) => {
      const sources = await tx.dataSource.count({
        where: { id: dto.dataSourceId },
      });
      if (sources === 0) throw new NotFoundException('Data source not found.');
      return planRows(tx, structural);
    });
    const count = (test: (row: PlannedRow) => boolean) =>
      plan.rows.filter(test).length;
    return {
      success: true as const,
      data: {
        totalRows: plan.total,
        validRows: plan.rows.length,
        invalidRows: plan.total - plan.rows.length,
        errors: plan.errors,
        newWords: count((row) => !row.existing),
        updatedWords: count((row) => row.existing !== null && !row.unchanged),
        unchangedWords: count((row) => row.unchanged),
        hanVietKept: count((row) => row.hanVietKept),
        previewHash: previewHashOf(dto, structural),
      },
    };
  }

  async commit(
    actor: CmsActor,
    dto: CommitWordImportDto,
    rawIdempotencyKey: string | undefined,
    context: { correlationId: string },
  ) {
    assertAdminActor(actor);
    const idempotencyKey = parseImportIdempotencyKey(rawIdempotencyKey);
    const structural = validateWordRows(dto.rows);
    const expectedHash = previewHashOf(dto, structural);
    if (dto.previewHash !== expectedHash) {
      throw new ConflictException(
        'Preview hash does not match; the import payload changed.',
      );
    }
    return runCmsMutation(() =>
      this.prisma.$transaction(
        async (tx) => {
          await lockActiveCmsActor(tx, actor.id);
          // Serialises imports per DataSource, replays included.
          const sources = await tx.$queryRaw<Array<{ id: number }>>`
            SELECT "id" FROM "DataSource" WHERE "id" = ${dto.dataSourceId} FOR UPDATE
          `;
          if (sources.length !== 1) {
            throw new NotFoundException('Data source not found.');
          }
          const replayed = await this.replay(
            tx,
            actor,
            dto,
            idempotencyKey,
            expectedHash,
          );
          if (replayed) return replayed;

          await lockTargets(tx, structural);
          const plan = await planRows(tx, structural);
          if (plan.errors.length > 0) {
            throw new UnprocessableEntityException({
              code: 'IMPORT_VALIDATION_FAILED',
              message: 'Word import contains invalid rows.',
              errors: plan.errors,
            });
          }

          const imported: ImportedWord[] = [];
          for (const { snapshot, existing, unchanged } of plan.rows) {
            if (!existing) {
              const created = await this.words.createDraftInTx(
                tx,
                actor.id,
                snapshot,
              );
              imported.push({
                id: created.word.id,
                revisionId: created.revision.id,
                action: 'created',
              });
            } else if (unchanged) {
              imported.push({
                id: existing.word.id,
                revisionId: existing.latest?.id ?? null,
                action: 'unchanged',
              });
            } else {
              const updated = await this.words.addRevisionInTx(
                tx,
                actor.id,
                existing.word,
                existing.latest,
                snapshot,
              );
              imported.push({
                id: existing.word.id,
                revisionId: updated.revision.id,
                action: 'updated',
              });
            }
          }

          const now = new Date();
          const importedRows = imported.filter(
            (word) => word.action !== 'unchanged',
          ).length;
          const importJob = await tx.importJob.create({
            data: {
              dataSourceId: dto.dataSourceId,
              createdById: actor.id,
              entityType: 'word',
              status: 'completed',
              idempotencyKey,
              fileName: dto.fileName,
              fileChecksum: expectedHash,
              totalRows: plan.total,
              validRows: plan.total,
              importedRows,
              summary: {
                contractVersion: CONTRACT_VERSION,
                atomicity: 'all_or_nothing',
                duplicatePolicy: 'revision',
                words: imported,
              },
              startedAt: now,
              completedAt: now,
            },
            select: IMPORT_JOB_SELECT,
          });
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'word.import_completed',
              targetType: 'word_import_job',
              targetId: String(importJob.id),
              correlationId: context.correlationId,
              afterSummary: {
                entityType: 'word',
                importJobId: importJob.id,
                dataSourceId: dto.dataSourceId,
                importedRows,
                fileChecksum: expectedHash,
              },
            },
            select: { id: true },
          });
          return this.result(tx, importJob, imported, false);
        },
        {
          maxWait: EXERCISE_IMPORT_V1_TRANSACTION_MAX_WAIT_MS,
          timeout: EXERCISE_IMPORT_V1_TRANSACTION_TIMEOUT_MS,
        },
      ),
    );
  }

  private async replay(
    tx: Tx,
    actor: CmsActor,
    dto: CommitWordImportDto,
    idempotencyKey: string,
    expectedHash: string,
  ) {
    const existing = await tx.importJob.findUnique({
      where: { idempotencyKey },
      select: IMPORT_JOB_SELECT,
    });
    if (!existing) return null;
    const summary = existing.summary as {
      contractVersion?: unknown;
      words?: ImportedWord[];
    } | null;
    if (
      summary?.contractVersion !== CONTRACT_VERSION ||
      !summary.words ||
      existing.createdById !== actor.id ||
      existing.dataSourceId !== dto.dataSourceId ||
      existing.fileName !== dto.fileName ||
      existing.fileChecksum !== expectedHash
    ) {
      throw new ConflictException(
        'Idempotency-Key was already used for a different import request.',
      );
    }
    return this.result(tx, existing, summary.words, true);
  }

  private async result(
    tx: Tx,
    importJob: Prisma.ImportJobGetPayload<{ select: typeof IMPORT_JOB_SELECT }>,
    imported: ImportedWord[],
    idempotent: boolean,
  ) {
    const rows = await tx.word.findMany({
      where: { id: { in: imported.map((word) => word.id) } },
      select: { id: true, hanzi: true, pinyin: true, status: true },
    });
    const byId = new Map(rows.map((word) => [word.id, word]));
    return {
      success: true as const,
      data: {
        importJob,
        words: imported.map((word) => ({ ...byId.get(word.id), ...word })),
        importedRows: importJob.importedRows,
        idempotent,
      },
    };
  }
}

/** Structural validation with the word authoring rules, plus file duplicates. */
export function validateWordRows(rows: readonly unknown[]): Validation {
  const errors: RowError[] = [];
  const candidates: ValidRow[] = [];
  rows.forEach((raw, index) => {
    const rowNumber = index + 1;
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push({ rowNumber, code: 'OBJECT_REQUIRED', path: '$' });
      return;
    }
    const row = plainToInstance(WordImportRowDto, raw);
    const problems = validateSync(row, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    if (problems.length > 0) {
      errors.push(
        ...problems.map((problem) => ({ rowNumber, ...rowProblem(problem) })),
      );
      return;
    }
    row.pinyinTone = canonicalTone(row.pinyinTone);
    candidates.push({ rowNumber, key: wordKey(row), row });
  });

  const seen = new Map<string, number>();
  for (const { key } of candidates) seen.set(key, (seen.get(key) ?? 0) + 1);
  const isDuplicate = (row: ValidRow) => (seen.get(row.key) ?? 0) > 1;
  for (const { rowNumber } of candidates.filter(isDuplicate)) {
    errors.push({ rowNumber, code: 'DUPLICATE_WORD_IN_BATCH', path: 'hanzi' });
  }
  return {
    total: rows.length,
    errors: errors.sort(compareErrors),
    rows: candidates.filter((row) => !isDuplicate(row)),
  };
}

/** The deepest failing field of one class-validator error. */
function rowProblem(
  problem: ValidationError,
  parent = '',
): { code: string; path: string } {
  const property = problem.property.slice(0, 64);
  const path = /^\d+$/u.test(property)
    ? `${parent}[${property}]`
    : parent
      ? `${parent}.${property}`
      : property;
  const child = problem.children?.[0];
  if (!problem.constraints && child) return rowProblem(child, path);
  if (problem.constraints?.whitelistValidation) {
    return { code: 'UNEXPECTED_FIELD', path };
  }
  const missing =
    problem.value === undefined ||
    problem.value === null ||
    problem.value === '';
  return { code: missing ? 'REQUIRED_FIELD' : 'INVALID_VALUE', path };
}

const compact = (value: string) => value.replace(/\s+/gu, '');

/**
 * CC-CEDICT spelling: `nü3 sheng` → `nu:3 sheng5`. Without any number it is
 * pinyin, not a tone: null, never "all neutral".
 */
function canonicalTone(tone: string | null | undefined): string | null {
  if (!tone || !/\d/u.test(tone)) return null;
  return tone
    .toLowerCase()
    .replace(/u:|ü|v/gu, 'u:')
    .split(/\s+/u)
    .map((syllable) => (/\d$/u.test(syllable) ? syllable : `${syllable}5`))
    .join(' ');
}

/** `hanzi + pinyin + pinyinTone`, whatever the spacing. */
function wordKey(word: {
  hanzi: string;
  pinyin: string;
  pinyinTone?: string | null;
}): string {
  return [
    word.hanzi,
    compact(normalizePinyin(word.pinyin)),
    canonicalTone(word.pinyinTone) ?? '',
  ].join('|');
}

/** Level(s) FOR SHARE, then the words FOR UPDATE: the order of the Word CMS. */
async function lockTargets(tx: Tx, { rows }: Validation) {
  if (rows.length === 0) return;
  await lockLevels(
    tx,
    rows.flatMap(({ row }) => row.levelIds ?? []),
    { missingOk: true },
  );
  await tx.$queryRaw`
    SELECT "id" FROM "Word"
    WHERE "hanzi" IN (${Prisma.join(rows.map(({ row }) => row.hanzi))})
    ORDER BY "id" FOR UPDATE
  `;
}

/** Matches each row to a word and builds the snapshot it asks for (no writes). */
async function planRows(tx: Tx, structural: Validation): Promise<Plan> {
  const errors = [...structural.errors];
  const planned: PlannedRow[] = [];
  const candidates = structural.rows;
  const levelIds = new Set(
    (
      await tx.level.findMany({
        where: {
          id: { in: candidates.flatMap(({ row }) => row.levelIds ?? []) },
          // An archived Level counts as missing.
          deletedAt: null,
        },
        select: { id: true },
      })
    ).map((level) => level.id),
  );
  const words = await tx.word.findMany({
    where: { hanzi: { in: candidates.map(({ row }) => row.hanzi) } },
    orderBy: { id: 'asc' },
    select: WORD_ADMIN_SELECT,
  });
  const revisions = await tx.contentRevision.findMany({
    where: { entityType: 'word', entityId: { in: words.map((w) => w.id) } },
    orderBy: [{ revision: 'desc' }, { id: 'desc' }],
    select: REVISION_SELECT,
  });

  for (const { rowNumber, key, row } of candidates) {
    const rowErrors: Array<{ code: string; path: string }> = [];
    if (row.levelIds?.some((id) => !levelIds.has(id))) {
      rowErrors.push({ code: 'LEVEL_NOT_FOUND', path: 'levelIds' });
    }
    const matches = words.filter((candidate) => wordKey(candidate) === key);
    const live = matches.filter((candidate) => candidate.deletedAt === null);
    const word = live[0] ?? null;
    if (live.length > 1) {
      rowErrors.push({ code: 'WORD_MATCH_AMBIGUOUS', path: 'hanzi' });
    } else if (!word && matches.length > 0) {
      rowErrors.push({ code: 'WORD_ARCHIVED', path: 'hanzi' });
    }
    // Same hanzi + pinyin where one side has no tone: it may be the same word.
    const toneless = wordKey({ ...row, pinyinTone: null });
    if (
      matches.length === 0 &&
      words.some(
        (candidate) =>
          candidate.deletedAt === null &&
          wordKey({ ...candidate, pinyinTone: null }) === toneless &&
          (!canonicalTone(candidate.pinyinTone) || !row.pinyinTone),
      )
    ) {
      rowErrors.push({ code: 'WORD_TONE_AMBIGUOUS', path: 'pinyinTone' });
    }
    if (rowErrors.length > 0) {
      errors.push(...rowErrors.map((error) => ({ rowNumber, ...error })));
      continue;
    }
    if (!word) {
      planned.push({
        snapshot: wordSnapshot({
          ...row,
          levelIds: row.levelIds ?? [],
          meanings: row.meanings ?? [],
        }),
        existing: null,
        unchanged: false,
        hanVietKept: false,
      });
      continue;
    }
    const history = revisions.filter((r) => r.entityId === word.id);
    const latest = history[0] ?? null;
    const stored = latest
      ? parseWordSnapshot(latest.snapshot)
      : await liveSnapshot(tx, word, row.levelIds ?? []);
    // Importers write the live row without a revision, so it wins over a
    // revision that is already published; a pending one keeps its changes. The
    // key is always the live one: it is what the row asked for.
    const pending =
      latest !== null &&
      word.status === 'published' &&
      word.publishedAt !== null &&
      latest.createdAt > word.publishedAt;
    const base = wordSnapshot({
      ...stored,
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      pinyinTone: word.pinyinTone,
      traditional: (pending ? stored : word).traditional ?? word.traditional,
      hanViet: (pending ? stored : word).hanViet,
    });
    // Same rule as the approved-lot import (M3.4d): once a CMS revision holds
    // an âm Hán Việt, only the CMS changes it.
    const fromCms = history.some(
      ({ snapshot }) => (snapshot as Partial<WordSnapshot> | null)?.hanViet,
    );
    const snapshot = wordSnapshot({
      ...base,
      traditional: row.traditional ?? base.traditional,
      // No CMS revision holds one: only the live row can.
      hanViet: fromCms ? base.hanViet : (row.hanViet ?? word.hanViet),
      levelIds: row.levelIds ?? base.levelIds,
      meanings: row.meanings ?? base.meanings,
    });
    planned.push({
      snapshot,
      existing: { word, latest },
      unchanged: canonicalJson(snapshot) === canonicalJson(base),
      hanVietKept:
        fromCms && Boolean(row.hanViet) && row.hanViet !== base.hanViet,
    });
  }
  return {
    total: structural.total,
    errors: errors.sort(compareErrors),
    rows: planned,
  };
}

function previewHashOf(
  dto: PreviewWordImportDto,
  structural: Validation,
): string {
  return sha256CanonicalJson({
    contractVersion: CONTRACT_VERSION,
    dataSourceId: dto.dataSourceId,
    fileName: normalizeLessonExerciseText(dto.fileName),
    // Through JSON: drops `undefined`, so a left-out field hashes as left out.
    rows: JSON.parse(
      JSON.stringify(structural.rows.map(({ row }) => row)),
    ) as Prisma.JsonArray,
    errors: structural.errors,
  });
}

function compareErrors(left: RowError, right: RowError): number {
  return (
    left.rowNumber - right.rowNumber ||
    left.path.localeCompare(right.path) ||
    left.code.localeCompare(right.code)
  );
}

import {
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MediaType, Prisma } from '@prisma/client';

import { sha256CanonicalJson } from '../../common/utils/canonical-json';
import {
  normalizeLessonExerciseIdentifier,
  normalizeLessonExerciseText,
} from '../../common/validation/lesson-exercise-authoring.validator';
import {
  QuestionAuthoringValidationError,
  QuestionSnapshot,
  validateQuestionAuthoring,
} from '../../common/validation/question-authoring.validator';
import { PrismaService } from '../../prisma/prisma.service';

import { lockActiveCmsActor } from './cms-actor-lock';
import { CmsActor, assertAdminActor } from './cms-workflow';
import {
  CommitQuestionImportDto,
  PreviewQuestionImportDto,
} from './dto/question-import.dto';
import {
  EXERCISE_IMPORT_V1_TRANSACTION_MAX_WAIT_MS,
  EXERCISE_IMPORT_V1_TRANSACTION_TIMEOUT_MS,
} from './exercise-import/exercise-import.constants';
import { parseImportIdempotencyKey } from './exercise-import/exercise-import.service';
import { classifyExerciseImportPersistenceError } from './exercise-import/lesson-exercise-import';
import { CMS_MEDIA_SELECT, unusableMediaReason } from './media-usability';
import {
  QuestionAuthoringService,
  QuestionMutationContext,
  questionTagNames,
} from './question-authoring.service';

const CONTRACT_VERSION = 'question-import-v1';

type RowError = { rowNumber: number; code: string; path: string };
type ValidRow = {
  rowNumber: number;
  sourceKey: string;
  snapshot: QuestionSnapshot;
  tagNames: Map<string, string>;
};
type Validation = { errors: RowError[]; rows: ValidRow[]; total: number };

const PUBLIC_CODES: Record<string, string> = {
  unknown_field: 'UNEXPECTED_FIELD',
  duplicate_source_key: 'DUPLICATE_SOURCE_KEY_IN_BATCH',
};

export const IMPORT_JOB_SELECT = {
  id: true,
  dataSourceId: true,
  createdById: true,
  entityType: true,
  status: true,
  idempotencyKey: true,
  fileName: true,
  fileChecksum: true,
  totalRows: true,
  validRows: true,
  errorRows: true,
  importedRows: true,
  summary: true,
  startedAt: true,
  completedAt: true,
  createdAt: true,
} satisfies Prisma.ImportJobSelect;

/**
 * M5.4 (Q99/Q114): bulk question import on the "Nhập dữ liệu" page. Same
 * contract as the exercise import: preview writes nothing, commit is one
 * all-or-nothing transaction, questions land in `draft` (never published).
 */
@Injectable()
export class QuestionImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly questions: QuestionAuthoringService,
  ) {}

  async preview(actor: CmsActor, dto: PreviewQuestionImportDto) {
    assertAdminActor(actor);
    const structural = validateRows(dto.rows);
    const checked = await this.prisma.$transaction((tx) =>
      this.checkRelations(tx, dto.dataSourceId, structural),
    );
    return {
      success: true as const,
      data: {
        totalRows: checked.total,
        validRows: checked.rows.length,
        invalidRows: checked.total - checked.rows.length,
        errors: checked.errors,
        previewHash: previewHashOf(dto, structural),
      },
    };
  }

  async commit(
    actor: CmsActor,
    dto: CommitQuestionImportDto,
    rawIdempotencyKey: string | undefined,
    context: QuestionMutationContext,
  ) {
    assertAdminActor(actor);
    const idempotencyKey = parseImportIdempotencyKey(rawIdempotencyKey);
    const structural = validateRows(dto.rows);
    const expectedHash = previewHashOf(dto, structural);
    if (dto.previewHash !== expectedHash) {
      throw new ConflictException(
        'Preview hash does not match; the import payload changed.',
      );
    }

    return this.executeMutation(() =>
      this.prisma.$transaction(
        async (tx) => {
          await lockActiveCmsActor(tx, actor.id);
          // Serialises imports per DataSource so sourceKey checks are stable.
          const sources = await tx.$queryRaw<Array<{ id: number }>>`
            SELECT "id" FROM "DataSource" WHERE "id" = ${dto.dataSourceId} FOR UPDATE
          `;
          if (sources.length !== 1) {
            throw new NotFoundException('Data source not found.');
          }

          const existing = await tx.importJob.findUnique({
            where: { idempotencyKey },
            select: IMPORT_JOB_SELECT,
          });
          if (existing)
            return this.replay(tx, existing, actor, dto, expectedHash);

          const checked = await this.checkRelations(
            tx,
            dto.dataSourceId,
            structural,
          );
          if (checked.errors.length > 0) {
            throw new UnprocessableEntityException({
              code: 'IMPORT_VALIDATION_FAILED',
              message: 'Question import contains invalid rows.',
              errors: checked.errors,
            });
          }

          const sourceKeys = checked.rows.map((row) => row.sourceKey);
          const now = new Date();
          const importJob = await tx.importJob.create({
            data: {
              dataSourceId: dto.dataSourceId,
              createdById: actor.id,
              entityType: 'question',
              status: 'completed',
              idempotencyKey,
              fileName: dto.fileName,
              fileChecksum: expectedHash,
              totalRows: checked.total,
              validRows: checked.rows.length,
              errorRows: 0,
              importedRows: checked.rows.length,
              summary: {
                contractVersion: CONTRACT_VERSION,
                atomicity: 'all_or_nothing',
                duplicatePolicy: 'reject',
                sourceKeys,
              },
              startedAt: now,
              completedAt: now,
            },
            select: IMPORT_JOB_SELECT,
          });

          const questions = [];
          for (const row of checked.rows) {
            const { question } = await this.questions.createDraftQuestionInTx(
              tx,
              actor.id,
              row.snapshot,
              row.tagNames,
              { dataSourceId: dto.dataSourceId, sourceKey: row.sourceKey },
            );
            questions.push({
              id: question.id,
              sourceKey: row.sourceKey,
              status: 'draft' as const,
            });
          }

          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: 'question.import_completed',
              targetType: 'question_import_job',
              targetId: String(importJob.id),
              correlationId: context.correlationId,
              afterSummary: {
                entityType: 'question',
                importJobId: importJob.id,
                dataSourceId: dto.dataSourceId,
                importedRows: questions.length,
                fileChecksum: expectedHash,
              },
            },
            select: { id: true },
          });

          return {
            success: true as const,
            data: {
              importJob,
              questions,
              importedRows: questions.length,
              idempotent: false,
            },
          };
        },
        {
          maxWait: EXERCISE_IMPORT_V1_TRANSACTION_MAX_WAIT_MS,
          timeout: EXERCISE_IMPORT_V1_TRANSACTION_TIMEOUT_MS,
        },
      ),
    );
  }

  private async replay(
    tx: Prisma.TransactionClient,
    existing: Prisma.ImportJobGetPayload<{ select: typeof IMPORT_JOB_SELECT }>,
    actor: CmsActor,
    dto: CommitQuestionImportDto,
    expectedHash: string,
  ) {
    if (
      existing.entityType !== 'question' ||
      existing.createdById !== actor.id ||
      existing.dataSourceId !== dto.dataSourceId ||
      existing.fileName !== dto.fileName ||
      existing.fileChecksum !== expectedHash
    ) {
      throw new ConflictException(
        'Idempotency-Key was already used for a different import request.',
      );
    }
    const sourceKeys = summarySourceKeys(existing.summary);
    const questions = await tx.question.findMany({
      where: { dataSourceId: dto.dataSourceId, sourceKey: { in: sourceKeys } },
      select: { id: true, sourceKey: true, status: true },
    });
    if (
      existing.status !== 'completed' ||
      questions.length !== sourceKeys.length
    ) {
      throw new ConflictException(
        'Existing import job is incomplete; manual review is required.',
      );
    }
    const byKey = new Map(questions.map((q) => [q.sourceKey, q] as const));
    return {
      success: true as const,
      data: {
        importJob: existing,
        questions: sourceKeys.map((key) => byKey.get(key)),
        importedRows: existing.importedRows,
        idempotent: true,
      },
    };
  }

  /** Level, media and sourceKey checks against the database (no writes). */
  private async checkRelations(
    tx: Prisma.TransactionClient,
    dataSourceId: number,
    structural: Validation,
  ): Promise<Validation> {
    const source = await tx.dataSource.findUnique({
      where: { id: dataSourceId },
      select: { id: true },
    });
    if (!source) throw new NotFoundException('Data source not found.');
    const candidates = structural.rows;
    if (candidates.length === 0) return structural;

    const mediaIds = [
      ...new Set(
        candidates.flatMap((row) =>
          [row.snapshot.audioId, row.snapshot.imageId].filter(
            (id): id is number => id !== null,
          ),
        ),
      ),
    ];
    const [levels, media, taken] = await Promise.all([
      tx.level.findMany({
        where: {
          id: { in: [...new Set(candidates.map((r) => r.snapshot.levelId))] },
          // An archived Level counts as missing (LEVEL_NOT_FOUND).
          deletedAt: null,
        },
        select: { id: true },
      }),
      tx.media.findMany({
        where: { id: { in: mediaIds } },
        select: CMS_MEDIA_SELECT,
      }),
      tx.question.findMany({
        where: {
          dataSourceId,
          sourceKey: { in: candidates.map((row) => row.sourceKey) },
        },
        select: { sourceKey: true },
      }),
    ]);
    const levelIds = new Set(levels.map((level) => level.id));
    const mediaById = new Map(media.map((item) => [item.id, item] as const));
    const takenKeys = new Set(taken.map((item) => item.sourceKey));

    const errors = [...structural.errors];
    const fail = (rowNumber: number, code: string, path: string) =>
      errors.push({ rowNumber, code, path });
    for (const row of candidates) {
      if (takenKeys.has(row.sourceKey)) {
        fail(row.rowNumber, 'SOURCE_KEY_ALREADY_EXISTS', 'sourceKey');
      }
      if (!levelIds.has(row.snapshot.levelId)) {
        fail(row.rowNumber, 'LEVEL_NOT_FOUND', 'levelId');
      }
      for (const [field, type] of [
        ['audioId', MediaType.audio],
        ['imageId', MediaType.image],
      ] as const) {
        const id = row.snapshot[field];
        if (
          id !== null &&
          unusableMediaReason(mediaById.get(id) ?? null, type) !== null
        ) {
          fail(row.rowNumber, 'MEDIA_NOT_USABLE', field);
        }
      }
    }
    errors.sort(compareErrors);
    const invalid = new Set(errors.map((error) => error.rowNumber));
    return {
      total: structural.total,
      errors,
      rows: candidates.filter((row) => !invalid.has(row.rowNumber)),
    };
  }

  private async executeMutation<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      const kind = classifyExerciseImportPersistenceError(error);
      if (
        kind === 'idempotency_conflict' ||
        kind === 'duplicate_source_key' ||
        kind === 'constraint' ||
        kind === 'retryable_conflict'
      ) {
        throw new ConflictException(
          'Question import conflicts with concurrent or existing data; retry the request.',
        );
      }
      if (kind === 'timeout' || kind === 'connection') {
        throw new ServiceUnavailableException(
          'Question import is temporarily unavailable; retry the request.',
        );
      }
      throw new InternalServerErrorException('Question import failed.');
    }
  }
}

/** Structural validation: the question authoring validator plus sourceKey. */
export function validateRows(rows: readonly unknown[]): Validation {
  const errors: RowError[] = [];
  const candidates: ValidRow[] = [];
  rows.forEach((raw, index) => {
    const rowNumber = index + 1;
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push({ rowNumber, code: 'OBJECT_REQUIRED', path: '$' });
      return;
    }
    const { sourceKey: rawKey, ...fields } = raw as Record<string, unknown>;
    const sourceKey = parseSourceKey(rawKey);
    if (sourceKey === null) {
      errors.push({ rowNumber, code: 'INVALID_SOURCE_KEY', path: 'sourceKey' });
      return;
    }
    try {
      const snapshot = validateQuestionAuthoring(fields);
      const tags = Array.isArray(fields.tags) ? (fields.tags as string[]) : [];
      candidates.push({
        rowNumber,
        sourceKey,
        snapshot,
        tagNames: questionTagNames(tags),
      });
    } catch (error) {
      if (!(error instanceof QuestionAuthoringValidationError)) throw error;
      errors.push({
        rowNumber,
        code: PUBLIC_CODES[error.code] ?? error.code.toUpperCase(),
        path: error.path,
      });
    }
  });

  const rowsByKey = new Map<string, number[]>();
  for (const row of candidates) {
    rowsByKey.set(row.sourceKey, [
      ...(rowsByKey.get(row.sourceKey) ?? []),
      row.rowNumber,
    ]);
  }
  const duplicates = new Set<number>();
  for (const rowNumbers of rowsByKey.values()) {
    if (rowNumbers.length < 2) continue;
    for (const rowNumber of rowNumbers) {
      duplicates.add(rowNumber);
      errors.push({
        rowNumber,
        code: PUBLIC_CODES.duplicate_source_key,
        path: 'sourceKey',
      });
    }
  }
  errors.sort(compareErrors);
  return {
    total: rows.length,
    errors,
    rows: candidates.filter((row) => !duplicates.has(row.rowNumber)),
  };
}

function previewHashOf(
  dto: PreviewQuestionImportDto,
  structural: Validation,
): string {
  return sha256CanonicalJson({
    contractVersion: CONTRACT_VERSION,
    dataSourceId: dto.dataSourceId,
    fileName: normalizeLessonExerciseText(dto.fileName),
    rows: structural.rows.map((row) => ({
      sourceKey: row.sourceKey,
      ...row.snapshot,
    })),
    errors: structural.errors,
  });
}

/** Same rule as LessonExercise.sourceKey (and the SQL CHECK). */
function parseSourceKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const key = normalizeLessonExerciseIdentifier(value);
  return key.length > 0 &&
    key.length <= 128 &&
    /^[\p{L}\p{N}][\p{L}\p{N}._:-]*$/u.test(key)
    ? key
    : null;
}

function summarySourceKeys(summary: Prisma.JsonValue): string[] {
  const keys =
    summary !== null && typeof summary === 'object' && !Array.isArray(summary)
      ? summary.sourceKeys
      : undefined;
  if (!Array.isArray(keys) || keys.some((key) => typeof key !== 'string')) {
    throw new ConflictException(
      'Committed import provenance is incomplete; manual review is required.',
    );
  }
  return keys as string[];
}

function compareErrors(left: RowError, right: RowError): number {
  return (
    left.rowNumber - right.rowNumber ||
    left.path.localeCompare(right.path) ||
    left.code.localeCompare(right.code)
  );
}

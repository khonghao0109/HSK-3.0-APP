import { z } from 'zod';

import { backendEnvelope, backendPage } from '@/lib/api/backend-envelope';

/**
 * Contract BFF/RSC của màn Duyệt nghĩa (M1.2a, api.md A.8g). Kéo Zod nên CHỈ
 * server code import (service, route handler).
 */

const id = z.number().int().positive();
const count = z.number().int().min(0);
const sha256 = z.string().regex(/^[a-f0-9]{64}$/u);
const person = z.object({ id, name: z.string() }).nullable();

export const meaningBatchRowSchema = z.object({
  id: id.nullable(),
  batchId: z.string().min(1),
  dataSourceCode: z.string().min(1),
  fileName: z.string().nullable(),
  entries: count,
  createdBy: person,
  createdAt: z.string().min(1),
  status: z.string().min(1),
  reviewer: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  origin: z.enum(['cms', 'cli']),
});

const issueSchema = z.object({
  code: z.string(),
  path: z.string(),
  message: z.string(),
});

const planSchema = z
  .object({ meaningsToCreate: count, examplesToCreate: count })
  .loose();

const diffRowSchema = z.object({
  hanzi: z.string(),
  pinyin: z.string(),
  wordId: id.nullable(),
  current: z.array(
    z.object({
      order: z.number().int(),
      meaningVi: z.string().nullable(),
      meaningEn: z.string().nullable(),
      source: z.string().nullable(),
    }),
  ),
  proposed: z.object({ meaningVi: z.string(), partOfSpeech: z.string() }),
  change: z.enum(['new', 'same-source-exists', 'unresolved']),
  examples: count,
});

export const meaningBatchListSchema = backendPage(meaningBatchRowSchema);

export const meaningBatchDetailSchema = backendEnvelope(
  meaningBatchRowSchema.extend({
    contentSha256: sha256,
    issues: z.array(issueSchema),
    lastError: z.string().nullable(),
    rejection: z
      .object({ by: z.number().int(), at: z.string(), note: z.string() })
      .nullable(),
    rollback: z
      .object({
        by: z.number().int(),
        at: z.string(),
        reason: z.string(),
        counts: z.object({ examples: count, meanings: count }),
      })
      .nullable(),
    reviewedBy: person,
    // Chỉ giữ `lessons`; phần còn lại của lô đã có trong `diff`.
    batch: z.object({ lessons: z.array(z.number().int()) }),
    plan: planSchema.nullable(),
    planError: z.string().nullable(),
    diff: z.array(diffRowSchema),
  }),
);

export const meaningBatchUploadSchema = backendEnvelope(
  meaningBatchRowSchema.extend({
    contentSha256: sha256,
    issues: z.array(issueSchema),
    idempotent: z.boolean(),
  }),
);

export const meaningBatchApproveSchema = backendEnvelope(
  z.object({
    id,
    plan: planSchema,
    reviewer: z.string(),
    reviewedAt: z.string(),
    selfApproved: z.boolean(),
  }),
);

export const meaningBatchRejectSchema = backendEnvelope(
  z.object({
    id,
    status: z.literal('cancelled'),
    rejection: z.object({ note: z.string() }).loose(),
  }),
);

export const meaningBatchRollbackSchema = backendEnvelope(
  z.object({
    dataSourceCode: z.string(),
    importJobId: id.nullable(),
    counts: z.object({ examples: count, meanings: count }),
  }),
);

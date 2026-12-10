import { z } from 'zod';

import { backendEnvelope } from '@/lib/api/backend-envelope';

// Server-only (Zod): docs/ai/chat-spec.md §6. Client components must not
// import this module.

const id = z.number().int().positive();
const count = z.number().int().nonnegative();
const isoDate = z.iso.datetime({ offset: true });

export const AI_CURSOR_PATTERN = /^[1-9]\d{0,9}$/u;
export const AI_LIMIT_PATTERN = /^(?:[1-9]\d?|100)$/u;
export const AI_ORDER_PATTERN = /^(?:asc|desc)$/u;

export const aiStatusEnvelopeSchema = backendEnvelope(
  z.discriminatedUnion('available', [
    z.object({
      available: z.literal(false),
      hasHistory: z.boolean().optional(),
    }),
    z.object({
      available: z.literal(true),
      tutorEnabled: z.boolean(),
      used: count,
      limit: count,
      remaining: count,
      resetsAt: z.string(),
      pausedUntil: z.string().optional(),
    }),
  ]),
);

export const aiConversationsEnvelopeSchema = backendEnvelope(
  z.object({
    items: z.array(
      z.object({
        id,
        kind: z.enum(['assistant', 'roleplay', 'explain', 'coach']),
        createdAt: z.string(),
        title: z.string().nullable(),
        preview: z.string().nullable(),
      }),
    ),
    nextCursor: id.nullable(),
  }),
);

const citationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('word'), label: z.string(), wordId: id }),
  z.object({ type: z.literal('grammar'), label: z.string(), code: z.string() }),
  z.object({
    type: z.literal('topic'),
    label: z.string(),
    lessonId: id,
    topicId: id,
  }),
  z.object({ type: z.literal('lesson'), label: z.string(), lessonId: id }),
]);

export const aiMessagesEnvelopeSchema = backendEnvelope(
  z.object({
    items: z.array(
      z.object({
        id,
        role: z.enum(['user', 'model']),
        text: z.string(),
        citations: z.array(citationSchema),
        incomplete: z.boolean(),
        refused: z.boolean(),
        outOfCurriculum: z.boolean(),
        createdAt: z.string(),
        feedbackRating: z.enum(['helpful', 'unclear', 'report']).nullable(),
      }),
    ),
    nextCursor: id.nullable(),
  }),
);

const contextId = id.max(2_147_483_647);

/** The four contexts of api.md (B2 "Hỏi AI", B3 roleplay/coach); any other key is refused. */
export const aiChatInputSchema = z.strictObject({
  clientEventId: z.uuid(),
  conversationId: id.optional(),
  message: z.string().min(1).max(1000),
  context: z
    .discriminatedUnion('type', [
      z.strictObject({
        type: z.literal('exam_question'),
        attemptId: contextId,
        questionKey: z.string().min(1).max(200),
      }),
      z.strictObject({
        type: z.literal('exercise_attempt'),
        attemptId: contextId,
      }),
      // 1..200 once trimmed, like the backend DTO; the trimmed text is sent.
      z.strictObject({
        type: z.literal('roleplay'),
        scenario: z.string().trim().min(1).max(200),
      }),
      z.strictObject({ type: z.literal('coach_review') }),
    ])
    .optional(),
});

/** The only `error.details` fields the browser gets (chat-spec §6.1). */
export const aiErrorDetailsSchema = z.object({
  resetsAt: isoDate.optional().catch(undefined),
  retryAt: isoDate.optional().catch(undefined),
  retryAfterSeconds: count.optional().catch(undefined),
});

// M7.4d2 B1 writes (backend SaveAiFeedbackDto, AiSettingsDto).
const rating = z.enum(['helpful', 'unclear', 'report']);

export const aiFeedbackInputSchema = z.strictObject({
  rating,
  reason: z.string().min(1).max(100).optional(),
  note: z.string().max(500).optional(),
});

export const aiSettingsInputSchema = z.strictObject({
  tutorEnabled: z.boolean(),
});

export const aiFeedbackEnvelopeSchema = backendEnvelope(
  z.object({
    messageId: id,
    rating,
    reason: z.string().nullable(),
    note: z.string().nullable(),
  }),
);

export const aiSettingsEnvelopeSchema = backendEnvelope(
  z.object({ tutorEnabled: z.boolean() }),
);

export const aiDeletedEnvelopeSchema = backendEnvelope(z.null());

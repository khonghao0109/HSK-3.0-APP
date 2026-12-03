import { z } from 'zod';

import { examAnswerSchema } from '@/features/learner-exam/exam-contract';
import { backendEnvelope } from '@/lib/api/backend-envelope';
import type { components } from '@/lib/api/backend-generated-types';

/**
 * M2.3b: the BFF contract of A.6b (docs/api/api.md). Server only (Zod). Inputs
 * are strict; backend responses use `z.object` so unknown keys are stripped.
 * `satisfies` ties every shape to the generated backend types.
 */
type Schemas = components['schemas'];

export const placementStartInputSchema = z.strictObject({
  idempotencyKey: z.uuid(),
}) satisfies z.ZodType<Schemas['StartPlacementDto']>;

export const placementAnswerInputSchema = z.strictObject({
  questionKey: z.string().min(1).max(64),
  // The A.9d shapes; `null` (clear) does not exist in the ladder.
  answer: examAnswerSchema.refine((answer) => answer !== null),
  idempotencyKey: z.uuid(),
});

const optionSchema = z.object({ id: z.string(), text: z.string() });
const skillSchema = z.enum(['listening', 'reading', 'writing', 'speaking']);

const questionSchema = z.object({
  key: z.string().min(1).max(64),
  index: z.number().int().positive(),
  type: z.enum([
    'listening',
    'reading',
    'writing',
    'speaking',
    'mcq',
    'true_false',
    'fill_blank',
    'arrange_sentence',
  ]),
  skill: skillSchema,
  content: z.string(),
  answers: z.object({
    options: z.array(optionSchema).optional(),
    tokens: z.array(optionSchema).optional(),
  }),
  image: z
    .object({
      mediaId: z.number().int().positive(),
      kind: z.enum(['audio', 'image', 'pdf', 'video']),
    })
    .nullable(),
}) satisfies z.ZodType<Schemas['PlacementQuestionDto']>;

const viewSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(['completed', 'in_progress', 'abandoned']),
  startedAt: z.string(),
  expiresAt: z.string(),
  serverNow: z.string(),
  answeredCount: z.number().int().nonnegative(),
  maxQuestions: z.number().int().positive(),
  question: questionSchema.nullable(),
}) satisfies z.ZodType<Schemas['PlacementViewDto']>;

const answerViewSchema = z.object({
  id: z.number().int().positive(),
  accepted: z.literal(true),
  replayed: z.boolean(),
  answeredCount: z.number().int().nonnegative(),
  status: z.enum(['in_progress', 'completed']),
  nextQuestion: questionSchema.nullable(),
}) satisfies z.ZodType<Schemas['PlacementAnswerViewDto']>;

const abandonViewSchema = z.object({
  id: z.number().int().positive(),
  status: z.literal('abandoned'),
}) satisfies z.ZodType<Schemas['PlacementAbandonViewDto']>;

export const placementViewEnvelopeSchema = backendEnvelope(viewSchema);
export const placementCurrentEnvelopeSchema = backendEnvelope(
  viewSchema.nullable(),
);
export const placementAnswerEnvelopeSchema = backendEnvelope(answerViewSchema);
export const placementAbandonEnvelopeSchema =
  backendEnvelope(abandonViewSchema);

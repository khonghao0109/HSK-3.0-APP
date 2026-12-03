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

// §4.4: only for a `completed` attempt of the owner.
const resultSchema = z.object({
  id: z.number().int().positive(),
  status: z.literal('completed'),
  completedAt: z.string(),
  durationSeconds: z.number().int().nonnegative(),
  recommendedLevel: z.object({
    id: z.number().int().positive(),
    code: z.string(),
    name: z.string(),
  }),
  recommendedBand: z.number().int().min(1).max(9).nullable(),
  atLeast: z.boolean(),
  confidence: z.enum(['sufficient', 'provisional']),
  confidenceReasons: z.array(
    z.enum([
      'too_few_questions',
      'ceiling_reached',
      'not_converged',
      'bank_exhausted',
    ]),
  ),
  finishReason: z.enum([
    'converged',
    'floor',
    'ceiling',
    'max_questions',
    'bank_exhausted',
  ]),
  answeredCount: z.number().int().nonnegative(),
  correctCount: z.number().int().nonnegative(),
  skills: z.array(
    z.object({
      skill: skillSchema,
      answered: z.number().int().positive(),
      correct: z.number().int().nonnegative(),
    }),
  ),
  applied: z.object({
    appliedAt: z.string().nullable(),
    learningPlanId: z.number().int().positive().nullable(),
  }),
  currentGoal: z
    .object({
      id: z.number().int().positive(),
      targetLevelId: z.number().int().positive(),
      targetBand: z.number().int().nullable(),
    })
    .nullable(),
}) satisfies z.ZodType<Schemas['PlacementResultViewDto']>;

/** Q378: the bank's key shapes; `tokenIds` refer to the masked tokens. */
const correctAnswerSchema = z.union([
  z.object({ optionId: z.string() }),
  z.object({ value: z.boolean() }),
  z.object({
    acceptedTexts: z.array(z.string()),
    caseSensitive: z.boolean().optional(),
  }),
  z.object({ tokenIds: z.array(z.string()) }),
]);

const reviewSchema = z.object({
  id: z.number().int().positive(),
  items: z.array(
    z.object({
      index: z.number().int().positive(),
      type: questionSchema.shape.type,
      skill: skillSchema,
      content: z.string(),
      answers: questionSchema.shape.answers,
      image: questionSchema.shape.image,
      learnerAnswer: examAnswerSchema,
      correctAnswer: correctAnswerSchema,
      isCorrect: z.boolean(),
      explanation: z.string().nullable(),
    }),
  ),
});

export const placementApplyInputSchema = z.strictObject({
  idempotencyKey: z.uuid(),
  expectedGoalId: z.number().int().min(1).max(2_147_483_647).nullable(),
});

// The browser only needs to know which goal and plan now exist.
const applyViewSchema = z.object({
  placementId: z.number().int().positive(),
  goal: z.object({ id: z.number().int().positive() }),
  learningPlan: z.object({ id: z.number().int().positive() }),
});

export const placementResultEnvelopeSchema = backendEnvelope(resultSchema);
export const placementLatestResultEnvelopeSchema = backendEnvelope(
  resultSchema.nullable(),
);
export const placementReviewEnvelopeSchema = backendEnvelope(reviewSchema);
export const placementApplyEnvelopeSchema = backendEnvelope(applyViewSchema);
export const placementViewEnvelopeSchema = backendEnvelope(viewSchema);
export const placementCurrentEnvelopeSchema = backendEnvelope(
  viewSchema.nullable(),
);
export const placementAnswerEnvelopeSchema = backendEnvelope(answerViewSchema);
export const placementAbandonEnvelopeSchema =
  backendEnvelope(abandonViewSchema);

/**
 * A.6b result, review and apply (M7.7c Pha B; docs/api/api.md A.6b). Unknown keys are dropped,
 * missing or wrong ones fail. A result or an apply reply that carries an answer key or the ladder
 * state fails as a whole; the review may carry the key, the verdict and the explanation, in their
 * own fields only (Q378).
 */
import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';
import { carriesForbiddenKey, PLACEMENT_FORBIDDEN_KEYS, placementAnswers, placementImage, placementSkill, placementType } from './placement-contract';

type Schemas = components['schemas'];

const count = z.number().int().nonnegative();
const id = z.number().int().positive();

const result = z.object({
  id,
  status: z.literal('completed'),
  completedAt: z.string(),
  durationSeconds: count,
  recommendedLevel: z.object({ id, code: z.string(), name: z.string() }),
  recommendedBand: z.number().int().nullable(),
  atLeast: z.boolean(),
  confidence: z.enum(['sufficient', 'provisional']),
  confidenceReasons: z.array(z.enum(['too_few_questions', 'ceiling_reached', 'not_converged', 'bank_exhausted'])),
  finishReason: z.enum(['converged', 'floor', 'ceiling', 'max_questions', 'bank_exhausted']),
  answeredCount: count,
  correctCount: count,
  skills: z.array(z.object({ skill: placementSkill, answered: count, correct: count })),
  applied: z.object({ appliedAt: z.string().nullable(), learningPlanId: z.number().int().nullable() }),
  currentGoal: z.object({ id, targetLevelId: id, targetBand: z.number().int().nullable() }).nullable(),
});

const learnerAnswer = z.union([
  z.strictObject({ choice: z.string() }),
  z.strictObject({ value: z.boolean() }),
  z.strictObject({ text: z.string() }),
  z.strictObject({ order: z.array(z.string()) }),
]);
/** The bank's shapes (A.6b "Xem lại"). Strict: nothing else may ride along. */
const correctAnswer = z.union([
  z.strictObject({ optionId: z.string() }),
  z.strictObject({ value: z.boolean() }),
  z.strictObject({ acceptedTexts: z.array(z.string()), caseSensitive: z.boolean().optional() }),
  z.strictObject({ tokenIds: z.array(z.string()) }),
]);
const reviewItem = z.object({
  index: id,
  type: placementType,
  skill: placementSkill,
  content: z.string(),
  answers: placementAnswers,
  image: placementImage.nullable(),
  learnerAnswer: learnerAnswer.nullable(),
  correctAnswer,
  isCorrect: z.boolean(),
  explanation: z.string().nullable(),
});
const review = z.object({ id, items: z.array(reviewItem) });
// The app only needs the ids of what apply created.
const applied = z.object({ placementId: id, goal: z.object({ id }), learningPlan: z.object({ id }) });

export type PlacementResult = z.infer<typeof result>;
export type PlacementReviewItem = z.infer<typeof reviewItem>;
export type PlacementReview = z.infer<typeof review>;
export type PlacementCorrectAnswer = z.infer<typeof correctAnswer>;
export type PlacementApplied = z.infer<typeof applied>;

// openapi.json types the two answer fields as plain objects.
type Untyped = 'learnerAnswer' | 'correctAnswer';
const contractMatchesOpenApi: [
  Assignable<PlacementResult, Schemas['PlacementResultViewDto']>,
  Assignable<Schemas['PlacementResultViewDto'], PlacementResult>,
  Assignable<Omit<PlacementReviewItem, Untyped>, Omit<Schemas['PlacementReviewItemDto'], Untyped>>,
  Assignable<Omit<Schemas['PlacementReviewItemDto'], Untyped>, Omit<PlacementReviewItem, Untyped>>,
  Assignable<Pick<PlacementApplied, 'placementId'>, Pick<Schemas['PlacementApplyViewDto'], 'placementId'>>,
] = [true, true, true, true, true];
void contractMatchesOpenApi;

const RESULT_FORBIDDEN = PLACEMENT_FORBIDDEN_KEYS.filter((key) => key !== 'correctCount');

const holds = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** The review without the three fields that may tell the answer: the rest is held to the full list. */
function withoutVerdicts(body: unknown): unknown {
  if (!holds(body) || !holds(body.data) || !Array.isArray(body.data.items)) return body;
  const items = body.data.items.map((item: unknown) => {
    if (!holds(item)) return item;
    const { correctAnswer: _key, isCorrect: _verdict, explanation: _why, ...rest } = item;
    return rest;
  });
  return { ...body, data: { ...body.data, items } };
}

function refuse(carries: boolean): void {
  if (carries) throw new Error('placement response carries a forbidden key');
}

export function parsePlacementResult(body: unknown): PlacementResult {
  refuse(carriesForbiddenKey(body, RESULT_FORBIDDEN));
  return successEnvelope(result).parse(body).data;
}

export function parsePlacementLatestResult(body: unknown): PlacementResult | null {
  refuse(carriesForbiddenKey(body, RESULT_FORBIDDEN));
  return successEnvelope(result.nullable()).parse(body).data;
}

export function parsePlacementReview(body: unknown): PlacementReview {
  refuse(carriesForbiddenKey(withoutVerdicts(body)));
  return successEnvelope(review).parse(body).data;
}

export function parsePlacementApplied(body: unknown): PlacementApplied {
  refuse(carriesForbiddenKey(body));
  return successEnvelope(applied).parse(body).data;
}

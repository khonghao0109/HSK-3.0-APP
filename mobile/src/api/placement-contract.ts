/**
 * A.6b placement, the learner routes of the test (M7.7c Pha A; docs/api/api.md A.6b). Unknown keys
 * are dropped, missing or wrong ones fail. R1/R11: a body that carries an answer key, a grade or the
 * ladder state fails as a whole (web placement-forbidden-keys, backend placement.e2e-spec).
 */
import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

export const PLACEMENT_FORBIDDEN_KEYS: readonly string[] = [
  'correctAnswer',
  'explanation',
  'acceptedTexts',
  'caseSensitive',
  'tokenIds',
  'optionId',
  'isCorrect',
  'contentHash',
  'questionId',
  'questionVersion',
  'rung',
  'levelId',
  'levelCode',
  'score',
  'correctCount',
  'recommendedLevelId',
  'detailSnapshot',
  'seed',
];

export function carriesForbiddenKey(value: unknown, forbidden: readonly string[] = PLACEMENT_FORBIDDEN_KEYS): boolean {
  if (Array.isArray(value)) return value.some((nested) => carriesForbiddenKey(nested, forbidden));
  if (value === null || typeof value !== 'object') return false;
  return Object.entries(value).some(([key, nested]) => forbidden.includes(key) || carriesForbiddenKey(nested, forbidden));
}

const option = z.object({ id: z.string(), text: z.string() });
export const placementType = z.enum(['listening', 'reading', 'writing', 'speaking', 'mcq', 'true_false', 'fill_blank', 'arrange_sentence']);
export const placementSkill = z.enum(['listening', 'reading', 'writing', 'speaking']);
export const placementAnswers = z.object({ options: z.array(option).optional(), tokens: z.array(option).optional() });
export const placementImage = z.object({ mediaId: z.number().int().positive(), kind: z.enum(['audio', 'image', 'pdf', 'video']) });
const question = z.object({
  key: z.string().min(1).max(64),
  index: z.number().int().positive(),
  type: placementType,
  skill: placementSkill,
  content: z.string(),
  answers: placementAnswers,
  image: placementImage.nullable(),
});
const view = z.object({
  id: z.number().int().positive(),
  status: z.enum(['completed', 'in_progress', 'abandoned']),
  startedAt: z.string(),
  expiresAt: z.string(),
  serverNow: z.string(),
  answeredCount: z.number().int().nonnegative(),
  maxQuestions: z.number().int().positive(),
  question: question.nullable(),
});
const answerView = z.object({
  id: z.number().int().positive(),
  accepted: z.literal(true),
  replayed: z.boolean(),
  answeredCount: z.number().int().nonnegative(),
  status: z.enum(['in_progress', 'completed']),
  nextQuestion: question.nullable(),
});
const abandonView = z.object({ id: z.number().int().positive(), status: z.literal('abandoned') });

export type PlacementQuestion = z.infer<typeof question>;
export type PlacementView = z.infer<typeof view>;
export type PlacementAnswerView = z.infer<typeof answerView>;
/** A.6b `Answer`: the A.9d shapes (the generated type is `unknown`). */
export type PlacementAnswer = { choice: string } | { value: boolean } | { text: string } | { order: string[] };

const contractMatchesOpenApi: [
  Assignable<PlacementQuestion, Schemas['PlacementQuestionDto']>,
  Assignable<Schemas['PlacementQuestionDto'], PlacementQuestion>,
  Assignable<PlacementView, Schemas['PlacementViewDto']>,
  Assignable<Schemas['PlacementViewDto'], PlacementView>,
  Assignable<PlacementAnswerView, Schemas['PlacementAnswerViewDto']>,
  Assignable<Schemas['PlacementAnswerViewDto'], PlacementAnswerView>,
  Assignable<z.infer<typeof abandonView>, Schemas['PlacementAbandonViewDto']>,
  Assignable<Schemas['PlacementAbandonViewDto'], z.infer<typeof abandonView>>,
] = [true, true, true, true, true, true, true, true];
void contractMatchesOpenApi;

/** The body, unless it carries a forbidden key; `requestJson` turns the throw into a ContractError. */
function checked(body: unknown): unknown {
  if (carriesForbiddenKey(body)) throw new Error('placement response carries a forbidden key');
  return body;
}

export const parsePlacementView = (body: unknown) => successEnvelope(view).parse(checked(body)).data;
export const parsePlacementCurrent = (body: unknown) => successEnvelope(view.nullable()).parse(checked(body)).data;
export const parsePlacementAnswer = (body: unknown) => successEnvelope(answerView).parse(checked(body)).data;
export const parsePlacementAbandon = (body: unknown) => successEnvelope(abandonView).parse(checked(body)).data;

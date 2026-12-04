import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

const purpose = z.enum(['communication', 'study_abroad', 'hsk_exam', 'work']);

// OpenAPI types these responses as `data: unknown`; shapes mirror backend onboarding.types.ts
// (OnboardingStatusView, UserGoalView). Unknown keys are ignored, missing or wrong ones fail.
const status = z.object({
  hasActiveGoal: z.boolean(),
  hasActiveLearningPlan: z.boolean(),
  hasUsableLearningPlan: z.boolean(),
  hasCompletedPlacement: z.boolean(),
  // A.6b/§4.8: the placement step is offered (flag on, enough bank, not a textbook course, Q374);
  // `placementEnabled` ignores the course and opens the section in Hồ sơ.
  placementEnabled: z.boolean().optional(),
  placementAvailable: z.boolean().optional(),
  nextStep: z.enum(['set_goal', 'content_unavailable', 'generate_plan', 'ready']),
});
const goal = z.object({
  id: z.number().int(),
  targetLevelId: z.number().int(),
  targetBand: z.number().int(),
  dailyMinutes: z.number().int(),
  learningPurpose: purpose.nullable(),
  reminderEnabled: z.boolean(),
  reminderTime: z.string().nullable(),
  startDate: z.string(),
  targetLevel: z.object({
    id: z.number().int(),
    code: z.string(),
    name: z.string(),
    minBand: z.number().int(),
    maxBand: z.number().int(),
  }),
});
const level = z.object({
  id: z.number().int(),
  name: z.string(),
  orderIndex: z.number().int(),
  code: z.string(),
  minBand: z.number().int(),
  maxBand: z.number().int(),
});

export type LearningPurpose = z.infer<typeof purpose>;
export type OnboardingStatus = z.infer<typeof status>;
export type UserGoal = z.infer<typeof goal>;
export type Level = z.infer<typeof level>;
export type CreateGoalBody = Schemas['CreateGoalDto'];

const contractMatchesOpenApi: [
  Assignable<Level, Schemas['LevelItemDto']>,
  Assignable<Schemas['LevelItemDto'], Level>,
] = [true, true];
void contractMatchesOpenApi;

export const parseOnboardingStatus = (body: unknown) => successEnvelope(status).parse(body).data;
export const parseCurrentGoal = (body: unknown) => successEnvelope(goal.nullable()).parse(body).data;
export const parseLevels = (body: unknown) => successEnvelope(z.array(level)).parse(body).data;

import { z } from 'zod';

import { LEARNING_PURPOSES } from './onboarding-values';

export const levelItemSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  orderIndex: z.number().int(),
  code: z.string(),
  minBand: z.number().int(),
  maxBand: z.number().int(),
});
export type LevelItem = z.infer<typeof levelItemSchema>;

export const levelsResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(levelItemSchema),
});
export type LevelsResponse = z.infer<typeof levelsResponseSchema>;

export const learningPurposeSchema = z.enum(LEARNING_PURPOSES);

export const userGoalSchema = z.object({
  id: z.number().int(),
  targetLevelId: z.number().int(),
  targetBand: z.number().int(),
  dailyMinutes: z.number().int(),
  learningPurpose: learningPurposeSchema.nullable(),
  reminderEnabled: z.boolean(),
  reminderTime: z.string().nullable(),
  startDate: z.string(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  targetLevel: z.object({
    id: z.number().int(),
    code: z.string(),
    name: z.string(),
    minBand: z.number().int(),
    maxBand: z.number().int(),
  }),
});
export type UserGoal = z.infer<typeof userGoalSchema>;

export const currentGoalResponseSchema = z.object({
  success: z.literal(true),
  data: userGoalSchema.nullable(),
});
export type CurrentGoalResponse = z.infer<typeof currentGoalResponseSchema>;

export const onboardingNextStepSchema = z.enum([
  'set_goal',
  'content_unavailable',
  'generate_plan',
  'ready',
]);
export type OnboardingNextStep = z.infer<typeof onboardingNextStepSchema>;

export const onboardingStatusSchema = z.object({
  hasActiveGoal: z.boolean(),
  hasActiveLearningPlan: z.boolean(),
  hasUsableLearningPlan: z.boolean(),
  hasCompletedPlacement: z.boolean(),
  /** M2.3a §4.8: show the placement step. Absent means off (today's flow). */
  placementAvailable: z.boolean().optional(),
  /** M2.3b: flag and bank, whatever the course; the profile entry (§1.1). */
  placementEnabled: z.boolean().optional(),
  nextStep: onboardingNextStepSchema,
});
export type OnboardingStatus = z.infer<typeof onboardingStatusSchema>;

export const onboardingStatusResponseSchema = z.object({
  success: z.literal(true),
  data: onboardingStatusSchema,
});
export type OnboardingStatusResponse = z.infer<
  typeof onboardingStatusResponseSchema
>;

export function isValidCalendarDate(val: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const [yearStr, monthStr, dayStr] = val.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  if (month < 1 || month > 12) return false;
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

export const onboardingCompleteInputSchema = z
  .object({
    learningPurpose: learningPurposeSchema,
    targetBand: z.number().int().min(1).max(9),
    dailyMinutes: z.union([z.literal(10), z.literal(15), z.literal(30)]),
    reminderEnabled: z.boolean(),
    reminderTime: z
      .string()
      .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
      .nullable(),
    startDate: z.string().refine(isValidCalendarDate, {
      message: 'startDate must be a valid calendar date in YYYY-MM-DD format',
    }),
  })
  .strict()
  .refine((data) => data.reminderEnabled === (data.reminderTime !== null), {
    message:
      'reminderTime must be non-null if and only if reminderEnabled is true',
  });
/**
 * F3 (Q468): the "Nhắc học" switch of Hồ sơ. Off is the switch alone; on needs
 * a time (Q11), like the plan screen.
 */
export const studyReminderInputSchema = z.union([
  z.object({ reminderEnabled: z.literal(false) }).strict(),
  z
    .object({
      reminderEnabled: z.literal(true),
      reminderTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    })
    .strict(),
]);
export type StudyReminderInput = z.infer<typeof studyReminderInputSchema>;

export type OnboardingCompleteInput = z.infer<
  typeof onboardingCompleteInputSchema
>;

export const planPageSearchParamsSchema = z.object({
  purpose: learningPurposeSchema,
  band: z.coerce.number().int().min(1).max(9),
  course: z
    .string()
    .regex(/^[A-Z0-9_]{3,40}$/)
    .optional(),
});
export type PlanPageSearchParams = z.infer<typeof planPageSearchParamsSchema>;

import { z } from 'zod';

import { backendEnvelope } from '@/lib/api/backend-envelope';

import { AI_FEEDBACK_RATINGS } from './admin-ai-values';

/** Server only (Zod): backend shapes of the admin AI routes (M7.4d1). */
export const backendAiRuntimeSchema = backendEnvelope(
  z.object({
    enabled: z.boolean(),
    reason: z.string().nullable(),
    blockedUntil: z.string().nullable(),
    updatedAt: z.string().nullable(),
  }),
);

export const backendAiFeedbackPageSchema = backendEnvelope(
  z.object({
    items: z.array(
      z.object({
        id: z.number().int(),
        rating: z.enum(AI_FEEDBACK_RATINGS),
        reason: z.string().nullable(),
        note: z.string().nullable(),
        questionText: z.string(),
        answerText: z.string(),
        createdAt: z.string(),
      }),
    ),
    nextCursor: z.number().int().nullable(),
  }),
);

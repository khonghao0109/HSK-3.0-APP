import { z } from 'zod';

import { backendEnvelope, backendPage } from '@/lib/api/backend-envelope';

// Server only (Zod): the BFF and the session page loader read A.7d with it.

const id = z.number().int().positive();

export const mistakeItemSchema = z.object({
  source: z.enum(['lesson', 'exam']),
  id,
  type: z.string(),
  skill: z.string().nullable(),
  preview: z.string(),
  wrongCount: z.number().int().positive(),
  lastWrongAt: z.string(),
  fixed: z.boolean(),
  levelCode: z.string().nullable(),
  lesson: z
    .object({ id, title: z.string(), orderIndex: z.number().int() })
    .nullable(),
  test: z.object({ id, title: z.string() }).nullable(),
  ai: z.object({ attemptId: id, questionKey: z.string().nullable() }),
});

export const mistakeSummarySchema = z.object({
  total: z.number().int().nonnegative(),
  lessons: z.array(
    z.object({
      id,
      title: z.string(),
      orderIndex: z.number().int(),
      count: z.number().int().nonnegative(),
    }),
  ),
  levels: z.array(
    z.object({
      levelCode: z.string(),
      count: z.number().int().nonnegative(),
    }),
  ),
});

export const backendMistakesPageSchema = backendPage(mistakeItemSchema);
export const backendMistakeSummarySchema =
  backendEnvelope(mistakeSummarySchema);

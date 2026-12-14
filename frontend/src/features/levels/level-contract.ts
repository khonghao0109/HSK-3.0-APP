import { z } from 'zod';

import { backendEnvelope } from '@/lib/api/backend-envelope';

/**
 * Contract Level CMS (M5.4, api.md A.8j) — khớp LEVEL_ADMIN_SELECT +
 * `counts` của backend level-authoring.service.ts. Kéo Zod: chỉ server.
 */
const count = z.number().int().nonnegative();
const dateTime = z.string().datetime();

export const adminLevelSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  code: z.string(),
  orderIndex: z.number().int().positive(),
  minBand: z.number().int().positive(),
  maxBand: z.number().int().positive(),
  status: z.enum(['draft', 'published', 'archived']),
  publishedAt: dateTime.nullable(),
  deletedAt: dateTime.nullable(),
  updatedAt: dateTime,
});

export const adminLevelListItemSchema = adminLevelSchema.extend({
  counts: z.object({
    words: count,
    wordsWithAudio: count,
    lessons: count,
    publishedLessons: count,
    tests: count,
    publishedTests: count,
    stories: count,
    publishedStories: count,
  }),
});

export const backendAdminLevelListSchema = backendEnvelope(
  z.array(adminLevelListItemSchema),
);
/** PATCH trả thẳng LevelAdmin (không `idempotent`). */
export const backendAdminLevelSchema = backendEnvelope(adminLevelSchema);

export type AdminLevelListItem = z.infer<typeof adminLevelListItemSchema>;

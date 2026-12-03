import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];
type Activity = Schemas['LessonActivityResponseDto'];

/** The part of `GET /learning/lessons/:id/activity` the lesson hero and its rows show. */
const summary = z.object({
  state: z.enum(['done', 'current', 'available', 'locked']),
  lesson: z.object({ title: z.string(), description: z.string().nullable() }),
  level: z.object({ code: z.string() }).nullable(),
  position: z.number().int(),
  sections: z.object({
    vocabulary: z.object({ wordCount: z.number().int() }),
    grammar: z.object({ topicCount: z.number().int() }),
    practice: z.object({ exerciseCount: z.number().int() }),
  }),
  progress: z.object({ completionPercent: z.number().min(0).max(100) }),
});
export type LessonSummary = z.infer<typeof summary>;

const contractMatchesOpenApi: [
  Assignable<Activity, LessonSummary>,
  Assignable<LessonSummary['lesson'], Pick<Activity['lesson'], 'title' | 'description'>>,
  Assignable<LessonSummary['sections']['vocabulary'], Pick<Activity['sections']['vocabulary'], 'wordCount'>>,
] = [true, true, true];
void contractMatchesOpenApi;

export const parseLessonSummary = (body: unknown) => successEnvelope(summary).parse(body).data;

/** A.8e learner videos (M3.8b C4): the list of one page and one video with its lines and words. */
import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

const id = z.number().int().positive();
const ms = z.number().int().nonnegative();
const level = z.object({ id, code: z.enum(['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6', 'HSK7_9']), name: z.string() });
const video = z.object({
  id,
  title: z.string(),
  channel: z.string().nullable(),
  description: z.string().nullable(),
  youtubeVideoId: z.string(),
  level,
  lineCount: ms,
  subtitleDurationMs: ms.nullable(),
});
const line = z.object({ startMs: ms, endMs: ms, hanzi: z.string(), pinyin: z.string().nullable(), meaningVi: z.string().nullable() });
const word = z.object({
  hanzi: z.string(),
  wordId: id.nullable(),
  levelCode: z.string().nullable(),
  pinyin: z.string().nullable(),
  meaningVi: z.string().nullable(),
  occurrences: ms,
  saved: z.boolean(),
});
const detail = video.extend({ lines: z.array(line), words: z.array(word) });
const pagination = z.object({ page: id, limit: id, total: ms, totalPages: ms });

export type LearnerVideo = z.infer<typeof video>;
export type VideoLine = z.infer<typeof line>;
export type VideoWord = z.infer<typeof word>;
export type VideoDetail = z.infer<typeof detail>;

const contractMatchesOpenApi: [
  Assignable<LearnerVideo, Schemas['LearnerVideoDto']>,
  Assignable<Schemas['LearnerVideoDto'], LearnerVideo>,
  Assignable<VideoDetail, Schemas['LearnerVideoDetailDto']>,
  Assignable<Schemas['LearnerVideoDetailDto'], VideoDetail>,
] = [true, true, true, true];
void contractMatchesOpenApi;

export const parseVideoPage = (body: unknown) => {
  const page = z.object({ success: z.literal(true), data: z.array(video), meta: z.object({ pagination }) }).parse(body);
  return { items: page.data, total: page.meta.pagination.total };
};
export const parseVideoDetail = (body: unknown) => successEnvelope(detail).parse(body).data;

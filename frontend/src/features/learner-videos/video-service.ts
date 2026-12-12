import 'server-only';

import { z } from 'zod';

import { backendEnvelope, backendPage } from '@/lib/api/backend-envelope';
import { backend } from '@/lib/api/server-backend';

import { YOUTUBE_ID } from './video-values';

/**
 * M3.8b: `GET /learning/videos` and `/learning/videos/:id` (A.8e) for the
 * learner pages. Only the fields the pages read are validated, so a backend
 * mismatch fails closed before rendering.
 */
const id = z.number().int().positive();
const text = z.string().nullable();

const videoSchema = z.object({
  id,
  title: z.string(),
  channel: text,
  description: text,
  youtubeVideoId: z.string().regex(YOUTUBE_ID),
  level: z.object({
    id,
    code: z.enum(['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6', 'HSK7_9']),
    name: z.string(),
  }),
  subtitleDurationMs: z.number().int().nonnegative().nullable(),
  lineCount: z.number().int().nonnegative(),
});

const detailSchema = videoSchema.extend({
  lines: z.array(
    z.object({
      startMs: z.number().int().nonnegative(),
      endMs: z.number().int().positive(),
      hanzi: z.string(),
      pinyin: text,
      meaningVi: text,
    }),
  ),
  words: z.array(
    z.object({
      hanzi: z.string(),
      wordId: id.nullable(),
      levelCode: text,
      pinyin: text,
      meaningVi: text,
      occurrences: z.number().int().positive(),
      saved: z.boolean(),
    }),
  ),
});

export const VIDEO_LIST_LIMIT = 24;

export async function getLearnerVideos(
  token: string,
  query: { levelId: number | null; page: number },
) {
  const params = new URLSearchParams({
    page: String(query.page),
    limit: String(VIDEO_LIST_LIMIT),
  });
  if (query.levelId !== null) params.set('levelId', String(query.levelId));
  return backendPage(videoSchema).parse(
    await backend.request(`/api/v1/learning/videos?${params.toString()}`, {
      token,
    }),
  );
}

export async function getLearnerVideo(token: string, videoId: number) {
  return backendEnvelope(detailSchema).parse(
    await backend.request(`/api/v1/learning/videos/${videoId}`, { token }),
  ).data;
}

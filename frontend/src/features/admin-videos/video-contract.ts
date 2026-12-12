import { z } from 'zod';

import { backendEnvelope, backendPage } from '@/lib/api/backend-envelope';

import { VIDEO_REVIEW_STATES, VIDEO_STATUSES } from './video-values';

/**
 * Contract of the admin video CMS (M3.8a A.8c/A.8d), matching
 * `backend/src/modules/cms/dto/video-authoring.dto.ts`. This module pulls Zod,
 * so only server code (service, route handlers) imports it; client
 * components take types with `import type` or values from video-values.ts.
 */

const id = z.number().int().positive();
const actorId = id.nullable();
const dateTime = z.string().datetime();

export const videoAdminSchema = z.object({
  id,
  levelId: id,
  youtubeVideoId: z.string(),
  title: z.string(),
  channel: z.string().nullable(),
  description: z.string().nullable(),
  orderIndex: z.number().int(),
  status: z.enum(VIDEO_STATUSES),
  createdById: actorId,
  updatedById: actorId,
  publishedById: actorId,
  publishedAt: dateTime.nullable(),
  deletedAt: dateTime.nullable(),
  createdAt: dateTime,
  updatedAt: dateTime,
});

export const videoSummarySchema = videoAdminSchema.extend({
  lineCount: z.number().int().nonnegative(),
  completeLineCount: z.number().int().nonnegative(),
  subtitleDurationMs: z.number().int().nonnegative().nullable(),
  wordCount: z.number().int().nonnegative(),
  linkedWordCount: z.number().int().nonnegative(),
  reviewState: z.enum(VIDEO_REVIEW_STATES),
});

export const backendVideoListSchema = backendPage(
  videoSummarySchema.extend({ latestRevision: z.unknown() }),
);

export const videoLineSchema = z.object({
  lineIndex: z.number().int().positive(),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().positive(),
  hanzi: z.string(),
  pinyin: z.string().nullable(),
  meaningVi: z.string().nullable(),
});

export const videoWordSchema = z.object({
  hanzi: z.string(),
  wordId: id.nullable(),
  levelId: id.nullable(),
  levelCode: z.string().nullable(),
  pinyin: z.string().nullable(),
  meaningVi: z.string().nullable(),
  occurrences: z.number().int().positive(),
  status: z.enum(['linked', 'pending']),
});

const reviewSchema = z.object({
  id,
  reviewerId: actorId,
  decision: z.enum(['approved', 'changes_requested', 'rejected']),
  note: z.string().nullable(),
  createdAt: dateTime,
});

export const videoRevisionSchema = z.object({
  id,
  revision: z.number().int().positive(),
  snapshot: z.unknown(),
  contentHash: z.string().nullable(),
  authorId: actorId,
  createdAt: dateTime,
  reviews: z.array(reviewSchema),
});

export const videoWordTagSchema = z.object({
  hanzi: z.string(),
  wordId: id,
  levelId: id,
  levelCode: z.string().nullable(),
  pinyin: z.string().nullable(),
  meaningVi: z.string().nullable(),
});

export const backendVideoDetailSchema = backendEnvelope(
  z.object({
    video: videoSummarySchema,
    lines: z.array(videoLineSchema),
    words: z.array(videoWordSchema),
    revisions: z.array(videoRevisionSchema),
    wordTags: z.array(videoWordTagSchema),
  }),
);

export type VideoListItem = z.infer<typeof videoSummarySchema>;
export type VideoListResponse = z.infer<typeof backendVideoListSchema>;
export type VideoDetail = z.infer<typeof backendVideoDetailSchema>['data'];
export type VideoLine = z.infer<typeof videoLineSchema>;
export type VideoWord = z.infer<typeof videoWordSchema>;
export type VideoRevision = z.infer<typeof videoRevisionSchema>;

const snapshotSchema = z.object({
  youtubeVideoId: z.string(),
  title: z.string(),
  channel: z.string().nullable(),
  description: z.string().nullable(),
  levelId: id,
  orderIndex: z.number().int(),
  lines: z.array(videoLineSchema.omit({ lineIndex: true })),
});

/**
 * What the editor starts from: the latest revision when its snapshot reads
 * (a published video may have a newer revision than its live rows), else the
 * live video. Tags are the latest revision's; the editor segments the lines
 * again because live words already carry earlier tags.
 */
export function videoEditorInitial(detail: VideoDetail) {
  const parsed = snapshotSchema.safeParse(detail.revisions[0]?.snapshot);
  const source = parsed.success
    ? parsed.data
    : { ...detail.video, lines: detail.lines };
  return {
    metadata: {
      youtubeUrl: `https://youtu.be/${source.youtubeVideoId}`,
      title: source.title,
      channel: source.channel ?? '',
      description: source.description ?? '',
      levelId: String(source.levelId),
      orderIndex: String(source.orderIndex),
    },
    lines: source.lines.map((line) => ({
      startMs: line.startMs,
      endMs: line.endMs,
      hanzi: line.hanzi,
      pinyin: line.pinyin,
      meaningVi: line.meaningVi,
    })),
    tags: Object.fromEntries(
      detail.wordTags.map(({ hanzi, ...tag }) => [hanzi, tag]),
    ),
  };
}

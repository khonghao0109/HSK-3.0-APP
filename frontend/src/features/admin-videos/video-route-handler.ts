import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import {
  exactOrigin,
  failure,
  token,
} from '@/features/content/content-route-handler';
import { parseRouteId } from '@/features/content/content-values';
import { backendDictionarySearchSchema } from '@/features/learner-dictionary/dictionary-contract';
import {
  displayPinyin,
  firstVietnamese,
  normalizeSearchQuery,
} from '@/features/learner-dictionary/dictionary-display';
import { BackendRequestError } from '@/lib/api/api-error';
import { backendEnvelope } from '@/lib/api/backend-envelope';
import { backend } from '@/lib/api/server-backend';

import { videoLineSchema, videoWordSchema } from './video-contract';

/**
 * BFF of the admin video editor (M3.8a Pha B): Origin → id → cookie → strict
 * body (Zod, unknown keys rejected) → backend. Responses keep only what the
 * editor reads; backend error codes go through for the Vietnamese messages.
 */

/** Q425 SRT bytes (DTO rule); whole JSON bodies follow the backend's 100 KB limit. */
const SRT_MAX_BYTES = 90_000;
const SRT_TOO_LARGE = 'SRT_TOO_LARGE';
export const VIDEO_BODY_MAX_BYTES = 102_400;
/** Over the backend's 180 s for a subtitle draft, so its error gets here first. */
const DRAFT_TIMEOUT_MS = 190_000;

class PayloadTooLarge extends Error {}

const id = z.number().int().positive().max(2_147_483_647);
const ms = z.number().int().min(0).max(359_999_999);
const optionalText = (max: number) => z.string().max(max).nullable().optional();

const metadata = {
  youtubeUrl: z.string().min(1).max(2048),
  title: z.string().trim().min(1).max(200),
  channel: optionalText(120),
  description: optionalText(2000),
  levelId: id,
  orderIndex: z.number().int().min(1).max(1_000_000),
};
const line = z.strictObject({
  startMs: ms,
  endMs: ms,
  hanzi: z.string().trim().min(1).max(500),
  pinyin: optionalText(1000),
  meaningVi: optionalText(1000),
});
const lines = z.array(line).min(1).max(400);

const INPUT = {
  create: z.strictObject(metadata),
  update: z.strictObject(metadata).partial(),
  parse: z.strictObject({
    srt: z
      .string()
      .min(1)
      .refine((srt) => Buffer.byteLength(srt, 'utf8') <= SRT_MAX_BYTES, {
        error: SRT_TOO_LARGE,
      }),
  }),
  draft: z.strictObject({ youtubeUrl: metadata.youtubeUrl }),
  preview: z.strictObject({ lines }),
  revision: z.strictObject({
    ...metadata,
    lines,
    wordTags: z
      .array(
        z.strictObject({
          hanzi: z.string().min(1).max(500),
          wordId: id.optional(),
          levelId: id.optional(),
        }),
      )
      .max(5000)
      .optional(),
  }),
  review: z.strictObject({
    decision: z.enum(['approved', 'changes_requested', 'rejected']),
    note: z.string().max(2000).optional(),
  }),
} as const;

const mutationOutput = backendEnvelope(
  z.looseObject({
    video: z.looseObject({ id }),
    revision: z.looseObject({ id }).optional(),
    idempotent: z.boolean().optional(),
  }),
).transform(({ data }) => ({
  videoId: data.video.id,
  ...(data.revision ? { revisionId: data.revision.id } : {}),
  idempotent: data.idempotent ?? false,
}));
const reviewOutput = backendEnvelope(
  z.looseObject({ idempotent: z.boolean() }),
).transform(({ data }) => ({ idempotent: data.idempotent }));
const subtitlesOutput = backendEnvelope(
  z.looseObject({
    lines: z.array(videoLineSchema),
    words: z.array(videoWordSchema),
  }),
).transform(({ data }) => ({ lines: data.lines, words: data.words }));

/** M3.8d: a drafted line may break the rules; the editor shows it with its issue. */
const draftOutput = backendEnvelope(
  z.looseObject({
    lines: z.array(
      videoLineSchema.extend({ startMs: z.number(), endMs: z.number() }),
    ),
    words: z.array(videoWordSchema),
    issues: z.array(
      z.object({ line: z.number().nullable(), code: z.string() }),
    ),
  }),
).transform(({ data }) => ({
  lines: data.lines,
  words: data.words,
  issues: data.issues,
}));

export type VideoAction =
  | { kind: 'create' }
  | { kind: 'update'; videoId: string }
  | { kind: 'parse' }
  | { kind: 'draft' }
  | { kind: 'preview' }
  | { kind: 'revision'; videoId: string }
  | { kind: 'review'; videoId: string; revisionId: string }
  | { kind: 'publish'; videoId: string; revisionId: string }
  | { kind: 'archive'; videoId: string };

/** Backend path, method, body schema and response mapping of an action; null on a bad id. */
function route(action: VideoAction) {
  const base = '/api/v1/admin/cms/videos';
  const video = 'videoId' in action ? parseRouteId(action.videoId) : 0;
  const revision = 'revisionId' in action ? parseRouteId(action.revisionId) : 0;
  if (video === null || revision === null) return null;
  switch (action.kind) {
    case 'create':
      return {
        path: base,
        method: 'POST',
        input: INPUT.create,
        output: mutationOutput,
      } as const;
    case 'update':
      return {
        path: `${base}/${video}`,
        method: 'PATCH',
        input: INPUT.update,
        output: mutationOutput,
      } as const;
    case 'parse':
      return {
        path: `${base}/subtitles/parse`,
        method: 'POST',
        input: INPUT.parse,
        output: subtitlesOutput,
      } as const;
    case 'draft':
      return {
        path: `${base}/subtitles/draft-from-youtube`,
        method: 'POST',
        input: INPUT.draft,
        output: draftOutput,
      } as const;
    case 'preview':
      return {
        path: `${base}/subtitles/preview`,
        method: 'POST',
        input: INPUT.preview,
        output: subtitlesOutput,
      } as const;
    case 'revision':
      return {
        path: `${base}/${video}/revisions`,
        method: 'POST',
        input: INPUT.revision,
        output: mutationOutput,
      } as const;
    case 'review':
      return {
        path: `${base}/${video}/revisions/${revision}/reviews`,
        method: 'POST',
        input: INPUT.review,
        output: reviewOutput,
      } as const;
    case 'publish':
      return {
        path: `${base}/${video}/revisions/${revision}/publish`,
        method: 'POST',
        input: null,
        output: mutationOutput,
      } as const;
    case 'archive':
      return {
        path: `${base}/${video}/archive`,
        method: 'POST',
        input: null,
        output: mutationOutput,
      } as const;
  }
}

async function readJson(request: NextRequest): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > VIDEO_BODY_MAX_BYTES) throw new PayloadTooLarge();
  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > VIDEO_BODY_MAX_BYTES)
    throw new PayloadTooLarge();
  return JSON.parse(text) as unknown;
}

function backendFailure(error: unknown): NextResponse {
  return error instanceof BackendRequestError
    ? failure(error.status, error.code, error.details)
    : failure(503);
}

function ok(data: unknown): NextResponse {
  const response = NextResponse.json({ success: true, data });
  response.headers.set('cache-control', 'no-store');
  return response;
}

export async function handleVideoMutation(
  request: NextRequest,
  action: VideoAction,
): Promise<NextResponse> {
  if (!exactOrigin(request)) return failure(403);
  const target = route(action);
  if (!target) return failure(400);
  const session = token(request);
  if (!session) return failure(401);
  let body: unknown;
  if (target.input) {
    try {
      const parsed = target.input.safeParse(await readJson(request));
      if (!parsed.success)
        return parsed.error.issues.every(
          (issue) => issue.message === SRT_TOO_LARGE,
        )
          ? failure(413, SRT_TOO_LARGE)
          : failure(400);
      body = parsed.data;
    } catch (error) {
      return error instanceof PayloadTooLarge
        ? failure(413, 'PAYLOAD_TOO_LARGE')
        : failure(400);
    }
  }
  let payload: unknown;
  try {
    payload = await backend.request(target.path, {
      token: session,
      method: target.method,
      ...(target.input ? { body } : {}),
      ...(action.kind === 'draft' ? { timeoutMs: DRAFT_TIMEOUT_MS } : {}),
    });
  } catch (error) {
    return backendFailure(error);
  }
  const parsed = target.output.safeParse(payload);
  return parsed.success ? ok(parsed.data) : failure(503);
}

/** Public dictionary words for the tag picker (Q467): what learners can see. */
export async function handleVideoDictionarySearch(
  request: NextRequest,
): Promise<NextResponse> {
  const session = token(request);
  if (!session) return failure(401);
  const query = normalizeSearchQuery(request.nextUrl.searchParams.get('q'));
  if (!query) return failure(400);
  let payload: unknown;
  try {
    payload = await backend.request(
      `/api/v1/dictionary?query=${encodeURIComponent(query)}`,
      { token: session },
    );
  } catch (error) {
    return backendFailure(error);
  }
  const parsed = backendDictionarySearchSchema.safeParse(payload);
  if (!parsed.success) return failure(503);
  return ok(
    parsed.data.data.map((word) => ({
      wordId: word.id,
      hanzi: word.hanzi,
      pinyin: displayPinyin(word),
      meaningVi: firstVietnamese(word.meanings),
      levelCode: word.level,
    })),
  );
}

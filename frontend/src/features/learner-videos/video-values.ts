import type { components } from '@/lib/api/backend-generated-types';

/**
 * Plain values of the learner video screens (M3.8b): no Zod, so the player
 * (a client component) may import them (frontend/AGENTS.md).
 */
export type LearnerVideo = components['schemas']['LearnerVideoDto'];
export type LearnerVideoDetail = components['schemas']['LearnerVideoDetailDto'];
export type LearnerVideoLine = components['schemas']['LearnerVideoLineDto'];
export type LearnerVideoWord = components['schemas']['LearnerVideoWordDto'];

export const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/u;

/** Subtitle duration (Q424), mm:ss or h:mm:ss; null without lines. */
export function videoDuration(ms: number | null): string | null {
  if (ms === null) return null;
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const pad = (value: number) => String(value).padStart(2, '0');
  const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

const LEVEL_CHAR: Record<string, string> = {
  HSK1: '一',
  HSK2: '二',
  HSK3: '三',
  HSK4: '四',
  HSK5: '五',
  HSK6: '六',
  HSK7_9: '七',
};

/**
 * Hanzi of the thumbnail tile (Q473, no i.ytimg.com image): the first two
 * hanzi of the title, else of the description, else the level number.
 */
export function thumbChars(video: {
  title: string;
  description: string | null;
  level: { code: string };
}): string {
  for (const text of [video.title, video.description ?? '']) {
    const run = /[\p{Script=Han}]+/u.exec(text)?.[0];
    if (run) return [...run].slice(0, 2).join('');
  }
  return LEVEL_CHAR[video.level.code] ?? '视';
}

/** One of the six tile colours of the mockups, stable per video. */
export function thumbTone(videoId: number): number {
  return ((videoId - 1) % 6) + 1;
}

/**
 * Index of the line shown at `ms`: the last line that started, so a gap
 * between two lines keeps the previous one (Q473); -1 before the first.
 */
export function lineIndexAt(
  lines: readonly { startMs: number }[],
  ms: number,
): number {
  let low = 0;
  let high = lines.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if ((lines[middle]?.startMs ?? Infinity) <= ms) {
      found = middle;
      low = middle + 1;
    } else high = middle - 1;
  }
  return found;
}

/** "Mở trên YouTube": built from a checked id, never from a raw string. */
export function youtubeWatchUrl(youtubeVideoId: string): string | null {
  return YOUTUBE_ID.test(youtubeVideoId)
    ? `https://www.youtube.com/watch?v=${youtubeVideoId}`
    : null;
}

export function videosHref(levelCode: string | null, page = 1): string {
  const params = new URLSearchParams();
  if (levelCode) params.set('level', levelCode);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `/learn/videos?${query}` : '/learn/videos';
}

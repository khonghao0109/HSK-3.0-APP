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

/** One piece of a subtitle line with its estimated share of the line's time (Q572). */
export type TimedToken = {
  text: string;
  startMs: number;
  endMs: number;
  /** False for punctuation and spaces: they take no time. */
  isWord: boolean;
};

const HAN = /\p{Script=Han}/u;
const ALNUM = /[\p{L}\p{N}]/u;

/**
 * Q572: the API times whole lines only, so the line's time is shared out by
 * weight. Hanzi are matched longest-first against the video's words (else one
 * by one); a run of digits or Latin letters weighs one hanzi; punctuation and
 * spaces weigh nothing.
 */
export function splitLineTimed(
  line: { startMs: number; endMs: number; hanzi: string },
  words: readonly string[],
): TimedToken[] {
  const chars = [...line.hanzi];
  const vocabulary = words
    .map((word) => [...word])
    .filter((word) => word.length > 0)
    .sort((a, b) => b.length - a.length);
  const pieces: { text: string; weight: number }[] = [];
  for (let at = 0; at < chars.length;) {
    const char = chars[at] ?? '';
    let length = 1;
    let weight = 1;
    if (HAN.test(char)) {
      const word = vocabulary.find((candidate) =>
        candidate.every((part, offset) => chars[at + offset] === part),
      );
      if (word) length = weight = word.length;
    } else {
      const alnum = ALNUM.test(char);
      const same = (next: string) =>
        !HAN.test(next) && ALNUM.test(next) === alnum;
      while (at + length < chars.length && same(chars[at + length] ?? ''))
        length += 1;
      if (!alnum) weight = 0;
    }
    pieces.push({ text: chars.slice(at, at + length).join(''), weight });
    at += length;
  }
  const total = pieces.reduce((sum, piece) => sum + piece.weight, 0);
  const span = Math.max(0, line.endMs - line.startMs);
  const at = (done: number) =>
    line.startMs + (total > 0 ? Math.round((span * done) / total) : 0);
  let done = 0;
  return pieces.map((piece) => {
    const startMs = at(done);
    done += piece.weight;
    return {
      text: piece.text,
      startMs,
      endMs: at(done),
      isWord: piece.weight > 0,
    };
  });
}

/** Karaoke state of a token at `ms`; none outside the line (the line kept in a gap is not being read). */
export function tokenStateAt(
  token: TimedToken,
  line: { startMs: number; endMs: number },
  ms: number,
): 'past' | 'now' | 'next' | undefined {
  if (ms < line.startMs || ms >= line.endMs) return undefined;
  if (ms >= token.endMs) return 'past';
  return ms >= token.startMs ? 'now' : 'next';
}

/** Q573 "Câu đang phát": the video's words read in the line, in order and once each, by the Q572 split. */
export function sentenceWords<Word extends { hanzi: string }>(
  line: { startMs: number; endMs: number; hanzi: string },
  words: readonly Word[],
): Word[] {
  const byHanzi = new Map(words.map((word) => [word.hanzi, word]));
  const found = splitLineTimed(line, [...byHanzi.keys()]).flatMap((token) => {
    const word = token.isWord ? byHanzi.get(token.text) : undefined;
    return word ? [word] : [];
  });
  return [...new Set(found)];
}

/** Q574: after the learner scrolls the lines box, it is not moved for them for this long. */
export const USER_SCROLL_HOLD_MS = 4000;

/** Q574: the box scroll that puts a line in its middle, clamped to what the box can scroll. */
export function centerScrollTop(box: {
  itemTop: number;
  itemHeight: number;
  viewHeight: number;
  contentHeight: number;
}): number {
  const max = Math.max(0, box.contentHeight - box.viewHeight);
  const top = box.itemTop + box.itemHeight / 2 - box.viewHeight / 2;
  return Math.round(Math.min(max, Math.max(0, top)));
}

/** Q574: whether the learner scrolled the lines box too recently for it to follow the video. */
export const recentlyScrolled = (lastUserScrollMs: number, nowMs: number) =>
  nowMs - lastUserScrollMs < USER_SCROLL_HOLD_MS;

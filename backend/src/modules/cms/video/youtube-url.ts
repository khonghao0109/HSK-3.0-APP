import { UnprocessableEntityException } from '@nestjs/common';

const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/u;
const YOUTU_BE_PATH = /^\/([A-Za-z0-9_-]{11})\/?$/u;
const WATCH_HOSTS = new Set([
  'www.youtube.com',
  'm.youtube.com',
  'youtube.com',
]);

export const YOUTUBE_URL_MAX_LENGTH = 2048;

/**
 * The 11-character id of a YouTube watch URL (`/watch?v=…` on www, m or bare
 * youtube.com) or a `youtu.be/…` link; null for anything else. No network
 * call: whether the video exists, is public or embeddable is not checked.
 */
export function parseYoutubeVideoId(raw: string): string | null {
  const input = raw.trim();
  if (!input || input.length > YOUTUBE_URL_MAX_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  // WHATWG URL lowercases the host and drops the default :443.
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== ''
  ) {
    return null;
  }
  if (WATCH_HOSTS.has(url.hostname)) {
    if (url.pathname !== '/watch') return null;
    const ids = url.searchParams.getAll('v');
    return ids.length === 1 && YOUTUBE_VIDEO_ID.test(ids[0]) ? ids[0] : null;
  }
  if (url.hostname === 'youtu.be') {
    return YOUTU_BE_PATH.exec(url.pathname)?.[1] ?? null;
  }
  return null;
}

/** `parseYoutubeVideoId`, refusing with `422 VIDEO_URL_INVALID`. */
export function requireYoutubeVideoId(raw: string): string {
  const id = parseYoutubeVideoId(raw);
  if (!id)
    throw new UnprocessableEntityException({
      code: 'VIDEO_URL_INVALID',
      message:
        'Use a YouTube link like https://www.youtube.com/watch?v=… or https://youtu.be/….',
    });
  return id;
}

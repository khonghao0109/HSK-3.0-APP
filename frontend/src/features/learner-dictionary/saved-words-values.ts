import type { components } from '@/lib/api/backend-generated-types';

/** Plain values of Sổ từ (Q481): no Zod, so client components may import them. */
export type SavedWord = components['schemas']['SavedWordDto'];

export const SAVED_WORDS_PATH = '/learn/dictionary/saved';
/** The `levelCode` values `GET /dictionary/saved-words` accepts (A.5). */
export const SAVED_WORD_LEVELS = [
  'HSK1',
  'HSK2',
  'HSK3',
  'HSK4',
  'HSK5',
  'HSK6',
  'HSK7_9',
] as const;
export type SavedWordLevel = (typeof SAVED_WORD_LEVELS)[number];

function first(raw: unknown): unknown {
  return Array.isArray(raw) ? raw[0] : raw;
}

/** Any other code would be a 400 from the API, so it reads as "Tất cả". */
export function savedWordLevel(raw: unknown): SavedWordLevel | null {
  const value = first(raw);
  return SAVED_WORD_LEVELS.find((level) => level === value) ?? null;
}

/** Whole numbers from 1 only: anything else (2.5, 1e3, abc) is page 1. */
export function savedWordsPage(raw: unknown): number {
  const value = first(raw);
  return typeof value === 'string' && /^[1-9]\d{0,5}$/u.test(value)
    ? Number(value)
    : 1;
}

export function savedWordsHref({
  level,
  q,
  page = 1,
}: {
  level: SavedWordLevel | null;
  q: string | null;
  page?: number;
}): string {
  const params = new URLSearchParams();
  if (level) params.set('level', level);
  if (q) params.set('q', q);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `${SAVED_WORDS_PATH}?${query}` : SAVED_WORDS_PATH;
}

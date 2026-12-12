import type { components } from '@/lib/api/backend-generated-types';

import { normalizeSearchQuery } from './dictionary-display';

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

/** What Sổ từ shows: `level` null is "Tất cả", `q` null is no search. */
export type SavedWordsFilter = {
  level: SavedWordLevel | null;
  q: string | null;
  page: number;
};

/** The list's query, checked key by key: a bad value drops its own key, and no other key is read. */
export function savedWordsFilter(
  search: Record<string, string | string[] | undefined>,
): SavedWordsFilter {
  return {
    level: savedWordLevel(search.level),
    q: normalizeSearchQuery(first(search.q)),
    page: savedWordsPage(search.page),
  };
}

function withFilter(
  path: string,
  params: URLSearchParams,
  { level, q, page }: SavedWordsFilter,
): string {
  if (level) params.set('level', level);
  if (q) params.set('q', q);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export function savedWordsHref({
  level,
  q,
  page = 1,
}: Omit<SavedWordsFilter, 'page'> & { page?: number }): string {
  return withFilter(SAVED_WORDS_PATH, new URLSearchParams(), {
    level,
    q,
    page,
  });
}

/** A word opened from the list: it takes the filter along, never a URL, and builds the way back from it. */
export function savedWordHref(id: number, filter: SavedWordsFilter): string {
  return withFilter(
    `/learn/dictionary/${id}`,
    new URLSearchParams({ from: 'saved' }),
    filter,
  );
}

/** `GET /dictionary/saved-words` (api.md A.5 "Sổ từ", Q481): one page of the learner's saved public words, newest first. */
import { z } from 'zod';

import { type Assignable } from './auth-contract';
import type { components, operations } from './backend-generated-types';

type Schemas = components['schemas'];
type Query = NonNullable<operations['DictionaryController_listSavedWords']['parameters']['query']>;
export type SavedWordsLevel = NonNullable<Query['levelCode']>;

export const SAVED_WORDS_LIMIT = 20;

const id = z.number().int().positive();
const savedWord = z.object({
  wordId: id,
  hanzi: z.string().min(1),
  pinyin: z.string(),
  meaningVi: z.string().nullable(),
  levelCode: z.string().nullable(),
  // Never a URL: the bytes come through a media grant, as on the word page.
  audio: z.object({ mediaId: id, mimeType: z.string().nullable(), duration: z.number().nullable() }).nullable(),
  savedAt: z.string(),
});
const count = z.number().int().nonnegative();
const pagination = z.object({ page: id, limit: id, total: count, totalPages: count });
export type SavedWord = z.infer<typeof savedWord>;

const contractMatchesOpenApi: [Assignable<SavedWord, Schemas['SavedWordDto']>, Assignable<Schemas['SavedWordDto'], SavedWord>] = [true, true];
void contractMatchesOpenApi;

export const parseSavedWordsPage = (body: unknown) => {
  const page = z.object({ success: z.literal(true), data: z.array(savedWord), meta: z.object({ pagination }) }).parse(body);
  const { page: number, total, totalPages } = page.meta.pagination;
  return { items: page.data, page: number, total, totalPages };
};

export function savedWordsPath({ page, levelCode, q }: { page: number; levelCode: SavedWordsLevel | null; q: string | null }): string {
  const query: Query = { page, limit: SAVED_WORDS_LIMIT, ...(levelCode ? { levelCode } : {}), ...(q ? { q } : {}) };
  return `/dictionary/saved-words?${Object.entries(query)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&')}`;
}

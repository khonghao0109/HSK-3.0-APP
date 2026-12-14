import 'server-only';

import { backend } from '@/lib/api/server-backend';
import { parseServerEnv } from '@/lib/config/env-schema';

import {
  backendDictionaryCharacterSchema,
  backendDictionarySavedSchema,
  backendDictionarySearchSchema,
  backendDictionaryWordSchema,
  backendSavedWordsSchema,
  type DictionaryCharacterDetail,
  type DictionarySearchItem,
  type DictionaryWordDetail,
} from './dictionary-contract';
import type { DictionaryHandlerDependencies } from './dictionary-route-handler';
import type { SavedWordLevel } from './saved-words-values';

// The token is always sent, also to the public routes: the backend then counts
// the 120/minute read limit per learner instead of per shared IP.

export function searchPath(q: string): string {
  return `/api/v1/dictionary?query=${encodeURIComponent(q)}`;
}

export async function searchWords(
  token: string,
  q: string,
): Promise<DictionarySearchItem[]> {
  const response = await backend.request(searchPath(q), { token });
  return backendDictionarySearchSchema.parse(response).data;
}

export async function getWord(
  token: string,
  id: number,
): Promise<DictionaryWordDetail> {
  const response = await backend.request(`/api/v1/dictionary/words/${id}`, {
    token,
  });
  return backendDictionaryWordSchema.parse(response).data;
}

export async function getCharacter(
  token: string,
  hanzi: string,
): Promise<DictionaryCharacterDetail> {
  const response = await backend.request(
    `/api/v1/dictionary/characters/${encodeURIComponent(hanzi)}`,
    { token },
  );
  return backendDictionaryCharacterSchema.parse(response).data;
}

export async function getSaved(token: string, id: number): Promise<boolean> {
  const response = await backend.request(
    `/api/v1/dictionary/words/${id}/save`,
    { token },
  );
  return backendDictionarySavedSchema.parse(response).data.saved;
}

export const SAVED_WORDS_LIMIT = 20;

/** Sổ từ (Q481): the learner's saved public words, newest saved first. */
export async function getSavedWords(
  token: string,
  query: { page: number; level: SavedWordLevel | null; q: string | null },
) {
  const params = new URLSearchParams({
    page: String(query.page),
    limit: String(SAVED_WORDS_LIMIT),
  });
  if (query.level) params.set('levelCode', query.level);
  if (query.q) params.set('q', query.q);
  return backendSavedWordsSchema.parse(
    await backend.request(`/api/v1/dictionary/saved-words?${params}`, {
      token,
    }),
  );
}

export function dictionaryDependencies(): DictionaryHandlerDependencies {
  const serverEnv = parseServerEnv();
  return {
    appOrigin: serverEnv.APP_ORIGIN,
    learnerCookieName: serverEnv.LEARNER_SESSION_COOKIE_NAME,
    production: serverEnv.NODE_ENV === 'production',
    requestBackend: (path, options) => backend.request(path, options),
  };
}

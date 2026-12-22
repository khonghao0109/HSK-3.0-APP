/** Server reads and writes of the dictionary screens (api.md A.5, M7.7c Pha C). */
import { requestJson } from '../api/client';
import { type CharacterPage, parseCharacterPage, parseSaveResult, parseSearchResults, parseTranslation, parseWordPage, parseWordSaved, type SearchItem, type Translation, type WordPage } from '../api/dictionary-contract';
import { ApiError, type AuthSession } from '../auth/session';
import { freshKey } from '../learn/lesson-progress';

type Requester = Pick<AuthSession, 'request'>;

export const searchDictionary = (session: Requester, query: string, signal: AbortSignal): Promise<SearchItem[]> =>
  requestJson(session, `/dictionary?query=${encodeURIComponent(query)}`, parseSearchResults, { signal });

/** Q569: machine translation for a query the dictionary has no entry for. */
export const translateQuery = (session: Requester, query: string, signal: AbortSignal): Promise<Translation> =>
  requestJson(session, `/dictionary/translate?query=${encodeURIComponent(query)}`, parseTranslation, { signal });

export const isWordSaved = async (session: Requester, id: number): Promise<boolean> =>
  (await requestJson(session, `/dictionary/words/${id}/save`, parseWordSaved)).saved;

/** null: no such public word (404). */
export async function loadWord(session: Requester, id: number): Promise<{ word: WordPage; saved: boolean } | null> {
  try {
    const [word, saved] = await Promise.all([requestJson(session, `/dictionary/words/${id}`, parseWordPage), isWordSaved(session, id)]);
    return { word, saved };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** Chi tiết Hán tự (M3.4d); null: no such character (404). */
export async function loadCharacter(session: Requester, hanzi: string): Promise<CharacterPage | null> {
  try {
    return await requestJson(session, `/dictionary/characters/${encodeURIComponent(hanzi)}`, parseCharacterPage);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** The state the server answers with. A new key each time: a reused one replays "saved" after an unsave. */
export async function setWordSaved(session: Requester, id: number, saved: boolean): Promise<boolean> {
  const path = `/dictionary/words/${id}/save`;
  if (!saved) return (await requestJson(session, path, parseWordSaved, { method: 'DELETE' })).saved;
  return (await requestJson(session, path, parseSaveResult, { method: 'POST', headers: { 'Idempotency-Key': freshKey() } })).saved;
}

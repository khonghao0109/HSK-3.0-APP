/** Server reads and writes of a Từ vựng unit: dictionary details and "Lưu để ôn" (api.md A.5, M7.7b Pha 2c). */
import { isConsentRequired, requestJson } from '../api/client';
import { parseSaveResult, parseWordDetail, parseWordSaved, type WordDetail } from '../api/dictionary-contract';
import type { AuthSession } from '../auth/session';

type Requester = Pick<AuthSession, 'request'>;

/** A word the dictionary cannot answer just has no example and no part of speech (web). */
export function loadWordDetails(session: Requester, wordIds: readonly number[]): Promise<(WordDetail | null)[]> {
  return Promise.all(wordIds.map((id) => requestJson(session, `/dictionary/words/${id}`, parseWordDetail).catch(() => null)));
}

/** True only when every word reads as saved. A failed read counts as not saved, since saving again is harmless. */
export async function readAllSaved(session: Requester, wordIds: readonly number[]): Promise<boolean> {
  const saved = await Promise.all(
    wordIds.map((id) =>
      requestJson(session, `/dictionary/words/${id}/save`, parseWordSaved).then(
        (state) => state.saved,
        (error: unknown) => {
          if (isConsentRequired(error)) throw error;
          return false;
        },
      ),
    ),
  );
  return saved.every(Boolean);
}

/** Saves one word at a time and records each success in `saved`, so a retry resends only the rest. */
export async function saveWords(session: Requester, wordIds: readonly number[], keyFor: (wordId: number) => string, saved: Set<number>): Promise<void> {
  for (const id of wordIds) {
    if (saved.has(id)) continue;
    // The route reads no body, so the empty JSON object requestJson sends is ignored.
    await requestJson(session, `/dictionary/words/${id}/save`, parseSaveResult, { method: 'POST', headers: { 'Idempotency-Key': keyFor(id) } });
    saved.add(id);
  }
}

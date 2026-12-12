/** "Lưu để ôn" / "Đã lưu": turns at once, goes back if the server did not take it (M7.7c Pha C). */
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { askConsentIfRequired } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import type { AuthSession } from '../auth/session';
import { isWordSaved, setWordSaved } from './dictionary-api';

export const SAVE_FAILED = 'Chưa lưu được. Vui lòng thử lại.';

/** Sends one change and says how it went; resolves to what the server keeps (the old value when it failed). */
export async function sendWordSaved(session: AuthSession, word: { id: number; hanzi: string }, wanted: boolean, announce: (message: string) => void) {
  try {
    const now = await setWordSaved(session, word.id, wanted);
    announce(now ? `Đã lưu ${word.hanzi} vào danh sách ôn tập` : `Đã bỏ ${word.hanzi} khỏi danh sách ôn tập`);
    return now;
  } catch (error) {
    askConsentIfRequired(error);
    announce(SAVE_FAILED);
    return !wanted;
  }
}

export function useSaveWord(word: { id: number; hanzi: string }, initial: boolean, announce: (message: string) => void) {
  const session = useSession();
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  // The ref also stops a second tap in the same tick, before `busy` renders.
  const sending = useRef(false);
  const presses = useRef(0);
  const shown = useRef(false);

  // Uncovered again: the same word may have been saved or unsaved on a screen above (related words).
  useFocusEffect(
    useCallback(() => {
      if (!shown.current) {
        shown.current = true;
        return;
      }
      if (sending.current) return;
      let live = true;
      const before = presses.current;
      isWordSaved(session, word.id).then(
        (now) => live && before === presses.current && setSaved(now),
        () => undefined,
      );
      return () => {
        live = false;
      };
    }, [session, word.id]),
  );

  const toggle = async () => {
    if (sending.current) return;
    sending.current = true;
    presses.current += 1;
    setBusy(true);
    const wanted = !saved;
    setSaved(wanted);
    setSaved(await sendWordSaved(session, word, wanted, announce));
    sending.current = false;
    setBusy(false);
  };

  return { saved, busy, toggle };
}

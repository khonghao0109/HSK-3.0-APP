/**
 * The flashcard session (api.md A.7b, behaviour of web review-session.tsx, Q260–Q266, Q278).
 * The schedule always comes from the server; nothing is graded twice and a retry replays.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { ReviewItem, ReviewSessionState, ReviewSummary } from '../api/review-contract';
import { askConsentIfRequired } from '../auth/app-session';
import { ApiError, NetworkError, SessionExpiredError } from '../auth/session';
import { useSession } from '../auth/session-context';
import { freshKey } from '../learn/lesson-progress';
import { completeSession, createSession, gradeCard, readCurrentSession } from './review-api';
import { clampDurationMs, gradeFailureAction, reviewCardView, type ReviewGrade } from './review-model';

/** Web transport: a grade with no answer or a 5xx is resent three times, the same key and body. */
const GRADE_RETRY_MS = [400, 800, 1200];

export type SessionPhase =
  | { kind: 'loading' }
  | { kind: 'empty' }
  | { kind: 'limit' }
  | { kind: 'failed'; step: 'load' | 'finish'; offline: boolean }
  | { kind: 'expired' }
  | { kind: 'cards' }
  | { kind: 'finishing' }
  | { kind: 'done'; summary: ReviewSummary };

export type ForgottenCard = { cardId: number; hanzi: string; pinyin: string; meaning: string };

const failure = (error: unknown) =>
  error instanceof ApiError ? { status: error.status, code: error.code } : { status: 0, code: null };

/** `onLeaveCard`: the card on screen is about to be replaced (its sound must stop). */
export function useReviewSession(onLeaveCard: () => void) {
  const session = useSession();
  const [phase, setPhase] = useState<SessionPhase>({ kind: 'loading' });
  const [state, setState] = useState<ReviewSessionState | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [pending, setPending] = useState(false);
  const [unsent, setUnsent] = useState<ReviewGrade | null>(null);
  const [forgotten, setForgotten] = useState<ForgottenCard[]>([]);
  const [shownAt, setShownAt] = useState(0);
  // One create key until a new session is asked for, so "Thử lại" replays it.
  const createKey = useRef<string | null>(null);
  const retryOf = useRef<number | undefined>(undefined);
  const sessionId = useRef<number | null>(null);
  // Q262, one entry per card: the server compares the whole body of a replayed key, so the time on
  // the card is frozen with the key. Another grade is another request.
  const sent = useRef(new Map<number, { grade: ReviewGrade; key: string; durationMs: number }>());
  // Synchronous: two taps in one tick must not send twice.
  const busy = useRef(false);
  const alive = useRef(true);
  const wait = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leave = useRef(onLeaveCard);
  useEffect(() => {
    leave.current = onLeaveCard;
  });

  const fail = useCallback((error: unknown, step: 'load' | 'finish') => {
    if (error instanceof SessionExpiredError) return;
    askConsentIfRequired(error);
    setPhase({ kind: 'failed', step, offline: error instanceof NetworkError });
  }, []);

  const finish = useCallback(async () => {
    if (sessionId.current === null) return;
    setPhase({ kind: 'finishing' });
    try {
      const result = await completeSession(session, sessionId.current);
      if (alive.current) setPhase({ kind: 'done', summary: result.summary });
    } catch (error) {
      if (!alive.current) return;
      const { status, code } = failure(error);
      if (gradeFailureAction(status, code) === 'expired') setPhase({ kind: 'expired' });
      else fail(error, 'finish');
    }
  }, [session, fail]);

  const load = useCallback(async () => {
    setPhase({ kind: 'loading' });
    try {
      // One try: after it, "Thử lại" and a settings change ask for a due session.
      const retry = retryOf.current;
      retryOf.current = undefined;
      let current = retry === undefined ? await readCurrentSession(session) : null;
      if (!current) {
        createKey.current ??= freshKey();
        await createSession(session, createKey.current, retry);
        current = await readCurrentSession(session);
      }
      if (!alive.current) return;
      if (!current) return setPhase({ kind: 'failed', step: 'load', offline: false });
      sessionId.current = current.session.sessionId;
      setState(current.session);
      setItems(current.items);
      setIndex(0);
      setFlipped(false);
      setUnsent(null);
      setShownAt(Date.now());
      if (current.items.length === 0) return await finish();
      setPhase({ kind: 'cards' });
    } catch (error) {
      if (!alive.current) return;
      const { code } = failure(error);
      if (code === 'REVIEW_NOTHING_DUE') setPhase({ kind: 'empty' });
      else if (code === 'REVIEW_DAILY_LIMIT_REACHED') setPhase({ kind: 'limit' });
      else fail(error, 'load');
    }
  }, [session, finish, fail]);

  const started = useRef(false);
  useEffect(() => {
    alive.current = true;
    if (!started.current) {
      started.current = true;
      void load();
    }
    return () => {
      alive.current = false;
      if (wait.current) clearTimeout(wait.current);
    };
  }, [load]);

  /** A new session: after an expired one, or the forgotten cards of a finished one (Q278). */
  const startOver = useCallback(
    (retrySessionId?: number) => {
      createKey.current = freshKey();
      retryOf.current = retrySessionId;
      sent.current.clear();
      setForgotten([]);
      void load();
    },
    [load],
  );

  const item = items[index] ?? null;

  const advance = useCallback(() => {
    leave.current();
    setFlipped(false);
    setUnsent(null);
    setShownAt(Date.now());
    if (index + 1 >= items.length) void finish();
    else setIndex(index + 1);
  }, [index, items.length, finish]);

  const grade = useCallback(
    async (value: ReviewGrade) => {
      // Q266: the front face cannot be graded.
      if (busy.current || !flipped || !item || phase.kind !== 'cards' || sessionId.current === null) return;
      busy.current = true;
      const kept = sent.current.get(item.cardId);
      const entry = kept?.grade === value ? kept : { grade: value, key: freshKey(), durationMs: clampDurationMs(Date.now() - shownAt) };
      sent.current.set(item.cardId, entry);
      setPending(true);
      setUnsent(null);
      const body = { cardId: item.cardId, grade: value, durationMs: entry.durationMs };
      for (let attempt = 0; ; attempt += 1) {
        try {
          const result = await gradeCard(session, sessionId.current, body, entry.key);
          if (!alive.current) return;
          setState((now) => (now ? { ...now, ...result.session } : now));
          if (value === 'again') {
            const view = reviewCardView(item.word);
            setForgotten((list) => [...list, { cardId: item.cardId, hanzi: view.hanzi, pinyin: view.pinyin, meaning: view.meaning }]);
          }
          advance();
          break;
        } catch (error) {
          if (!alive.current || error instanceof SessionExpiredError) return;
          const { status, code } = failure(error);
          const action = gradeFailureAction(status, code);
          const delay = GRADE_RETRY_MS[attempt];
          if (action === 'retry' && delay !== undefined) {
            await new Promise<void>((resolve) => {
              wait.current = setTimeout(resolve, delay);
            });
            continue;
          }
          askConsentIfRequired(error);
          if (action === 'skip') advance();
          else if (action === 'expired') {
            leave.current();
            setPhase({ kind: 'expired' });
          } else setUnsent(value);
          break;
        }
      }
      busy.current = false;
      setPending(false);
    },
    [session, flipped, item, phase.kind, shownAt, advance],
  );

  return {
    phase,
    state,
    item,
    flipped,
    pending,
    unsent,
    forgotten,
    shownAt,
    sessionId: state?.sessionId ?? null,
    flip: useCallback(() => setFlipped((value) => !value), []),
    grade,
    startOver,
    retry: phase.kind === 'failed' && phase.step === 'finish' ? finish : load,
    /** "Kết thúc phiên": complete with what has been graded. */
    end: finish,
    reload: load,
  };
}

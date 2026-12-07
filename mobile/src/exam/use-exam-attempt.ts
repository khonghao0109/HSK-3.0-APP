/**
 * The exam room (web exam-take.tsx; api.md A.9d), M7.7c Pha E. One attempt: the countdown follows the
 * server's `remainingSeconds` on a monotonic clock, answers go through the save queue and stay in
 * memory until the server has them, and the client never submits by itself at zero (Q164): it locks,
 * sends what is left and reads the attempt once the server's grace has passed.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { ExamAnswer, ExamAttemptStatus, ExamAttemptView } from '../api/exam-contract';
import { askConsentIfRequired } from '../auth/app-session';
import { SessionExpiredError } from '../auth/session';
import { useSession } from '../auth/session-context';
import { getApiBaseUrl } from '../config';
import { newIdempotencyKey } from '../placement/placement-model';
import { ExamAnswerConflict, examFailure, readAttempt, readGrants, saveAnswer, submitAttempt } from './exam-api';
import { EXAM_LOW_SECONDS, createExamTimer, type ExamTimer } from './exam-clock';
import {
  EXAM_ROOM,
  answerOf,
  draftOf,
  examCounts,
  flattenQuestions,
  initialQuestionIndex,
  listeningSectionKey,
  questionImage,
  roomCopy,
  type ExamAnswerState,
  type ExamDraft,
} from './exam-model';
import { classifySaveError, createExamSaveQueue, type ExamSaveQueue, type ExamSaveSummary } from './exam-save-queue';
import { useSectionAudio } from './use-section-audio';

/** The server keeps taking saves for 5 s past the deadline; this read comes 1 s after that and closes the attempt. */
const POST_LOCK_READ_MS = 6_000;
const FILL_DEBOUNCE_MS = 600;
/** A save that hangs holds the submit or the way out no longer than this (web: 3 s). */
const FLUSH_WAIT_MS = 3_000;
// shortcut: a fixed pause instead of the web's exponential backoff; revisit if saves get near the 240/min budget.
const SAVE_RETRY_MS = 5_000;
/** A grant lives 300 s at most: after this a picture is asked for with new ones. */
const GRANT_FRESH_MS = 240_000;

export type ExamRoomPhase = 'loading' | 'offline' | 'error' | 'missing' | 'ready';
/** Why the room takes no more answers. */
export type ExamLock = 'expired' | 'closed' | 'submitted';

type Answer = ExamAnswer | null;
const NO_ANSWER: ExamAnswerState = { answer: null, isFlagged: false };
const NO_SAVES: ExamSaveSummary = { status: 'saved', pending: 0, offline: false, halted: null, unsentKeys: [] };
const same = (a: Answer, b: Answer) => JSON.stringify(a) === JSON.stringify(b);

export function useExamAttempt(attemptId: number) {
  const session = useSession();
  const [phase, setPhase] = useState<ExamRoomPhase>('loading');
  const [attempt, setAttempt] = useState<ExamAttemptView | null>(null);
  const [index, setIndex] = useState(0);
  const [states, setStates] = useState<ReadonlyMap<string, ExamAnswerState>>(new Map());
  const [drafts, setDrafts] = useState<ReadonlyMap<string, ExamDraft>>(new Map());
  const [fillError, setFillError] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [lowNotice, setLowNotice] = useState(false);
  const [lock, setLock] = useState<ExamLock | null>(null);
  const [resultAvailable, setResultAvailable] = useState(false);
  const [saves, setSaves] = useState<ExamSaveSummary>(NO_SAVES);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [grants, setGrants] = useState<ReadonlyMap<number, string>>(new Map());
  const [notice, setNotice] = useState<{ text: string; id: number } | null>(null);
  const [submit, setSubmit] = useState<{ open: boolean; busy: boolean; error: string | null }>({ open: false, busy: false, error: null });
  const [listenKey, setListenKey] = useState<string | undefined>(undefined);

  const alive = useRef(true);
  const queue = useRef<ExamSaveQueue<Answer> | null>(null);
  const timer = useRef<ExamTimer | null>(null);
  // The answers as the learner left them, readable by the timers and the queue callbacks.
  const answers = useRef<ReadonlyMap<string, ExamAnswerState>>(new Map());
  const locked = useRef<ExamLock | null>(null);
  const fill = useRef<{ key: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const postLock = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reading = useRef<Promise<string | null> | null>(null);
  const granting = useRef<Promise<void> | null>(null);
  const grantedAt = useRef<number | null>(null);
  // Synchronous: two taps in one tick must send one POST.
  const submitting = useRef(false);
  // One key per submit intent, kept until the server has answered it.
  const submitKey = useRef<string | null>(null);
  const zeroWhileSubmitting = useRef(false);
  const noticeId = useRef(0);

  const flat = useMemo(() => (attempt ? flattenQuestions(attempt.sections) : []), [attempt]);
  const current = flat[index];

  const say = useCallback((text: string) => setNotice({ text, id: (noticeId.current += 1) }), []);

  const put = useCallback((key: string, state: ExamAnswerState | null) => {
    const next = new Map(answers.current);
    if (state) next.set(key, state);
    else next.delete(key);
    answers.current = next;
    setStates(next);
  }, []);

  /** A new send of a question the server refused: it counts as unsaved again only if this one is refused too. */
  const unfail = useCallback((key: string) => setFailed((old) => (old.has(key) ? new Set([...old].filter((other) => other !== key)) : old)), []);

  /** The blank still inside its typing pause goes to the queue now. */
  const commitFill = useCallback(() => {
    const waiting = fill.current;
    if (!waiting) return;
    clearTimeout(waiting.timer);
    fill.current = null;
    const state = answers.current.get(waiting.key);
    if (!state) return;
    unfail(waiting.key);
    queue.current?.setAnswer(waiting.key, state);
  }, [unfail]);

  const flushSaves = useCallback(() => {
    commitFill();
    return queue.current?.flush() ?? Promise.resolve();
  }, [commitFill]);

  const flushBriefly = useCallback(async () => {
    let waiting: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([flushSaves(), new Promise<void>((resolve) => (waiting = setTimeout(resolve, FLUSH_WAIT_MS)))]);
    clearTimeout(waiting);
  }, [flushSaves]);

  const finishSubmitted = useCallback(() => {
    locked.current = 'submitted';
    submitKey.current = null;
    zeroWhileSubmitting.current = false;
    timer.current?.stop();
    if (postLock.current) clearTimeout(postLock.current);
    // The attempt is final: no more saves.
    queue.current?.dispose();
    setLock('submitted');
    setResultAvailable(true);
    setSubmit({ open: false, busy: false, error: null });
  }, []);

  // What a fresh read of the attempt means for the room; set below, once `close` exists.
  const settle = useRef((view: { status: ExamAttemptStatus; remainingSeconds: number }) => void view);
  /** Reads the attempt (one request at a time): the clock follows it and a closed attempt locks the room. */
  const refresh = useCallback((): Promise<string | null> => {
    reading.current ??= readAttempt(session, attemptId)
      .then(
        (view) => {
          if (alive.current) settle.current(view);
          return view.serverNow;
        },
        () => null,
      )
      .finally(() => {
        reading.current = null;
      });
    return reading.current;
  }, [session, attemptId]);

  /** The first reason stays: a later refusal never replaces what the learner already read. */
  const close = useCallback(
    (kind: 'expired' | 'closed', confirm = true) => {
      if (locked.current) return;
      commitFill();
      locked.current = kind;
      timer.current?.stop();
      setLock(kind);
      setSubmit({ open: false, busy: false, error: null });
      // The last edits can still land inside the server's grace.
      void queue.current?.flush();
      // Q164: no submit and no navigation. This read is what makes the server close the attempt; its
      // answer decides whether "Xem kết quả" is offered, so a read that fails (offline at zero) is
      // made again. Never armed for a room already left: its last save may still come back refused.
      const confirmLock = () => {
        postLock.current = setTimeout(
          () =>
            void refresh().then((serverNow) => {
              if (serverNow === null && alive.current && locked.current !== 'submitted') confirmLock();
            }),
          POST_LOCK_READ_MS,
        );
      };
      if (confirm && alive.current) confirmLock();
    },
    [commitFill, refresh],
  );

  useEffect(() => {
    settle.current = ({ status, remainingSeconds }) => {
      if (status === 'in_progress') return void timer.current?.rebase(remainingSeconds);
      if (status !== 'invalidated') setResultAvailable(true);
      if (locked.current) return;
      if (status === 'submitted') finishSubmitted();
      else close(status === 'invalidated' ? 'closed' : 'expired', false);
    };
  });

  const load = useCallback(async () => {
    setPhase('loading');
    if (!Number.isSafeInteger(attemptId) || attemptId <= 0) return setPhase('missing');
    try {
      const view = await readAttempt(session, attemptId);
      if (!alive.current) return;
      const questions = flattenQuestions(view.sections);
      answers.current = new Map(view.answers.map((row) => [row.questionKey, { answer: row.answer, isFlagged: row.isFlagged }]));
      setStates(answers.current);
      setIndex(initialQuestionIndex(questions, view.answers));
      setAttempt(view);
      setRemaining(view.remainingSeconds);
      const saving = createExamSaveQueue<Answer>({
        send: async (questionKey, request) => {
          try {
            return await saveAnswer(session, attemptId, questionKey, request);
          } catch (error) {
            askConsentIfRequired(error);
            throw error;
          }
        },
        classify: (error) =>
          error instanceof ExamAnswerConflict ? { kind: 'api', status: 409, code: error.code, details: { current: error.current } } : classifySaveError(error),
        initialRows: view.answers,
        onChange: () => {
          if (alive.current) setSaves(saving.summary());
        },
        onRemainingSeconds: (seconds) => timer.current?.rebase(seconds),
        onConflict: (questionKey, row) => {
          // The server row wins; a half-typed draft of that question goes with it.
          put(questionKey, row && { answer: row.answer, isFlagged: row.isFlagged });
          setDrafts((old) => new Map([...old].filter(([key]) => key !== questionKey)));
          say(roomCopy.conflict(questions.find((entry) => entry.question.key === questionKey)?.number ?? 1));
        },
        onRejected: (questionKey) => setFailed((old) => new Set(old).add(questionKey)),
        onHalt: (reason, unsent) => {
          setFailed((old) => new Set([...old, ...unsent]));
          // A submit in flight owns the outcome.
          if (!submitting.current) close(reason);
        },
      });
      queue.current = saving;
      if (view.status !== 'in_progress') settle.current(view);
      else if (view.remainingSeconds === 0) close('expired');
      else {
        timer.current = createExamTimer({
          remainingSeconds: view.remainingSeconds,
          onTick: (clock) => {
            setRemaining(clock.remainingSeconds);
            if (clock.lowNotice) setLowNotice(true);
          },
          onZero: () => {
            // The server's answer to the POST decides; the zero is applied if it does not submit.
            if (submitting.current) zeroWhileSubmitting.current = true;
            else close('expired');
          },
        });
        timer.current.start();
      }
      setPhase('ready');
    } catch (error) {
      if (!alive.current || error instanceof SessionExpiredError) return;
      askConsentIfRequired(error);
      const failure = examFailure(error);
      setPhase(failure.status === 404 || failure.status === 400 ? 'missing' : failure.network ? 'offline' : 'error');
    }
  }, [session, attemptId, put, say, close]);

  // Mount and unmount only: a new `session` object under the room (token refresh, Fast Refresh) must
  // not stop the clock and the save queue of an attempt that is still open.
  const latest = useRef({ load, commitFill });
  useEffect(() => {
    latest.current = { load, commitFill };
  }, [load, commitFill]);
  useEffect(() => {
    alive.current = true;
    void latest.current.load();
    return () => {
      alive.current = false;
      timer.current?.stop();
      if (postLock.current) clearTimeout(postLock.current);
      // Leaving: what is typed or unsent gets one more try, then the queue goes quiet.
      latest.current.commitFill();
      const saving = queue.current;
      void saving?.flush().finally(() => saving.dispose());
    };
  }, []);

  // In the background the monotonic clock may stand still and saves may have failed: send what is
  // left on the way out, and on the way back take the time from the server again.
  useEffect(() => {
    const app = AppState.addEventListener('change', (state) => {
      if (!queue.current) return;
      void flushSaves();
      if (state === 'active' && locked.current !== 'submitted') void refresh();
    });
    return () => app.remove();
  }, [flushSaves, refresh]);

  // An answer the server has not taken is tried again; it is never dropped.
  useEffect(() => {
    if (saves.pending === 0 || saves.status === 'saving' || saves.halted) return undefined;
    const again = setTimeout(() => void queue.current?.flush(), SAVE_RETRY_MS);
    return () => clearTimeout(again);
  }, [saves]);

  const save = (key: string, state: ExamAnswerState) => {
    if (locked.current) return;
    if (fill.current?.key === key) {
      clearTimeout(fill.current.timer);
      fill.current = null;
    }
    put(key, state);
    unfail(key);
    queue.current?.setAnswer(key, state);
  };

  const change = (draft: ExamDraft) => {
    if (!current || locked.current) return;
    const { question } = current;
    const key = question.key;
    setDrafts((old) => new Map(old).set(key, draft));
    setFillError(null);
    const state = answers.current.get(key) ?? NO_ANSWER;
    const built = answerOf(question, draft);
    if (built.error) return setFillError(built.error);
    if (same(built.answer, state.answer)) return;
    const next = { answer: built.answer, isFlagged: state.isFlagged };
    if (question.type !== 'fill_blank') return save(key, next);
    if (next.answer !== null) {
      // Typing: one save per pause, not per key.
      if (fill.current) clearTimeout(fill.current.timer);
      put(key, next);
      fill.current = { key, timer: setTimeout(commitFill, FILL_DEBOUNCE_MS) };
    } else if (queue.current?.version(key) === null && queue.current.status(key) === 'idle') {
      // Emptied before anything was sent: there is no row to clear.
      if (fill.current) clearTimeout(fill.current.timer);
      fill.current = null;
      put(key, next);
    } else save(key, next);
  };

  const goTo = (next: number) => {
    if (next < 0 || next >= flat.length) return;
    void flushSaves();
    setFillError(null);
    setIndex(next);
  };

  const toggleFlag = () => {
    if (!current || locked.current) return;
    const state = answers.current.get(current.question.key) ?? NO_ANSWER;
    save(current.question.key, { answer: state.answer, isFlagged: !state.isFlagged });
    say(roomCopy.flagged(current.number, !state.isFlagged));
  };

  const openSubmit = () => {
    if (locked.current || submitting.current) return;
    setSubmit({ open: true, busy: false, error: null });
  };
  const closeSubmit = () => {
    if (!submitting.current) setSubmit({ open: false, busy: false, error: null });
  };
  const confirmSubmit = async () => {
    if (submitting.current || locked.current) return;
    submitting.current = true;
    setSubmit({ open: true, busy: true, error: null });
    let error: string | null = null;
    try {
      await flushBriefly();
      for (let rekeyed = false; ; ) {
        submitKey.current ??= newIdempotencyKey();
        try {
          await submitAttempt(session, attemptId, submitKey.current);
          return finishSubmitted();
        } catch (problem) {
          if (problem instanceof SessionExpiredError) return;
          const { code, network } = examFailure(problem);
          if (code === 'EXAM_ATTEMPT_ALREADY_SUBMITTED') return finishSubmitted();
          if (code === 'EXAM_ATTEMPT_EXPIRED' || code === 'EXAM_ATTEMPT_CLOSED') {
            submitKey.current = null;
            return close(code === 'EXAM_ATTEMPT_EXPIRED' ? 'expired' : 'closed');
          }
          if (code === 'EXAM_IDEMPOTENCY_KEY_REUSED' && !rekeyed) {
            rekeyed = true;
            submitKey.current = newIdempotencyKey();
            continue;
          }
          askConsentIfRequired(problem);
          // No answer at all: the same key goes out again, so a submit that did land is replayed.
          error = network ? EXAM_ROOM.submitOffline : EXAM_ROOM.submitError;
          return;
        }
      }
    } finally {
      submitting.current = false;
      const zero = zeroWhileSubmitting.current;
      zeroWhileSubmitting.current = false;
      if (alive.current && !locked.current) {
        setSubmit({ open: true, busy: false, error });
        if (zero) close('expired');
      }
    }
  };

  // Signed uris live in memory only. Asked for when a picture is on screen, never for a locked attempt.
  const loadGrants = useCallback(() => {
    if (locked.current) return;
    granting.current ??= readGrants(session, attemptId)
      .then(
        (reply) => {
          if (!alive.current) return;
          grantedAt.current = performance.now();
          const origin = new URL(getApiBaseUrl()).origin;
          setGrants(new Map(reply.grants.map((grant) => [grant.mediaId, origin + grant.url])));
        },
        (error: unknown) => {
          const failure = examFailure(error);
          if (alive.current && failure.status === 409) close(failure.code === 'EXAM_ATTEMPT_CLOSED' ? 'closed' : 'expired');
        },
      )
      .finally(() => {
        granting.current = null;
      });
  }, [session, attemptId, close]);

  const imageId = current ? (questionImage(current)?.mediaId ?? null) : null;
  useEffect(() => {
    if (imageId === null || lock) return;
    if (grantedAt.current === null || performance.now() - grantedAt.current > GRANT_FRESH_MS) loadGrants();
  }, [imageId, lock, loadGrants]);

  // Q387: the section file plays whatever question is on screen; see `listeningSectionKey`.
  const playingKey = attempt ? listeningSectionKey(attempt.sections, current?.section, listenKey) : undefined;
  if (playingKey !== listenKey) setListenKey(playingKey);
  const audio = useSectionAudio({
    session,
    attemptId,
    mediaId: attempt?.sections.find((section) => section.key === playingKey)?.audio?.mediaId ?? null,
    startedAt: attempt?.startedAt ?? '',
    serverNow: attempt?.serverNow ?? '',
    locked: lock !== null,
    refreshServerNow: refresh,
  });

  const state = (current && states.get(current.question.key)) ?? NO_ANSWER;
  const unsaved = saves.pending + failed.size;
  return {
    phase,
    reload: load,
    attempt,
    flat,
    index,
    current,
    states,
    counts: examCounts(flat, states),
    draft: (current && drafts.get(current.question.key)) ?? draftOf(state.answer),
    flagged: state.isFlagged,
    fillError,
    remainingSeconds: remaining,
    low: lock === null && remaining > 0 && remaining < EXAM_LOW_SECONDS,
    /** True from the moment the clock first went under five minutes: said once. */
    lowNotice,
    lock,
    resultAvailable,
    /** null once the room is locked. */
    saveStatus: lock ? null : saves.status === 'saving' ? ('saving' as const) : unsaved === 0 ? ('saved' as const) : ('unsaved' as const),
    /** Questions whose answer the server does not have. */
    unsaved,
    /** Of those, the ones still waiting to be sent. */
    pending: saves.pending,
    offline: saves.offline && lock === null,
    retrySaves: () => void flushSaves(),
    imageUri: imageId === null ? undefined : grants.get(imageId),
    reloadGrants: loadGrants,
    audio,
    /** Title of the section whose file plays, whatever question is on screen; null on a paper without section sound. */
    listeningTitle: attempt?.sections.find((section) => section.key === playingKey)?.title ?? null,
    notice,
    change,
    /** Return in the blank: save without waiting for the pause. */
    commit: (draft: ExamDraft) => {
      change(draft);
      void flushSaves();
    },
    toggleFlag,
    goTo,
    submit,
    openSubmit,
    closeSubmit,
    confirmSubmit,
    /** Before leaving: one more try for what is unsent, 3 s at most. */
    flushForLeave: flushBriefly,
  };
}

export type ExamRoom = ReturnType<typeof useExamAttempt>;

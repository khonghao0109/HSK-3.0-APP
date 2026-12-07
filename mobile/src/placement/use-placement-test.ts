/**
 * The state of the placement test (web placement-test, spec §1.2 and §4.1–4.3): the server owns the
 * ladder, one answer is in flight at a time, and a retry resends the same key.
 */
import { router, useNavigation } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import type { PlacementQuestion, PlacementView } from '../api/placement-contract';
import { getConsentGate } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import {
  abandonPlacement,
  answerPlacement,
  currentPlacement,
  placementFailure,
  startPlacement,
  type PlacementFailure,
} from './placement-api';
import { buildPlacementAnswer, EMPTY_DRAFT, newIdempotencyKey, type PlacementDraft } from './placement-model';

export const RESULT_ROUTE = '/onboarding/placement/result';

const QUIT_FAILED = 'Chưa thoát được. Kiểm tra mạng rồi thử lại.';
const START_FAILED = 'Chưa tải được bài kiểm tra. Kiểm tra mạng rồi thử lại.';
const ANSWER_FAILED = 'Chưa gửi được câu trả lời. Kiểm tra mạng rồi thử lại.';
const ANSWER_REJECTED = 'Câu trả lời chưa được chấp nhận. Vui lòng thử lại.';
const RATE_LIMITED = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.';
const RESYNCED = 'Câu hỏi đã thay đổi, có thể bạn đã trả lời ở nơi khác. Đây là câu đang chờ bạn.';

/** The attempt can no longer be answered. */
export const NOTICES = {
  unavailable: 'Bài xếp trình độ hiện chưa mở. Bạn vẫn có thể học theo lộ trình của mình.',
  bank: 'Chưa đủ câu hỏi để làm bài xếp trình độ. Vui lòng thử lại sau.',
  closed: 'Bài kiểm tra này đã kết thúc. Bạn có thể làm một bài mới.',
  expired: 'Bài kiểm tra đã quá 24 giờ nên không còn hiệu lực.',
} as const;
export type Notice = keyof typeof NOTICES;

type Attempt = { id: number; answeredCount: number; maxQuestions: number; question: PlacementQuestion };
type Problem = { message: string; retry: 'start' | 'answer' | 'resync' | null };
type Quit = { open: boolean; busy: boolean; error: string | null };
const CLOSED: Quit = { open: false, busy: false, error: null };

const problemOf = (failure: PlacementFailure, fallback: string, retry: Problem['retry']): Problem => ({
  message: failure.reason === 'rate_limited' ? RATE_LIMITED : fallback,
  retry,
});

export function usePlacementTest() {
  const session = useSession();
  const navigation = useNavigation();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [draft, setDraft] = useState<PlacementDraft>(EMPTY_DRAFT);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [quit, setQuit] = useState<Quit>(CLOSED);
  // Bumped when the screen reader should go to the question.
  const [focusTick, setFocusTick] = useState(0);
  const busy = useRef(false);
  const quitting = useRef(false);
  // An answer or a re-read is still on its way: only its own end may unlock the screen.
  const inFlight = useRef(false);
  const alive = useRef(true);
  const startKey = useRef<string | null>(null);
  // A retry of the same answer to the same question reuses its key.
  const answerKey = useRef<{ signature: string; key: string } | null>(null);
  const waiting = useRef<(() => void) | null>(null);

  /** True when nothing else is due: the session ended, or the consent screen took over. */
  const handled = (failure: PlacementFailure, again?: () => void) => {
    // The root layout sends an ended session to sign-in.
    if (failure.reason === 'auth') return true;
    if (failure.reason !== 'consent' || getConsentGate().onConsentRequired() !== 'redirected') return false;
    waiting.current?.();
    waiting.current = getConsentGate().subscribe(() => {
      waiting.current?.();
      waiting.current = null;
      if (alive.current) again?.();
    });
    return true;
  };

  const end = (next: Notice) => {
    // The quit dialog may be open over an answer that just ended the attempt.
    setQuit(CLOSED);
    setProblem(null);
    setAttempt(null);
    setNotice(next);
  };

  const show = (view: PlacementView) => {
    // `replace`: going back must not silently create another attempt.
    if (view.status === 'completed') return router.replace(RESULT_ROUTE);
    if (view.status !== 'in_progress' || view.question === null) return end('closed');
    setAttempt({ id: view.id, answeredCount: view.answeredCount, maxQuestions: view.maxQuestions, question: view.question });
    setDraft(EMPTY_DRAFT);
  };

  /** `POST` creates the attempt or returns the one in progress (resume). */
  const start = async (retried = false): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    startKey.current ??= newIdempotencyKey();
    let view: PlacementView | null = null;
    let failure: PlacementFailure | null = null;
    try {
      view = await startPlacement(session, startKey.current);
    } catch (error) {
      failure = placementFailure(error);
      // `POST` is limited to 10/hour, resumes included: a live attempt can still be read.
      if (failure.reason === 'rate_limited') view = await currentPlacement(session).catch(() => null);
    }
    busy.current = false;
    if (!alive.current) return;
    if (view) {
      startKey.current = null;
      setProblem(null);
      show(view);
      // The "Thử lại" that had the focus is gone with its alert.
      if (retried) setFocusTick((tick) => tick + 1);
      return;
    }
    if (!failure || handled(failure, () => void start(retried))) return;
    if (failure.reason === 'unavailable') end('unavailable');
    else if (failure.code === 'PLACEMENT_BANK_UNAVAILABLE') end('bank');
    else setProblem(problemOf(failure, START_FAILED, 'start'));
  };

  /**
   * The attempt is over, but the answer routes do not say how. `abandon` does: a no-op on an
   * abandoned attempt, `409` only on a completed one.
   */
  const finishEnded = async (id: number) => {
    let completed = false;
    try {
      await abandonPlacement(session, id);
    } catch (error) {
      completed = placementFailure(error).code === 'PLACEMENT_NOT_IN_PROGRESS';
    }
    if (quitting.current || !alive.current) return;
    if (completed) router.replace(RESULT_ROUTE);
    else end('closed');
  };

  /** Runs one round trip, marked as still on its way until it ends. */
  const roundTrip = async (run: () => Promise<void>) => {
    inFlight.current = true;
    try {
      await run();
    } finally {
      inFlight.current = false;
    }
  };

  /** After a 409 mismatch: read the pending question again and show it. */
  const resync = async () => {
    let view: PlacementView | null;
    try {
      view = await currentPlacement(session);
    } catch (error) {
      if (quitting.current || !alive.current) return;
      const failure = placementFailure(error);
      if (!handled(failure)) setProblem(problemOf(failure, START_FAILED, 'resync'));
      return;
    }
    if (quitting.current || !alive.current) return;
    setProblem(null);
    if (view === null) {
      if (attempt) await finishEnded(attempt.id);
      return;
    }
    show(view);
    setInfo(RESYNCED);
    setFocusTick((tick) => tick + 1);
  };

  const unlock = () => {
    busy.current = false;
    setSending(false);
  };

  /** `typed`: the field's own text when Return sends it, newer than `draft` if it has not rendered. */
  const submit = async (typed?: string) => {
    if (!attempt || busy.current || quitting.current) return;
    const { question } = attempt;
    const built = buildPlacementAnswer(question, typed === undefined ? draft : { ...draft, text: typed });
    if ('error' in built) return setProblem({ message: built.error, retry: null });
    const signature = JSON.stringify([question.key, built.answer]);
    if (answerKey.current?.signature !== signature) answerKey.current = { signature, key: newIdempotencyKey() };
    busy.current = true;
    setSending(true);
    // A pending "Thử lại" stays mounted so it keeps the focus.
    setProblem((previous) => (previous?.retry ? previous : null));
    setInfo(null);
    const body = { questionKey: question.key, answer: built.answer, idempotencyKey: answerKey.current.key };
    await roundTrip(() => deliver(attempt, body));
  };

  /** Sends the answer and acts on the reply. A reply that arrives during a quit is dropped: the quit unlocks. */
  const deliver = async (sent: Attempt, body: Parameters<typeof answerPlacement>[2]) => {
    try {
      const reply = await answerPlacement(session, sent.id, body);
      if (quitting.current || !alive.current) return;
      answerKey.current = null;
      setProblem(null);
      // Stays locked: the result replaces this screen.
      if (reply.status === 'completed') return router.replace(RESULT_ROUTE);
      if (reply.nextQuestion === null) await resync();
      else {
        setAttempt({ ...sent, answeredCount: reply.answeredCount, question: reply.nextQuestion });
        setDraft(EMPTY_DRAFT);
        setFocusTick((tick) => tick + 1);
      }
    } catch (error) {
      if (quitting.current || !alive.current) return;
      const failure = placementFailure(error);
      if (handled(failure)) return unlock();
      if (failure.code === 'PLACEMENT_QUESTION_MISMATCH' || failure.code === 'IDEMPOTENCY_KEY_REUSED') {
        answerKey.current = null;
        setProblem(null);
        await resync();
      } else if (failure.code === 'PLACEMENT_EXPIRED') end('expired');
      else if (failure.code === 'PLACEMENT_NOT_IN_PROGRESS') await finishEnded(sent.id);
      else if (failure.reason === 'unavailable') end('unavailable');
      else if (failure.reason === 'rejected') setProblem({ message: ANSWER_REJECTED, retry: null });
      else setProblem(problemOf(failure, ANSWER_FAILED, 'answer'));
    }
    unlock();
  };

  const retry = async () => {
    if (problem?.retry === 'answer') return submit();
    if (busy.current) return;
    if (problem?.retry === 'start') return start(true);
    busy.current = true;
    await roundTrip(resync);
    busy.current = false;
  };

  const restart = () => {
    setNotice(null);
    setProblem(null);
    setInfo(null);
    startKey.current = null;
    answerKey.current = null;
    unlock();
    void start(true);
  };

  // Hồ sơ right underneath means the test was entered from there (directly, or through its result's
  // "Làm lại"): go back to it. Onboarding goes home as before.
  const leave = () => {
    const { routes, index } = navigation.getState() ?? { routes: [], index: 0 };
    if (routes[index - 1]?.name === 'profile') router.back();
    else router.replace('/home');
  };

  const openQuit = () => {
    // Nothing to abandon yet.
    if (!attempt) return leave();
    setQuit({ open: true, busy: false, error: null });
  };

  const closeQuit = () => {
    if (!quitting.current) setQuit(CLOSED);
  };

  const confirmQuit = async () => {
    if (!attempt || quitting.current) return;
    quitting.current = true;
    setQuit({ open: true, busy: true, error: null });
    try {
      await abandonPlacement(session, attempt.id);
    } catch (error) {
      const failure = placementFailure(error);
      if (failure.code === 'PLACEMENT_NOT_IN_PROGRESS') return router.replace(RESULT_ROUTE);
      if (failure.reason !== 'unavailable') {
        quitting.current = false;
        // An answer that returned meanwhile was ignored: unlock the screen. One still on its way
        // keeps it locked and is acted on when it comes.
        if (!inFlight.current) unlock();
        // The consent screen would open under the dialog: the dialog goes.
        setQuit(handled(failure) ? CLOSED : { open: true, busy: false, error: QUIT_FAILED });
        return;
      }
    }
    leave();
  };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      waiting.current?.();
    };
  }, []);

  // Once per mount (the ref also covers a double effect).
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  });

  /** Changes are ignored while an answer is on its way. */
  const change = (next: PlacementDraft) => {
    if (!busy.current) setDraft(next);
  };

  return { attempt, draft, change, notice, problem, info, sending, quit, focusTick, submit, retry, restart, leave, openQuit, closeQuit, confirmQuit };
}

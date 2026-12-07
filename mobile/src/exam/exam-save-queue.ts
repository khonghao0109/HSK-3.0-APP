/**
 * In-memory autosave queue of the exam room (single-PUT subset of web exam-save-queue.ts),
 * M7.7c Pha E. Pure: no React, no timers; transport, key generator and error reading are injected.
 * Nothing is persisted: answers live in memory only, like on web.
 *
 * shortcut: no batch route, no backoff timer and no fill_blank debounce here; the caller debounces
 * its own `setAnswer` and calls `flush()` to retry (foreground, "Thử lại", before submit and at
 * the lock). Add the batch route when offline backlogs get near the 240/min single-PUT budget.
 */
import { newIdempotencyKey } from '../placement/placement-model';

export type ExamAnswerBody<A = unknown> = { answer: A; isFlagged: boolean };

export type ExamSaveRequest<A = unknown> = ExamAnswerBody<A> & {
  /** `null` = no row yet; otherwise the last version the server gave. Never 0, never invented. */
  expectedVersion: number | null;
  idempotencyKey: string;
};

export type ExamSaveReply = { version: number; remainingSeconds?: number };

export type ExamSavedRow<A = unknown> = ExamAnswerBody<A> & { version: number };

export type ExamSaveFailure =
  | { kind: 'network' }
  | { kind: 'api'; status: number; code: string | null; details?: unknown }
  | { kind: 'unknown' };

export type ExamHaltReason = 'expired' | 'closed';
export type QuestionSaveStatus = 'idle' | 'saving' | 'saved' | 'unsaved';

export type ExamSaveSummary = {
  status: 'saving' | 'saved' | 'unsaved';
  /** Questions with an answer the server has not acknowledged (in flight included). */
  pending: number;
  /** True from a network failure until the next save that lands. */
  offline: boolean;
  halted: ExamHaltReason | null;
  /** Questions whose answer was lost when the queue halted. */
  unsentKeys: string[];
};

export type ExamSaveQueueInput<A = unknown> = {
  /** Resolves with the saved row; rejects with an error `classify` can read. */
  send: (questionKey: string, request: ExamSaveRequest<A>) => Promise<ExamSaveReply>;
  newKey?: () => string;
  classify?: (error: unknown) => ExamSaveFailure;
  /** Answers loaded with the attempt seed the versions. */
  initialRows?: (ExamSavedRow<A> & { questionKey: string })[];
  /** Any status or summary may have changed. */
  onChange?: () => void;
  onRemainingSeconds?: (seconds: number) => void;
  /** The server row won and the learner's answer was dropped: show `current` (null = no answer). */
  onConflict?: (questionKey: string, current: ExamSavedRow<A> | null) => void;
  /** The server refused this answer for good; it was dropped and the question reads unsaved. */
  onRejected?: (questionKey: string, failure: { status: number; code: string | null }) => void;
  onHalt?: (reason: ExamHaltReason, unsentKeys: string[]) => void;
};

export type ExamSaveQueue<A = unknown> = {
  setAnswer: (questionKey: string, body: ExamAnswerBody<A>) => void;
  /**
   * One pass over everything unsent. Resolves when nothing is pending, the queue is halted, or
   * what is left could not reach the server in this pass (check `summary().pending`).
   */
  flush: () => Promise<void>;
  status: (questionKey: string) => QuestionSaveStatus;
  version: (questionKey: string) => number | null;
  summary: () => ExamSaveSummary;
  /** The screen is gone: no more requests, no more events. */
  dispose: () => void;
};

/** Reads `NetworkError` / `ApiError` of the session by shape, plus an optional `details`. */
export function classifySaveError(error: unknown): ExamSaveFailure {
  if (typeof error !== 'object' || error === null) return { kind: 'unknown' };
  if ('name' in error && error.name === 'NetworkError') return { kind: 'network' };
  if (!('status' in error) || typeof error.status !== 'number') return { kind: 'unknown' };
  return {
    kind: 'api',
    status: error.status,
    code: 'code' in error && typeof error.code === 'string' ? error.code : null,
    details: 'details' in error ? error.details : undefined,
  };
}

const isVersion = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= 1;

const isRow = <A>(value: unknown): value is ExamSavedRow<A> =>
  typeof value === 'object' &&
  value !== null &&
  'answer' in value &&
  'isFlagged' in value &&
  typeof value.isFlagged === 'boolean' &&
  'version' in value &&
  isVersion(value.version);

// Kept and retried with the same key: the server may or may not have applied the body.
const isRetryable = (status: number) =>
  status === 401 || status === 403 || status === 429 || status >= 500;

type Entry<A> = { body: ExamAnswerBody<A>; key: string; rekeyed: boolean };

type QuestionState<A> = {
  version: number | null;
  /** Sent (or being sent) and not acknowledged: replayed verbatim before any newer edit. */
  sent: Entry<A> | null;
  /** Newest edit, never sent yet. */
  pending: Entry<A> | null;
  busy: boolean;
  running: Promise<void> | null;
  failed: boolean;
};

export function createExamSaveQueue<A = unknown>(input: ExamSaveQueueInput<A>): ExamSaveQueue<A> {
  const newKey = input.newKey ?? newIdempotencyKey;
  const classify = input.classify ?? classifySaveError;
  const states = new Map<string, QuestionState<A>>();
  let offline = false;
  let halted: ExamHaltReason | null = null;
  let unsentKeys: string[] = [];
  let disposed = false;

  const stateFor = (questionKey: string): QuestionState<A> => {
    let state = states.get(questionKey);
    if (state === undefined) {
      state = { version: null, sent: null, pending: null, busy: false, running: null, failed: false };
      states.set(questionKey, state);
    }
    return state;
  };
  for (const row of input.initialRows ?? []) stateFor(row.questionKey).version = row.version;

  const changed = (): void => {
    if (!disposed) input.onChange?.();
  };

  const halt = (reason: ExamHaltReason): void => {
    // Report the unsent questions before clearing them, so the locked panel can say
    // "Có câu chưa lưu được trước khi hết giờ.".
    unsentKeys = [...states].filter(([, state]) => state.sent ?? state.pending).map(([key]) => key);
    halted = reason;
    for (const state of states.values()) {
      state.failed = state.sent !== null || state.pending !== null;
      state.sent = null;
      state.pending = null;
    }
    input.onHalt?.(reason, [...unsentKeys]);
  };

  /** True when the loop may go on with the next body of this question. */
  const fail = (questionKey: string, state: QuestionState<A>, entry: Entry<A>, error: unknown): boolean => {
    const failure = classify(error);
    if (failure.kind === 'network') offline = true;
    if (failure.kind !== 'api' || isRetryable(failure.status)) return false;
    if (failure.code === 'EXAM_ATTEMPT_EXPIRED' || failure.code === 'EXAM_ATTEMPT_CLOSED') {
      halt(failure.code === 'EXAM_ATTEMPT_EXPIRED' ? 'expired' : 'closed');
      return false;
    }
    if (failure.code === 'EXAM_IDEMPOTENCY_KEY_REUSED' && !entry.rekeyed) {
      state.sent = { body: entry.body, key: newKey(), rekeyed: true };
      return true;
    }
    const details = failure.details;
    if (
      failure.code === 'EXAM_ANSWER_VERSION_CONFLICT' &&
      typeof details === 'object' &&
      details !== null &&
      'current' in details
    ) {
      const current = details.current;
      if (current === null || isRow<A>(current)) {
        state.version = current === null ? null : current.version;
        state.sent = null;
        // A newer edit is still waiting: it goes out with the adopted version, nothing is lost.
        if (state.pending === null) input.onConflict?.(questionKey, current);
        return true;
      }
    }
    state.sent = null;
    state.failed = true;
    input.onRejected?.(questionKey, { status: failure.status, code: failure.code });
    return true;
  };

  const run = async (questionKey: string, state: QuestionState<A>): Promise<void> => {
    state.busy = true;
    try {
      while (halted === null && !disposed) {
        if (state.sent === null) {
          state.sent = state.pending;
          state.pending = null;
        }
        const entry = state.sent;
        if (entry === null) return;
        state.failed = false;
        changed();
        let reply: ExamSaveReply;
        try {
          reply = await input.send(questionKey, {
            answer: entry.body.answer,
            isFlagged: entry.body.isFlagged,
            expectedVersion: state.version,
            idempotencyKey: entry.key,
          });
        } catch (error) {
          // A reply that comes back after the halt or the unmount changes nothing.
          if (halted !== null || disposed || !fail(questionKey, state, entry, error)) return;
          continue;
        }
        if (halted !== null || disposed) return;
        // A 2xx without a usable version is an unknown outcome: replay it, never invent a version.
        if (!isVersion(reply.version)) return;
        state.version = reply.version;
        state.sent = null;
        offline = false;
        if (typeof reply.remainingSeconds === 'number') input.onRemainingSeconds?.(reply.remainingSeconds);
      }
    } finally {
      state.busy = false;
      changed();
    }
  };

  const kick = (questionKey: string, state: QuestionState<A>): Promise<void> => {
    if (state.busy && state.running !== null) return state.running;
    if (halted !== null || disposed || (state.sent === null && state.pending === null)) {
      return Promise.resolve();
    }
    const running = run(questionKey, state).finally(() => {
      if (state.running === running) state.running = null;
    });
    state.running = running;
    return running;
  };

  const status = (questionKey: string): QuestionSaveStatus => {
    const state = states.get(questionKey);
    if (state === undefined) return 'idle';
    if (state.busy && halted === null) return 'saving';
    if (state.failed || state.sent !== null || state.pending !== null) return 'unsaved';
    return state.version === null ? 'idle' : 'saved';
  };

  return {
    setAnswer(questionKey, body) {
      if (halted !== null || disposed) return;
      const state = stateFor(questionKey);
      state.pending = { body, key: newKey(), rekeyed: false };
      void kick(questionKey, state);
    },
    async flush() {
      await Promise.all([...states].map(([questionKey, state]) => kick(questionKey, state)));
    },
    status,
    version: (questionKey) => states.get(questionKey)?.version ?? null,
    summary() {
      const all = [...states.keys()].map(status);
      return {
        status: all.includes('saving') ? 'saving' : all.includes('unsaved') ? 'unsaved' : 'saved',
        pending: [...states.values()].filter((state) => state.sent ?? state.pending).length,
        offline,
        halted,
        unsentKeys: [...unsentKeys],
      };
    },
    dispose() {
      disposed = true;
    },
  };
}

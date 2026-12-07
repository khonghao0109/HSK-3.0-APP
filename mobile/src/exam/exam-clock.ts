/**
 * Exam countdown and Listening position (web exam-timer.ts + exam-listening-clock.ts), M7.7c Pha E.
 * Pure: no React, clocks injected. The countdown is a deadline on a monotonic clock, rebased from
 * every server `remainingSeconds`; it never compares the device clock with `expiresAt`.
 */

export const EXAM_LOW_SECONDS = 300;
export const EXAM_TIMER_TICK_MS = 250;
export const LISTENING_DRIFT_SECONDS = 2;

export const EXAM_EXPIRED_MESSAGE = 'Hết giờ. Bài làm đã được lưu.';
export const EXAM_CLOSED_MESSAGE = 'Bài thi đã kết thúc.';
export const EXAM_SUBMITTED_MESSAGE = 'Bài đã được nộp.';
export const EXAM_UNSAVED_BEFORE_EXPIRY = 'Có câu chưa lưu được trước khi hết giờ.';
export const EXAM_UNSAVED_BEFORE_SUBMIT = 'Có câu chưa lưu được trước khi nộp.';
export const EXAM_LOW_NOTICE = 'Còn dưới 5 phút.';

export type ExamClockState = {
  /** Whole seconds shown to the learner. */
  remainingSeconds: number;
  low: boolean;
  /** True exactly once, when the clock first drops below five minutes. */
  lowNotice: boolean;
};

export type ExamTimer = {
  start: () => void;
  stop: () => void;
  rebase: (remainingSeconds: number) => void;
};

const whole = (seconds: number) => Math.max(0, Math.floor(seconds));
const isLow = (seconds: number) => seconds > 0 && seconds < EXAM_LOW_SECONDS;

/** MM:SS; minutes go above 59 (a 2-hour paper reads 120:00). */
export function formatTimer(totalSeconds: number): string {
  const safe = whole(totalSeconds);
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

export function timerLabel(totalSeconds: number): string {
  const safe = whole(totalSeconds);
  return `Thời gian còn lại: ${String(Math.floor(safe / 60))} phút ${String(safe % 60)} giây`;
}

/**
 * `onTick` runs on every tick and on every rebase, so the warning never waits a tick.
 * `now` must be monotonic: `performance.now()` on React Native. It can stall while the device
 * sleeps, so the caller rebases from a fresh attempt read when the app returns to the foreground.
 */
export function createExamTimer(input: {
  remainingSeconds: number;
  onTick: (state: ExamClockState) => void;
  onZero: () => void;
  now?: () => number;
}): ExamTimer {
  const now = input.now ?? (() => performance.now());
  let deadlineMs = now() + whole(input.remainingSeconds) * 1_000;
  let lowNoticeShown = false;
  let zeroFired = false;
  let handle: ReturnType<typeof setInterval> | null = null;
  let stopped = false;

  const remaining = () => Math.max(0, Math.ceil((deadlineMs - now()) / 1_000));

  const emit = (): void => {
    const remainingSeconds = remaining();
    const low = isLow(remainingSeconds);
    const lowNotice = low && !lowNoticeShown;
    if (lowNotice) lowNoticeShown = true;
    input.onTick({ remainingSeconds, low, lowNotice });
    if (remainingSeconds === 0 && !zeroFired) {
      zeroFired = true;
      input.onZero();
    }
  };

  return {
    start() {
      if (handle !== null || stopped) return;
      emit();
      handle = setInterval(emit, EXAM_TIMER_TICK_MS);
    },
    stop() {
      stopped = true;
      if (handle !== null) clearInterval(handle);
      handle = null;
    },
    rebase(remainingSeconds) {
      if (stopped) return;
      const fromServer = now() + whole(remainingSeconds) * 1_000;
      // A late or out-of-order reply may only shorten the deadline; the server never adds exam
      // time. A local clock that already hit zero takes the server value (recovery path).
      if (remaining() > 0) deadlineMs = Math.min(deadlineMs, fromServer);
      else {
        deadlineMs = fromServer;
        if (remaining() > 0) zeroFired = false;
      }
      emit();
    },
  };
}

export type ListeningClock = {
  /** Seconds since the attempt started; never goes back. */
  elapsed: () => number;
};

/** Listening position = `serverNow − startedAt` of the attempt (Q387). */
export function createListeningClock(input: {
  startedAt: string;
  serverNow: string;
  mono?: () => number;
  wall?: () => number;
}): ListeningClock {
  const mono = input.mono ?? (() => performance.now());
  const wall = input.wall ?? (() => Date.now());
  const base = Math.max(0, (Date.parse(input.serverNow) - Date.parse(input.startedAt)) / 1_000 || 0);
  const monoAt = mono();
  const wallAt = wall();
  // The larger delta: the monotonic clock stands still while the device sleeps, the wall clock
  // can be set back. In neither case may audio that has already passed be played again.
  return { elapsed: () => base + Math.max(0, mono() - monoAt, wall() - wallAt) / 1_000 };
}

export type ListeningPoint = { ended: boolean; position: number; remaining: number };

/** `duration` comes from the player's metadata, in seconds; `null` until it is known. */
export function listeningPoint(elapsed: number, duration: number): ListeningPoint | null {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const position = Math.min(Math.max(0, elapsed), duration);
  return { ended: position >= duration, position, remaining: duration - position };
}

/** The player is re-seeked only when it is more than 2 s away from the server position. */
export const needsReseek = (playerSeconds: number, position: number): boolean =>
  Math.abs(playerSeconds - position) > LISTENING_DRIFT_SECONDS;

/**
 * Length in seconds of a section file as the attempt snapshot gives it, 0 when it gives none. Used
 * only for a file the player never loaded. 10 000 and above is milliseconds, below it seconds: older
 * snapshots stored seconds (api.md A.9d), and a section file is never shorter than 10 s nor longer
 * than 10 000 s.
 */
// shortcut: unit guessed from magnitude, remove once all snapshots carry milliseconds
export function snapshotSeconds(durationMs: number | null | undefined): number {
  if (durationMs == null || !Number.isFinite(durationMs) || durationMs <= 0) return 0;
  return durationMs >= 10_000 ? durationMs / 1_000 : durationMs;
}

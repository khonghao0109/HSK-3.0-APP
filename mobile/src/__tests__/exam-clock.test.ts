/** Exam countdown and Listening position (web exam-timer.ts, exam-listening-clock.ts), M7.7c Pha E. */
import {
  createExamTimer,
  createListeningClock,
  formatTimer,
  listeningPoint,
  needsReseek,
  snapshotSeconds,
  timerLabel,
  type ExamClockState,
} from '../exam/exam-clock';

describe('countdown', () => {
  let nowMs: number;
  let ticks: ExamClockState[];
  let zeros: number;

  const timer = (remainingSeconds: number) =>
    createExamTimer({
      remainingSeconds,
      now: () => nowMs,
      onTick: (state) => ticks.push(state),
      onZero: () => {
        zeros += 1;
      },
    });
  const advance = (ms: number) => {
    nowMs += ms;
    jest.advanceTimersByTime(ms);
  };

  beforeEach(() => {
    jest.useFakeTimers();
    nowMs = 50_000;
    ticks = [];
    zeros = 0;
  });
  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('counts down on the injected monotonic clock', () => {
    const clock = timer(600);
    clock.start();
    advance(10_000);
    expect(ticks.at(-1)?.remainingSeconds).toBe(590);
    clock.stop();
  });

  it('a rebase never extends the deadline', () => {
    const clock = timer(600);
    clock.start();
    advance(100_000);
    clock.rebase(900);
    expect(ticks.at(-1)?.remainingSeconds).toBe(500);
    clock.stop();
  });

  it('a rebase shortens the deadline', () => {
    const clock = timer(600);
    clock.start();
    clock.rebase(400);
    expect(ticks.at(-1)?.remainingSeconds).toBe(400);
    advance(1_000);
    expect(ticks.at(-1)?.remainingSeconds).toBe(399);
    clock.stop();
  });

  it('an expired local clock accepts the server value again', () => {
    const clock = timer(1);
    clock.start();
    advance(2_000);
    expect(ticks.at(-1)?.remainingSeconds).toBe(0);
    clock.rebase(30);
    expect(ticks.at(-1)?.remainingSeconds).toBe(30);
    clock.stop();
  });

  it('gives the low-time notice exactly once under 300 seconds', () => {
    const clock = timer(301);
    clock.start();
    expect(ticks.some((state) => state.low)).toBe(false);
    advance(2_000);
    expect(ticks.at(-1)?.low).toBe(true);
    advance(20_000);
    expect(ticks.filter((state) => state.lowNotice)).toHaveLength(1);
    clock.stop();
  });

  it('gives the notice once when the room opens already under 300 seconds', () => {
    const clock = timer(120);
    clock.start();
    advance(5_000);
    expect(ticks.filter((state) => state.lowNotice)).toHaveLength(1);
    expect(ticks[0]?.lowNotice).toBe(true);
    clock.stop();
  });

  it('gives the notice at once when a rebase drops under 300 seconds', () => {
    const clock = timer(600);
    clock.start();
    clock.rebase(200);
    expect(ticks.at(-1)).toMatchObject({ remainingSeconds: 200, low: true, lowNotice: true });
    advance(1_000);
    expect(ticks.filter((state) => state.lowNotice)).toHaveLength(1);
    clock.stop();
  });

  it('calls onZero once', () => {
    const clock = timer(2);
    clock.start();
    advance(1_000);
    expect(zeros).toBe(0);
    advance(1_000);
    expect(zeros).toBe(1);
    advance(5_000);
    expect(zeros).toBe(1);
    expect(ticks.at(-1)).toMatchObject({ remainingSeconds: 0, low: false });
    clock.stop();
  });

  it('calls onZero when the server says zero', () => {
    const clock = timer(600);
    clock.start();
    clock.rebase(0);
    expect(zeros).toBe(1);
    clock.stop();
  });

  it('stops ticking after stop', () => {
    const clock = timer(600);
    clock.start();
    clock.stop();
    const seen = ticks.length;
    advance(5_000);
    expect(ticks).toHaveLength(seen);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('shows MM:SS with minutes above 59', () => {
    expect(formatTimer(7_325)).toBe('122:05');
    expect(formatTimer(59)).toBe('00:59');
    expect(formatTimer(-3)).toBe('00:00');
  });

  it('reads the time for screen readers', () => {
    expect(timerLabel(125)).toBe('Thời gian còn lại: 2 phút 5 giây');
  });
});

describe('listening position', () => {
  const startedAt = '2026-12-07T08:00:00.000Z';
  const at = (seconds: number) => new Date(Date.parse(startedAt) + seconds * 1_000).toISOString();

  const clock = (serverSeconds: number) => {
    const time = { mono: 1_000, wall: 9_000_000 };
    const listening = createListeningClock({ startedAt, serverNow: at(serverSeconds), mono: () => time.mono, wall: () => time.wall });
    return { time, listening };
  };

  it('starts at serverNow minus startedAt, not at zero', () => {
    expect(clock(95).listening.elapsed()).toBe(95);
  });

  it('never starts before zero', () => {
    expect(clock(-10).listening.elapsed()).toBe(0);
  });

  it('follows the wall clock when the monotonic clock stood still (device slept)', () => {
    const { time, listening } = clock(95);
    time.mono += 1_000;
    time.wall += 40_000;
    expect(listening.elapsed()).toBe(135);
  });

  it('follows the monotonic clock when the wall clock was set back', () => {
    const { time, listening } = clock(95);
    time.mono += 7_000;
    time.wall -= 60_000;
    expect(listening.elapsed()).toBe(102);
  });

  it('is null while the duration is unknown', () => {
    expect(listeningPoint(10, Number.NaN)).toBeNull();
    expect(listeningPoint(10, 0)).toBeNull();
    expect(listeningPoint(10, Number.POSITIVE_INFINITY)).toBeNull();
  });

  it('gives position and remaining time inside the file', () => {
    expect(listeningPoint(95, 300)).toEqual({ ended: false, position: 95, remaining: 205 });
  });

  it('has ended once past the file duration', () => {
    expect(listeningPoint(300, 300)).toEqual({ ended: true, position: 300, remaining: 0 });
    expect(listeningPoint(450, 300)).toEqual({ ended: true, position: 300, remaining: 0 });
  });

  it('re-seeks only when the player drifts more than 2 seconds', () => {
    expect(needsReseek(97, 95)).toBe(false);
    expect(needsReseek(93, 95)).toBe(false);
    expect(needsReseek(97.5, 95)).toBe(true);
    expect(needsReseek(92, 95)).toBe(true);
  });
});

describe('length of a section file from the snapshot', () => {
  it('reads 10 000 and above as milliseconds', () => {
    expect(snapshotSeconds(600_000)).toBe(600);
    expect(snapshotSeconds(10_000)).toBe(10);
    expect(snapshotSeconds(12_345)).toBe(12.345);
  });

  it('reads anything below 10 000 as seconds (older snapshots)', () => {
    expect(snapshotSeconds(9_999)).toBe(9_999);
    expect(snapshotSeconds(600)).toBe(600);
    expect(snapshotSeconds(10)).toBe(10);
  });

  it.each([null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY])('has no length for %s', (value) => {
    expect(snapshotSeconds(value)).toBe(0);
  });
});

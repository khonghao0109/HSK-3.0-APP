import { describe, expect, it, vi } from 'vitest';

import { createListeningClock, listeningPoint } from './exam-listening-clock';

const STARTED = '2026-12-04T09:00:00.000Z';

function harness(serverNow: string, refresh?: () => Promise<string | null>) {
  const time = { mono: 5_000, wall: 1_000_000 };
  const clock = createListeningClock({
    startedAt: STARTED,
    serverNow,
    refresh: refresh ?? (async () => null),
    mono: () => time.mono,
    wall: () => time.wall,
  });
  return { clock, time };
}

describe('listening clock (Q387)', () => {
  it('starts at serverNow − startedAt, not at zero, and keeps running', () => {
    const { clock, time } = harness('2026-12-04T09:02:00.000Z');
    expect(clock.elapsed()).toBe(120);
    time.mono += 30_000;
    time.wall += 30_000;
    expect(clock.elapsed()).toBe(150);
  });

  it('takes the larger local delta, so a sleeping device never replays', () => {
    const { clock, time } = harness('2026-12-04T09:00:10.000Z');
    time.mono += 1_000;
    time.wall += 60_000;
    expect(clock.elapsed()).toBe(70);
    // Đồng hồ máy bị chỉnh lùi: đồng hồ đơn điệu vẫn đi tới.
    time.mono += 100_000;
    time.wall -= 3_600_000;
    expect(clock.elapsed()).toBe(111);
  });

  it('moves forward to a fresher serverNow and asks for it only once', async () => {
    const refresh = vi.fn(async () => '2026-12-04T09:05:00.000Z');
    const { clock } = harness('2026-12-04T09:00:10.000Z', refresh);
    await Promise.all([clock.ready(), clock.ready()]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(clock.elapsed()).toBe(300);
  });

  it('ignores an older, missing or failing refresh', async () => {
    for (const refresh of [
      async () => '2026-12-04T09:00:01.000Z',
      async () => null,
      async () => 'not-a-date',
      async () => Promise.reject(new TypeError('offline')),
    ]) {
      const { clock } = harness('2026-12-04T09:01:00.000Z', refresh);
      await clock.ready();
      expect(clock.elapsed()).toBe(60);
    }
  });

  it('asks again when the refresh failed or brought nothing', async () => {
    const refresh = vi
      .fn<() => Promise<string | null>>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(null)
      .mockResolvedValue('2026-12-04T09:05:00.000Z');
    const { clock } = harness('2026-12-04T09:00:10.000Z', refresh);
    await clock.ready();
    await clock.ready();
    await clock.ready();
    await clock.ready();
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(clock.elapsed()).toBe(300);
  });

  it('reports position and time left, and ends past the file length', () => {
    expect(listeningPoint(120, 600)).toEqual({
      ended: false,
      position: 120,
      remaining: 480,
    });
    expect(listeningPoint(600, 600)).toEqual({
      ended: true,
      position: 600,
      remaining: 0,
    });
    expect(listeningPoint(9_999, 600)?.ended).toBe(true);
    expect(listeningPoint(10, Number.NaN)).toBeNull();
    expect(listeningPoint(10, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

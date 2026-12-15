import { dayStart } from '../../common/utils/vietnam-day';

import { dashboardRange } from './dashboard-range';

describe('dashboardRange', () => {
  // 00:30 on 15/12 in Viet Nam, still 14/12 in UTC.
  const now = new Date('2026-12-14T17:30:00Z');

  it('defaults to the last 30 VN days', () => {
    expect(dashboardRange({}, now)).toEqual({
      from: '2026-11-16',
      to: '2026-12-15',
      previousFrom: '2026-10-17',
      previousTo: '2026-11-15',
    });
  });

  it('crosses a leap day and a year', () => {
    expect(
      dashboardRange({ from: '2024-01-01', to: '2024-03-01' }, now),
    ).toMatchObject({ previousFrom: '2023-11-01', previousTo: '2023-12-31' });
  });

  it('starts a day at midnight in Viet Nam', () => {
    expect(dayStart('2026-12-15').toISOString()).toBe(
      '2026-12-14T17:00:00.000Z',
    );
  });

  it('takes a last day of today and refuses tomorrow, by the VN calendar', () => {
    // 06:30 on 15/12 in Viet Nam.
    const night = new Date('2026-12-14T23:30:00Z');
    expect(
      dashboardRange({ from: '2026-12-01', to: '2026-12-15' }, night),
    ).toMatchObject({ to: '2026-12-15', previousTo: '2026-11-30' });
    // 23:59 on 14/12 in Viet Nam: the 15th has not started.
    const evening = new Date('2026-12-14T16:59:00Z');
    for (const [to, at] of [
      ['2026-12-16', night],
      ['2026-12-15', evening],
      // A whole month asked halfway through it.
      ['2026-12-31', night],
    ] as const) {
      expect(() => dashboardRange({ from: '2026-12-01', to }, at)).toThrow(
        expect.objectContaining({
          response: expect.objectContaining({
            code: 'DASHBOARD_RANGE_INVALID',
            message: expect.stringContaining('to not in the future'),
          }),
        }),
      );
    }
  });

  it.each([
    { from: '2026-12-02', to: '2026-12-01' },
    { from: '2026-02-30', to: '2026-03-01' },
    { to: '2026-13-01' },
    { from: '2025-12-01', to: '2026-12-02' },
    { from: '2026-12-16', to: '2026-12-20' },
    { from: '1999-12-31', to: '2000-01-05' },
    { to: '0001-01-15' },
  ])('refuses %p', (query) => {
    expect(() => dashboardRange(query, now)).toThrow();
  });
});

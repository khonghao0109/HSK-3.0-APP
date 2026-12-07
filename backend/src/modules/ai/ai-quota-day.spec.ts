import { aiQuotaDay, providerQuotaDay } from './ai-quota-day';

const at = (iso: string, tz: string) => {
  const { day, resetsAt } = aiQuotaDay(new Date(iso), tz);
  return [day, resetsAt.toISOString()];
};

describe('aiQuotaDay (chat-spec §4: the day of the profile timezone)', () => {
  it('uses the local date and the next local midnight in Hồ Chí Minh', () => {
    const tz = 'Asia/Ho_Chi_Minh';
    expect(at('2026-12-07T16:59:59.999Z', tz)).toEqual([
      '2026-12-07',
      '2026-12-07T17:00:00.000Z',
    ]);
    // 00:00 local on 08/12: a new day that resets one full day later.
    expect(at('2026-12-07T17:00:00.000Z', tz)).toEqual([
      '2026-12-08',
      '2026-12-08T17:00:00.000Z',
    ]);
  });

  it('gives two learners different days at the same instant', () => {
    const instant = '2026-12-07T10:30:00.000Z';
    expect(at(instant, 'Pacific/Kiritimati')).toEqual([
      '2026-12-08',
      '2026-12-08T10:00:00.000Z',
    ]);
    expect(at(instant, 'Pacific/Pago_Pago')).toEqual([
      '2026-12-06',
      '2026-12-07T11:00:00.000Z',
    ]);
    expect(at(instant, 'UTC')).toEqual([
      '2026-12-07',
      '2026-12-08T00:00:00.000Z',
    ]);
  });

  it('handles a zone with a half-hour offset', () => {
    expect(at('2026-12-07T18:29:00.000Z', 'Asia/Kolkata')).toEqual([
      '2026-12-07',
      '2026-12-07T18:30:00.000Z',
    ]);
  });

  it('keeps the real length of a day that changes to or from DST', () => {
    const tz = 'America/New_York';
    // 01/11/2026 has 25 hours: 04:00Z to 05:00Z the next day.
    expect(at('2026-11-01T12:00:00.000Z', tz)).toEqual([
      '2026-11-01',
      '2026-11-02T05:00:00.000Z',
    ]);
    // 08/03/2026 has 23 hours: 05:00Z to 04:00Z the next day.
    expect(at('2026-03-08T12:00:00.000Z', tz)).toEqual([
      '2026-03-08',
      '2026-03-09T04:00:00.000Z',
    ]);
  });

  it('always resets after now and within about a day', () => {
    for (const tz of ['Asia/Ho_Chi_Minh', 'America/New_York', 'UTC']) {
      for (let hour = 0; hour < 48; hour += 1) {
        const now = new Date(Date.UTC(2026, 10, 1, hour, 17));
        const gap = aiQuotaDay(now, tz).resetsAt.getTime() - now.getTime();
        expect(gap).toBeGreaterThan(0);
        expect(gap).toBeLessThanOrEqual(25 * 3_600_000);
      }
    }
  });
});

describe('providerQuotaDay (chat-spec §5: the provider resets at Pacific midnight)', () => {
  const at = (iso: string) => {
    const { day, resetsAt } = providerQuotaDay(new Date(iso));
    return [day, resetsAt.toISOString()];
  };

  it('is 08:00 UTC, 15:00 in Việt Nam, while the US is on standard time', () => {
    expect(at('2026-12-07T10:00:00.000Z')).toEqual([
      '2026-12-07',
      '2026-12-08T08:00:00.000Z',
    ]);
    // One millisecond before the reset still belongs to the day before.
    expect(at('2026-12-07T07:59:59.999Z')).toEqual([
      '2026-12-06',
      '2026-12-07T08:00:00.000Z',
    ]);
  });

  it('is 07:00 UTC, 14:00 in Việt Nam, during US daylight saving time', () => {
    expect(at('2026-07-01T10:00:00.000Z')).toEqual([
      '2026-07-01',
      '2026-07-02T07:00:00.000Z',
    ]);
    expect(at('2026-07-01T07:00:00.000Z')).toEqual([
      '2026-07-01',
      '2026-07-02T07:00:00.000Z',
    ]);
  });
});

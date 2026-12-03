import { formatDate } from '../consent/consent-model';
import { homeDateLabel } from '../learn/format';
import { todayInVietnam } from '../onboarding/plan-api';

describe('homeDateLabel', () => {
  it('formats the date in Vietnam time', () => {
    // 2026-12-02T18:30Z is already Thursday 03/12 in Asia/Ho_Chi_Minh (UTC+7).
    expect(homeDateLabel(new Date('2026-12-02T18:30:00Z'))).toBe('Thứ Năm, 03/12/2026');
    expect(homeDateLabel(new Date('2026-11-16T23:00:00Z'))).toBe('Thứ Ba, 17/11/2026');
    expect(homeDateLabel(new Date('2026-12-06T05:00:00Z'))).toBe('Chủ Nhật, 06/12/2026');
  });

  it('does not depend on Intl date data, which Hermes builds lack (K4: "Thứ, /03/12")', () => {
    const spy = jest
      .spyOn(Intl, 'DateTimeFormat')
      // Mimics the broken parts seen on the iOS Simulator.
      .mockImplementation(() => ({ formatToParts: () => [{ type: 'weekday', value: 'thứ' }] }) as never);
    try {
      expect(homeDateLabel(new Date('2026-12-02T18:30:00Z'))).toBe('Thứ Năm, 03/12/2026');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('dates sent to the backend or shown on consent avoid Intl too', () => {
  it('todayInVietnam and consent formatDate keep working when Intl date data is broken', () => {
    const spy = jest
      .spyOn(Intl, 'DateTimeFormat')
      .mockImplementation(() => ({ format: () => '', formatToParts: () => [] }) as never);
    try {
      expect(todayInVietnam(new Date('2026-12-01T18:30:00Z'))).toBe('2026-12-02');
      expect(formatDate('2026-11-30T20:00:00Z')).toBe('01/12/2026');
    } finally {
      spy.mockRestore();
    }
  });
});

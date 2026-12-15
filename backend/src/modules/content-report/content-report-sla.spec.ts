import {
  appealDeadlines,
  businessDeadline,
  isOverdue,
  reportDeadlines,
} from './content-report-sla';

const vn = (local: string) => new Date(`${local}+07:00`);

/** December 2026: the 14th is a Monday, the 18th a Friday. */
describe('businessDeadline', () => {
  it.each([
    ['Monday, 1 day', '2026-12-14T09:00:00', 1, '2026-12-16T00:00:00'],
    ['Friday → Monday', '2026-12-18T09:00:00', 1, '2026-12-22T00:00:00'],
    ['sent on Saturday', '2026-12-19T09:00:00', 1, '2026-12-22T00:00:00'],
    ['sent on Sunday', '2026-12-20T23:59:59', 1, '2026-12-22T00:00:00'],
    ['Thursday, 2 days', '2026-12-17T09:00:00', 2, '2026-12-22T00:00:00'],
    ['Monday, 5 days', '2026-12-14T09:00:00', 5, '2026-12-22T00:00:00'],
    ['Monday, 10 days', '2026-12-14T09:00:00', 10, '2026-12-29T00:00:00'],
    ['across the new year', '2026-12-31T09:00:00', 1, '2027-01-02T00:00:00'],
  ])('%s', (_, sentAt, days, deadline) => {
    expect(businessDeadline(vn(sentAt), days)).toEqual(vn(deadline));
  });

  it('uses the day in Viet Nam, not in UTC', () => {
    // 17:30 UTC on Thursday is 00:30 on Friday in Viet Nam.
    expect(businessDeadline(new Date('2026-12-17T17:30:00Z'), 1)).toEqual(
      new Date('2026-12-21T17:00:00Z'),
    );
    // 16:59 UTC is still Thursday there.
    expect(businessDeadline(new Date('2026-12-17T16:59:59Z'), 1)).toEqual(
      new Date('2026-12-18T17:00:00Z'),
    );
  });
});

describe('deadlines of Q519', () => {
  const monday = vn('2026-12-14T09:00:00');

  it.each(['inappropriate', 'wrong_answer', 'copyright'] as const)(
    '%s is high priority: 1 day, then 3 days',
    (category) => {
      expect(reportDeadlines(category, monday)).toEqual({
        firstResponseDueAt: vn('2026-12-16T00:00:00'),
        resolveDueAt: vn('2026-12-18T00:00:00'),
      });
    },
  );

  it.each(['wrong_meaning', 'wrong_pinyin', 'audio_problem', 'other'] as const)(
    '%s is normal priority: 2 days, then 10 days',
    (category) => {
      expect(reportDeadlines(category, monday)).toEqual({
        firstResponseDueAt: vn('2026-12-17T00:00:00'),
        resolveDueAt: vn('2026-12-29T00:00:00'),
      });
    },
  );

  it('an appeal has 2 days, then 5 days', () => {
    expect(appealDeadlines(monday)).toEqual({
      firstResponseDueAt: vn('2026-12-17T00:00:00'),
      resolveDueAt: vn('2026-12-22T00:00:00'),
    });
  });
});

describe('isOverdue', () => {
  const firstResponseDueAt = vn('2026-12-16T00:00:00');
  const resolveDueAt = vn('2026-12-18T00:00:00');
  const at = (status: Parameters<typeof isOverdue>[0]['status'], now: Date) =>
    isOverdue({ status, firstResponseDueAt, resolveDueAt }, now);

  it('a new report is late from its first-response deadline', () => {
    expect(at('new', new Date(firstResponseDueAt.getTime() - 1))).toBe(false);
    expect(at('new', firstResponseDueAt)).toBe(true);
  });

  it('a claimed report is late from its resolve deadline only', () => {
    expect(at('in_progress', firstResponseDueAt)).toBe(false);
    expect(at('in_progress', new Date(resolveDueAt.getTime() - 1))).toBe(false);
    expect(at('in_progress', resolveDueAt)).toBe(true);
  });

  it.each(['resolved', 'rejected'] as const)('%s is never late', (status) => {
    expect(at(status, vn('2027-12-31T00:00:00'))).toBe(false);
  });
});

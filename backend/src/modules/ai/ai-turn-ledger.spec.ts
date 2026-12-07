import { aiCounterKeys } from './ai-turn-ledger';

describe('aiCounterKeys (chat-spec §4, ADR-010 §5)', () => {
  it('names the windows of a fixed instant and says when each one ends', () => {
    // 10:30:25 UTC is 02:30 in Los Angeles, on standard time.
    expect(aiCounterKeys(new Date('2026-12-07T10:30:25.000Z'), 7)).toEqual({
      userMinute: {
        key: 'ai:user:7:minute:29943990',
        expireAt: new Date('2026-12-07T10:31:00.000Z'),
      },
      projectMinute: {
        key: 'ai:project:minute:29943990',
        expireAt: new Date('2026-12-07T10:31:00.000Z'),
      },
      projectDay: {
        key: 'ai:project:day:2026-12-07',
        expireAt: new Date('2026-12-08T08:00:00.000Z'),
      },
    });
  });

  it('starts a new minute window on the minute and a new day at Pacific midnight', () => {
    const before = aiCounterKeys(new Date('2026-07-01T06:59:59.999Z'), 7);
    const after = aiCounterKeys(new Date('2026-07-01T07:00:00.000Z'), 7);
    expect([before.projectDay.key, after.projectDay.key]).toEqual([
      'ai:project:day:2026-06-30',
      'ai:project:day:2026-07-01',
    ]);
    expect([
      before.projectDay.expireAt.toISOString(),
      after.projectDay.expireAt.toISOString(),
    ]).toEqual(['2026-07-01T07:00:00.000Z', '2026-07-02T07:00:00.000Z']);
    expect(before.userMinute.key).not.toBe(after.userMinute.key);
  });
});

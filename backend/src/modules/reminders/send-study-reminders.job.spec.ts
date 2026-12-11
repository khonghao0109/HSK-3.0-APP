import { SendStudyRemindersJob } from './send-study-reminders.job';
import {
  findDueReminders,
  type DueStudyReminder,
} from './study-reminder.reader';

jest.mock('./study-reminder.reader', () => ({
  ...jest.requireActual<object>('./study-reminder.reader'),
  findDueReminders: jest.fn(),
}));

const findDue = jest.mocked(findDueReminders);

function due(userId: number): DueStudyReminder {
  return {
    userId,
    email: `u${userId}@example.test`,
    localDate: '2026-12-11',
    reminderTime: '19:00',
    learningPurpose: 'hsk_exam',
    targetBand: 1,
  };
}

/** A clock the test moves forward; every read is recorded. */
function fakeClock(start: string) {
  let now = new Date(start).getTime();
  const reads: string[] = [];
  return {
    clock: () => {
      const value = new Date(now);
      reads.push(value.toISOString());
      return value;
    },
    advance: (minutes: number) => {
      now += minutes * 60_000;
    },
    reads,
  };
}

function setup() {
  const send = jest.fn<Promise<void>, [unknown]>().mockResolvedValue(undefined);
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: 1 }]),
    $executeRaw: jest.fn().mockResolvedValue(0),
    studyReminderDispatch: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const job = new SendStudyRemindersJob(
    null,
    prisma as never,
    { send } as never,
    { getOrThrow: () => 'https://app.example' } as never,
  );
  return { job, send };
}

describe('SendStudyRemindersJob clock (F12)', () => {
  beforeEach(() => findDue.mockReset());

  it('[J1] reads a fresh now for every batch', async () => {
    const { job } = setup();
    const time = fakeClock('2026-12-11T12:00:00.000Z');
    const firstBatch = Array.from({ length: 200 }, (_, i) => due(i + 1));
    findDue.mockImplementation((_db, now, options) => {
      if (options.limit === 1)
        return Promise.resolve([due(options.afterUserId! + 1)]);
      // Sending a whole batch takes time.
      time.advance(3);
      return Promise.resolve(
        now.toISOString() === '2026-12-11T12:00:00.000Z' ? firstBatch : [],
      );
    });

    await job.run(time.clock);

    const batchNows = findDue.mock.calls
      .filter(([, , options]) => options.limit === 200)
      .map(([, now]) => now.toISOString());
    expect(batchNows).toEqual([
      '2026-12-11T12:00:00.000Z',
      '2026-12-11T12:03:00.000Z',
    ]);
  });

  it('[J2] checks again right before each send, with the time of that moment, and skips who is no longer due', async () => {
    const { job, send } = setup();
    const time = fakeClock('2026-12-11T12:00:00.000Z');
    findDue.mockImplementation((_db, now, options) => {
      if (options.limit === 1) {
        // User 2 studied (or the 60-minute window closed) since the batch was read.
        const userId = options.afterUserId! + 1;
        time.advance(1);
        return Promise.resolve(userId === 2 ? [] : [due(userId)]);
      }
      return Promise.resolve([due(1), due(2), due(3)]);
    });

    const summary = await job.run(time.clock);

    const checks = findDue.mock.calls.filter(([, , o]) => o.limit === 1);
    expect(
      checks.map(([, now, o]) => [now.toISOString(), o.afterUserId]),
    ).toEqual([
      ['2026-12-11T12:00:00.000Z', 0],
      ['2026-12-11T12:01:00.000Z', 1],
      ['2026-12-11T12:02:00.000Z', 2],
    ]);
    expect(
      send.mock.calls.map(([mail]) => (mail as { to: string }).to),
    ).toEqual(['u1@example.test', 'u3@example.test']);
    expect(summary).toMatchObject({ due: 3, sent: 2 });
  });

  it('[J3] skips a learner whose re-check lands on another local day', async () => {
    const { job, send } = setup();
    const time = fakeClock('2026-12-11T16:59:00.000Z');
    findDue.mockImplementation((_db, _now, options) =>
      Promise.resolve(
        options.limit === 1
          ? [{ ...due(1), localDate: '2026-12-12' }]
          : [due(1)],
      ),
    );
    await job.run(time.clock);
    expect(send).not.toHaveBeenCalled();
  });
});

import { completeTopic, LessonLockedError, ProgressNotSavedError, startLesson } from '../learn/lesson-progress';
import type { AuthSession } from '../auth/session';

const mockMarkStudied = jest.fn(async () => undefined);
jest.mock('../reminders/studied', () => ({ markStudied: () => mockMarkStudied() }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const conflict = () =>
  new Response(JSON.stringify({ success: false, error: { code: 'CONFLICT', message: 'x' }, meta }), { status: 409 });

type Call = { method: string; path: string; key: string | null };
type Status = 'not_started' | 'learning' | 'done';

/** A backend with one lesson (1) and one topic (5); writes follow the A.7 rules. */
function backend(state: { lesson: Status; topic: Status; locked?: boolean }) {
  const calls: Call[] = [];
  const activity = () => ({
    state: state.locked ? 'locked' : 'current',
    lesson: { id: 1, title: 'Gia đình', description: null },
    level: null,
    position: 1,
    progress: { status: state.lesson, completionPercent: 0 },
    topics: [{ id: 5, title: 'T', subtitle: null, type: 'grammar', orderIndex: 1, content: [], progress: { status: state.topic, completionPercent: 0 }, exercises: [] }],
    standaloneExercises: [],
  });
  const session: Pick<AuthSession, 'request'> = {
    request: jest.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const key = new Headers(init?.headers).get('Idempotency-Key');
      calls.push({ method, path, key });
      if (method === 'GET') return ok(activity());
      if (path === '/learning/lessons/1/start') {
        if (state.locked || state.lesson !== 'not_started') return conflict();
        state.lesson = 'learning';
        return ok({ lessonId: 1, status: 'learning' }, 201);
      }
      if (path === '/learning/topics/5/start') {
        if (state.lesson === 'not_started' || state.topic !== 'not_started') return conflict();
        state.topic = 'learning';
        return ok({ topicId: 5, status: 'learning' }, 201);
      }
      if (path === '/learning/topics/5/complete') {
        if (state.topic !== 'learning') return conflict();
        state.topic = 'done';
        return ok({ topicId: 5, status: 'done' }, 201);
      }
      throw new Error(`unexpected ${method} ${path}`);
    }),
  };
  return { session, calls, state };
}

const writes = (calls: Call[]) => calls.filter((c) => c.method === 'POST').map((c) => c.path);

// M7.3: a finished topic or lesson is a learning day on this phone; that day's reminder is skipped.
describe('lesson progress and the study reminder', () => {
  beforeEach(() => mockMarkStudied.mockClear());

  it('marks the day studied once a topic is completed', async () => {
    const { session } = backend({ lesson: 'learning', topic: 'learning' });
    await completeTopic(session, 1, 5);
    expect(mockMarkStudied).toHaveBeenCalledTimes(1);
  });

  it('marks nothing when the progress was not saved', async () => {
    const stuck = backend({ lesson: 'learning', topic: 'learning' });
    const request = stuck.session.request as jest.Mock;
    const real = request.getMockImplementation();
    request.mockImplementation(async (path: string, init?: RequestInit) =>
      path === '/learning/topics/5/complete' ? conflict() : real?.(path, init),
    );
    await expect(completeTopic(stuck.session, 1, 5)).rejects.toBeInstanceOf(ProgressNotSavedError);
    expect(mockMarkStudied).not.toHaveBeenCalled();
  });
});

describe('lesson progress writes (A.7, like the web BFF)', () => {
  it('starts the lesson with a key derived from its id, so a second start replays instead of failing', async () => {
    const { session, calls } = backend({ lesson: 'not_started', topic: 'not_started' });
    await startLesson(session, 1);
    expect(calls[0]).toEqual({ method: 'POST', path: '/learning/lessons/1/start', key: 'lesson-start-1' });
  });

  it('treats "already started" as started and a locked lesson as locked', async () => {
    await expect(startLesson(backend({ lesson: 'learning', topic: 'not_started' }).session, 1)).resolves.toBeUndefined();
    await expect(startLesson(backend({ lesson: 'not_started', topic: 'not_started', locked: true }).session, 1)).rejects.toBeInstanceOf(LessonLockedError);
  });

  it('completes a topic in a fresh lesson by starting the lesson and the topic first', async () => {
    const { session, calls, state } = backend({ lesson: 'not_started', topic: 'not_started' });
    await completeTopic(session, 1, 5);
    expect(writes(calls)).toEqual(['/learning/lessons/1/start', '/learning/topics/5/start', '/learning/topics/5/complete']);
    expect(state.topic).toBe('done');
    const keys = calls.filter((c) => c.method === 'POST').map((c) => c.key ?? '');
    for (const key of keys) expect(key).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('does not start a topic that is already learning, and writes nothing for a done topic', async () => {
    const learning = backend({ lesson: 'learning', topic: 'learning' });
    await completeTopic(learning.session, 1, 5);
    expect(writes(learning.calls)).toEqual(['/learning/topics/5/complete']);

    const done = backend({ lesson: 'learning', topic: 'done' });
    await completeTopic(done.session, 1, 5);
    expect(writes(done.calls)).toEqual([]);
  });

  it('counts a 409 as success only when the topic really is done afterwards', async () => {
    const raced = backend({ lesson: 'learning', topic: 'learning' });
    const request = raced.session.request as jest.Mock;
    const real = request.getMockImplementation();
    // Another device completes the topic between our read and our write.
    request.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === '/learning/topics/5/complete') {
        raced.state.topic = 'done';
        return conflict();
      }
      return real?.(path, init);
    });
    await expect(completeTopic(raced.session, 1, 5)).resolves.toBeUndefined();

    const stuck = backend({ lesson: 'learning', topic: 'learning' });
    const stuckRequest = stuck.session.request as jest.Mock;
    const stuckReal = stuckRequest.getMockImplementation();
    stuckRequest.mockImplementation(async (path: string, init?: RequestInit) =>
      path === '/learning/topics/5/complete' ? conflict() : stuckReal?.(path, init),
    );
    await expect(completeTopic(stuck.session, 1, 5)).rejects.toThrow();
  });
});

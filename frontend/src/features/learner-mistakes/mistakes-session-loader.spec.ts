import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';
import type { LessonPlayerActivity } from '@/features/learner-lesson/lesson-player-contract';

import { loadMistakeSession } from './mistakes-session-loader';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({ backend: {} }));
vi.mock('@/features/learner-lesson/lesson-activity-service', () => ({
  getLessonPlayerActivity: vi.fn(),
}));

const meta = { requestId: 'r', timestamp: 't' };

function item(id: number, lessonId: number, type = 'mcq') {
  return {
    source: 'lesson',
    id,
    type,
    skill: null,
    preview: `câu ${String(id)}`,
    wrongCount: 1,
    lastWrongAt: '2026-10-18T08:00:00.000Z',
    fixed: false,
    levelCode: 'HSK1',
    lesson: {
      id: lessonId,
      title: `Bài học ${String(lessonId)}`,
      orderIndex: lessonId,
    },
    test: null,
    ai: { attemptId: 9, questionKey: null },
  };
}

function page(items: unknown[]) {
  return {
    success: true,
    data: items,
    meta: {
      ...meta,
      pagination: { page: 1, limit: 50, total: items.length, totalPages: 1 },
    },
  };
}

function activity(
  exerciseIds: number[],
  state: LessonPlayerActivity['state'] = 'available',
): LessonPlayerActivity {
  return {
    lesson: { id: 1, title: 'x' },
    state,
    progress: { status: 'learning' },
    topics: [],
    standaloneExercises: exerciseIds.map((id) => ({
      id,
      type: 'mcq',
      prompt: `p${String(id)}`,
      content: {
        options: [
          { id: 'a', text: 'A' },
          { id: 'b', text: 'B' },
        ],
      },
      orderIndex: id,
      latestAttempt: { attemptId: 1 },
    })),
  };
}

describe('mistake session queue loader (M3.6 Pha 2b)', () => {
  it('reads open lesson mistakes with the filters and attaches each exercise', async () => {
    const readMistakes = vi
      .fn()
      .mockResolvedValue(page([item(11, 4), item(12, 5, 'fill_blank')]));
    const readLesson = vi.fn((_token: string, lessonId: number) =>
      Promise.resolve(activity(lessonId === 4 ? [5, 11] : [99])),
    );
    const items = await loadMistakeSession(
      'tok',
      { start: 12, lessonId: null, levelCode: 'HSK1' },
      { readMistakes, readLesson },
    );
    expect(readMistakes).toHaveBeenCalledWith(
      '/api/v1/learning/mistakes?page=1&limit=50&source=lesson&status=open&levelCode=HSK1',
      'tok',
    );
    expect(items.map((entry) => entry.id)).toEqual([12, 11]);
    expect(items[0]).toMatchObject({
      lessonId: 5,
      kicker: 'Bài 5 · Bài học 5 · Điền từ',
      // Exercise 12 is no longer in its lesson: skipped in the session.
      exercise: null,
      number: null,
    });
    expect(items[1]?.exercise).toMatchObject({ id: 11, kind: 'mcq' });
    // G5: "Câu N" is its place in the lesson, not in the queue.
    expect(items[1]?.number).toBe(2);
    expect(readLesson).toHaveBeenCalledTimes(2);
  });

  it('reads further pages until it finds the start item (review 11/12)', async () => {
    const onPage = (n: number, items: unknown[]) => ({
      success: true,
      data: items,
      meta: {
        ...meta,
        pagination: { page: n, limit: 50, total: 120, totalPages: 3 },
      },
    });
    const readMistakes = vi.fn((path: string) =>
      Promise.resolve(
        path.includes('page=1&')
          ? onPage(1, [item(11, 4)])
          : onPage(2, [item(77, 4)]),
      ),
    );
    const readLesson = vi.fn(() => Promise.resolve(activity([11, 77])));
    const items = await loadMistakeSession(
      'tok',
      { start: 77, lessonId: null, levelCode: null },
      { readMistakes, readLesson },
    );
    expect(items.map((entry) => entry.id)).toEqual([77, 11]);
    expect(readMistakes).toHaveBeenCalledTimes(2);
    expect(readMistakes).toHaveBeenLastCalledWith(
      '/api/v1/learning/mistakes?page=2&limit=50&source=lesson&status=open',
      'tok',
    );
  });

  it('keeps one copy of an item that two pages both return (FIX2 P6)', async () => {
    const onPage = (n: number, items: unknown[]) => ({
      success: true,
      data: items,
      meta: {
        ...meta,
        pagination: { page: n, limit: 50, total: 120, totalPages: 3 },
      },
    });
    const readMistakes = vi.fn((path: string) =>
      Promise.resolve(
        path.includes('page=1&')
          ? onPage(1, [item(11, 4), item(12, 4)])
          : onPage(2, [item(12, 4), item(77, 4)]),
      ),
    );
    const items = await loadMistakeSession(
      'tok',
      { start: 77, lessonId: null, levelCode: null },
      {
        readMistakes,
        readLesson: vi.fn(() => Promise.resolve(activity([11, 12, 77]))),
      },
    );
    expect(items.map((entry) => entry.id)).toEqual([77, 11, 12]);
  });

  it('leaves the items of a locked or unreadable lesson without an exercise', async () => {
    const items = await loadMistakeSession(
      'tok',
      { start: null, lessonId: 4, levelCode: null },
      {
        readMistakes: vi
          .fn()
          .mockResolvedValue(page([item(11, 4), item(21, 6)])),
        readLesson: vi.fn((_token: string, lessonId: number) =>
          lessonId === 4
            ? Promise.resolve(activity([11], 'locked'))
            : Promise.reject(
                new BackendRequestError(normalizeApiFailure({ status: 404 })),
              ),
        ),
      },
    );
    expect(items.map((entry) => entry.exercise)).toEqual([null, null]);
  });

  it('lets an auth failure reach the page', async () => {
    await expect(
      loadMistakeSession(
        'tok',
        { start: null, lessonId: null, levelCode: null },
        {
          readMistakes: vi.fn().mockResolvedValue(page([item(11, 4)])),
          readLesson: vi
            .fn()
            .mockRejectedValue(
              new BackendRequestError(normalizeApiFailure({ status: 401 })),
            ),
        },
      ),
    ).rejects.toBeInstanceOf(BackendRequestError);
  });
});

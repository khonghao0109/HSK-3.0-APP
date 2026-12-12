/** G8 (review TL 11/12): the session reads further pages until it meets the start item, like the web. */
import { loadSession } from '../mistakes/mistakes-api';

jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

const meta = { requestId: 'r', timestamp: '2026-12-11T00:00:00.000Z' };
const lesson = { id: 7, title: 'Mua sắm', orderIndex: 4 };
const row = (id: number) => ({
  source: 'lesson', id, type: 'mcq', skill: null, preview: `我${id}`, wrongCount: 1, lastWrongAt: '2026-10-18T08:00:00.000Z',
  fixed: false, levelCode: 'HSK3', lesson, test: null, ai: { attemptId: 900 + id, questionKey: null },
});
const page = (n: number, totalPages: number, ids: number[]) =>
  new Response(JSON.stringify({ success: true, data: ids.map(row), meta: { ...meta, pagination: { page: n, limit: 50, total: 0, totalPages } } }), { status: 200 });
const exercise = (id: number) => ({ id, topicId: null, type: 'mcq', prompt: `Câu ${id}`, content: { options: [{ id: 'a', text: '一' }, { id: 'b', text: '二' }] }, version: 1, orderIndex: id, media: null, latestAttempt: null });
const activity = (ids: number[]) =>
  new Response(JSON.stringify({ success: true, data: { state: 'current', lesson: { id: 7, title: 'Mua sắm', description: null }, level: { code: 'HSK3' }, position: 4, progress: { status: 'learning', completionPercent: 50 }, topics: [], standaloneExercises: ids.map(exercise) }, meta }), { status: 200 });

const pageOf = (path: string) => Number(new URLSearchParams(path.split('?')[1]).get('page'));
const listReads = (request: jest.Mock) => request.mock.calls.map(([path]) => String(path)).filter((path) => path.startsWith('/learning/mistakes?'));

describe('loadSession paging (G8)', () => {
  it('reads pages until the start item, then puts it first', async () => {
    const request = jest.fn(async (path: string) => {
      if (!path.startsWith('/learning/mistakes?')) return activity([10, 11, 130]);
      const n = pageOf(path);
      return page(n, 20, n === 3 ? [130, 131] : [n * 10, n * 10 + 1]);
    });
    const items = await loadSession({ request }, { start: 130, lessonId: null, levelCode: null });
    expect(listReads(request).map(pageOf)).toEqual([1, 2, 3]);
    expect(items.map((item) => item.id)).toEqual([130, 10, 11, 20, 21, 131]);
    expect(items[0]?.exercise?.id).toBe(130);
  });

  it('stops after the last page, and after ten pages at most', async () => {
    const short = jest.fn(async (path: string) => (path.startsWith('/learning/mistakes?') ? page(pageOf(path), 2, [pageOf(path)]) : activity([])));
    await loadSession({ request: short }, { start: 999, lessonId: null, levelCode: null });
    expect(listReads(short)).toHaveLength(2);

    const long = jest.fn(async (path: string) => (path.startsWith('/learning/mistakes?') ? page(pageOf(path), 40, [pageOf(path)]) : activity([])));
    await loadSession({ request: long }, { start: 999, lessonId: null, levelCode: null });
    expect(listReads(long)).toHaveLength(10);
  });

  it('keeps one copy of an item that two pages both return (FIX2 P6)', async () => {
    const request = jest.fn(async (path: string) => {
      if (!path.startsWith('/learning/mistakes?')) return activity([10, 11, 130]);
      return pageOf(path) === 1 ? page(1, 3, [10, 11]) : page(2, 3, [11, 130]);
    });
    const items = await loadSession({ request }, { start: 130, lessonId: null, levelCode: null });
    expect(items.map((item) => item.id)).toEqual([130, 10, 11]);
  });

  it('reads one page without a start item', async () => {
    const request = jest.fn(async (path: string) => (path.startsWith('/learning/mistakes?') ? page(1, 5, [10]) : activity([10])));
    await loadSession({ request }, { start: null, lessonId: null, levelCode: null });
    expect(listReads(request)).toHaveLength(1);
  });
});

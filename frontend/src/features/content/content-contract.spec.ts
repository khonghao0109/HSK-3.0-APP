import { describe, expect, it } from 'vitest';

import {
  backendLessonDetailSchema,
  backendLessonListSchema,
} from './content-contract';

// Shape of `LESSON_ADMIN_SELECT` (backend cms.service.ts), test N4.
function lesson(id: number, levelId: number | null) {
  return {
    id,
    levelId,
    courseUnitId: levelId === null ? 5 : null,
    title: `Bài ${id}`,
    description: null,
    orderIndex: 1,
    slug: `bai-${id}`,
    status: 'draft',
    createdById: null,
    updatedById: null,
    publishedById: null,
    publishedAt: null,
    deletedAt: null,
    coverImageId: null,
    createdAt: '2026-11-30T09:00:00.000Z',
    updatedAt: '2026-11-30T09:00:00.000Z',
  };
}

const meta = { requestId: 'req-1', timestamp: '2026-11-30T09:00:00.000Z' };

describe('admin lesson contract — ADR-009 textbook lesson (levelId null)', () => {
  it('parses a lesson page holding a lesson with a Level and one without', () => {
    const parsed = backendLessonListSchema.parse({
      success: true,
      data: [
        { ...lesson(1, 7), latestRevision: null },
        { ...lesson(2, null), latestRevision: null },
      ],
      meta: {
        ...meta,
        pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
      },
    });
    expect(parsed.data.map((item) => item.levelId)).toEqual([7, null]);
  });

  it('parses the detail of a lesson without a Level', () => {
    const parsed = backendLessonDetailSchema.parse({
      success: true,
      data: { lesson: lesson(2, null), revisions: [], topics: [] },
      meta,
    });
    expect(parsed.data.lesson.levelId).toBeNull();
  });

  it('still rejects a lesson whose levelId is not a positive integer', () => {
    expect(() =>
      backendLessonDetailSchema.parse({
        success: true,
        data: { lesson: lesson(2, 0), revisions: [], topics: [] },
        meta,
      }),
    ).toThrow();
  });
});

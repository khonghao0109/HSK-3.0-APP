import { describe, expect, it } from 'vitest';

import { backendAdminLevelListSchema } from '@/features/levels/level-contract';

import {
  backendLessonDetailSchema,
  backendLessonListSchema,
  backendStoryDetailSchema,
  backendStoryListSchema,
  backendWordDetailSchema,
  backendWordListSchema,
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

// Shape of STORY_LIST_SELECT / STORY_ADMIN_SELECT (story-authoring.service.ts).
function story(id: number) {
  return {
    id,
    levelId: 1,
    lessonId: null,
    title: `Truyện ${id}`,
    slug: `truyen-${id}`,
    orderIndex: 0,
    status: 'draft',
    createdById: 1,
    updatedById: 1,
    publishedById: null,
    publishedAt: null,
    deletedAt: null,
    createdAt: '2026-12-11T09:00:00.000Z',
    updatedAt: '2026-12-11T09:00:00.000Z',
  };
}

describe('admin story and level contract (M5.4, A.8j)', () => {
  it('parses a story page with a latest-revision summary', () => {
    const parsed = backendStoryListSchema.parse({
      success: true,
      data: [
        {
          ...story(1),
          latestRevision: {
            id: 4,
            entityId: 1,
            revision: 2,
            authorId: 1,
            createdAt: '2026-12-11T09:00:00.000Z',
            reviews: [],
          },
        },
        { ...story(2), latestRevision: null },
      ],
      meta: {
        ...meta,
        pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
      },
    });
    expect(parsed.data[0]?.latestRevision?.revision).toBe(2);
    expect(parsed.meta.total).toBe(2);
  });

  it('parses a story detail whose revisions are entityType story', () => {
    const parsed = backendStoryDetailSchema.parse({
      success: true,
      data: {
        story: {
          ...story(3),
          content: [{ type: 'paragraph', hanzi: '你好' }],
        },
        revisions: [
          {
            id: 5,
            entityType: 'story',
            entityId: 3,
            revision: 1,
            snapshot: {},
            contentHash: 'h',
            authorId: 1,
            createdAt: '2026-12-11T09:00:00.000Z',
            reviews: [],
          },
        ],
      },
      meta,
    });
    expect(parsed.data.story.content).toEqual([
      { type: 'paragraph', hanzi: '你好' },
    ]);
  });

  it('parses the level list with counts and rejects a negative count', () => {
    const level = {
      id: 7,
      name: 'Cao cấp',
      code: 'HSK7_9',
      orderIndex: 7,
      minBand: 7,
      maxBand: 9,
      curriculumVersion: 'hsk3',
      status: 'draft',
      publishedAt: null,
      publishedById: null,
      updatedById: null,
      deletedAt: null,
      createdAt: '2026-12-11T09:00:00.000Z',
      updatedAt: '2026-12-11T09:00:00.000Z',
      counts: {
        words: 10,
        wordsWithAudio: 2,
        lessons: 1,
        publishedLessons: 0,
        tests: 0,
        publishedTests: 0,
        stories: 0,
        publishedStories: 0,
      },
    };
    expect(
      backendAdminLevelListSchema.parse({ success: true, data: [level], meta })
        .data[0]?.counts.words,
    ).toBe(10);
    expect(() =>
      backendAdminLevelListSchema.parse({
        success: true,
        data: [{ ...level, counts: { ...level.counts, words: -1 } }],
        meta,
      }),
    ).toThrow();
  });
});

describe('admin word contract (M5.4, A.8f)', () => {
  it('parses a word page item and a detail with source rows', () => {
    const list = backendWordListSchema.parse({
      success: true,
      data: [
        {
          id: 4,
          hanzi: '学生',
          pinyin: 'xue sheng',
          pinyinTone: null,
          status: 'draft',
          updatedAt: '2026-12-11T09:00:00.000Z',
          meaningVi: null,
          meaningEn: 'student',
          levels: ['HSK1'],
          hasAudio: false,
          latestRevision: null,
        },
      ],
      meta: {
        ...meta,
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      },
    });
    expect(list.data[0]?.levels).toEqual(['HSK1']);

    const detail = backendWordDetailSchema.parse({
      success: true,
      data: {
        word: {
          id: 4,
          hanzi: '学生',
          traditional: '學生',
          pinyin: 'xue sheng',
          pinyinTone: 'xue2 sheng5',
          hanViet: null,
          isPure: true,
          audioId: null,
          status: 'published',
          createdById: null,
          updatedById: 2,
          publishedById: 2,
          publishedAt: '2026-12-11T09:00:00.000Z',
          deletedAt: null,
          createdAt: '2026-12-11T09:00:00.000Z',
          updatedAt: '2026-12-11T09:00:00.000Z',
        },
        meanings: [
          {
            id: 70,
            meaningOrder: 1,
            meaningVi: null,
            meaningEn: 'student',
            partOfSpeech: null,
            dataSourceId: 3,
            source: 'cc-cedict',
          },
        ],
        levels: [
          { levelId: 1, dataSourceId: null, code: 'HSK1', source: null },
        ],
        revisions: [
          {
            id: 5,
            entityType: 'word',
            entityId: 4,
            revision: 1,
            snapshot: {},
            contentHash: 'h',
            authorId: 2,
            createdAt: '2026-12-11T09:00:00.000Z',
            reviews: [],
          },
        ],
        currentSnapshot: { hanzi: '学生' },
      },
      meta,
    });
    expect(detail.data.meanings[0]?.source).toBe('cc-cedict');
    expect(detail.data.revisions[0]?.entityType).toBe('word');
  });
});

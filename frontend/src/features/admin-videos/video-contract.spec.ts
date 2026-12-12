import { describe, expect, it } from 'vitest';

import { videoEditorInitial, type VideoDetail } from './video-contract';

const at = '2026-12-11T01:00:00.000Z';
const video = {
  id: 41,
  levelId: 6,
  youtubeVideoId: 'dQw4w9WgXcQ',
  title: 'Live title',
  channel: null,
  description: null,
  orderIndex: 1,
  status: 'published' as const,
  createdById: 1,
  updatedById: 1,
  publishedById: 1,
  publishedAt: at,
  deletedAt: null,
  createdAt: at,
  updatedAt: at,
  lineCount: 0,
  completeLineCount: 0,
  subtitleDurationMs: null,
  wordCount: 0,
  linkedWordCount: 0,
  reviewState: 'pending' as const,
};

describe('videoEditorInitial', () => {
  it('starts from the latest revision and keeps what each reloaded tag shows (V3)', () => {
    const detail: VideoDetail = {
      video,
      lines: [],
      words: [],
      revisions: [
        {
          id: 7,
          revision: 2,
          contentHash: 'h',
          authorId: 1,
          createdAt: at,
          reviews: [],
          snapshot: {
            youtubeVideoId: 'aaaaaaaaaaa',
            title: 'Revision title',
            channel: 'Kênh',
            description: null,
            levelId: 6,
            orderIndex: 2,
            lines: [
              {
                startMs: 0,
                endMs: 1000,
                hanzi: '甪',
                pinyin: null,
                meaningVi: 'x',
              },
            ],
          },
        },
      ],
      wordTags: [
        {
          hanzi: '甪',
          wordId: 12,
          levelId: 6,
          levelCode: 'HSK6',
          pinyin: 'qiúyú',
          meaningVi: 'con tatu',
        },
      ],
    };
    expect(videoEditorInitial(detail)).toEqual({
      metadata: {
        youtubeUrl: 'https://youtu.be/aaaaaaaaaaa',
        title: 'Revision title',
        channel: 'Kênh',
        description: '',
        levelId: '6',
        orderIndex: '2',
      },
      lines: [
        { startMs: 0, endMs: 1000, hanzi: '甪', pinyin: null, meaningVi: 'x' },
      ],
      tags: {
        甪: {
          wordId: 12,
          levelId: 6,
          levelCode: 'HSK6',
          pinyin: 'qiúyú',
          meaningVi: 'con tatu',
        },
      },
    });
  });
});

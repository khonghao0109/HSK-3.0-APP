import { describe, expect, it, vi } from 'vitest';

import {
  applyWordTags,
  callVideoApi,
  checkLines,
  draftErrorMessage,
  formatTime,
  metadataBody,
  parseTime,
  tagsForWords,
  videoErrorMessage,
  youtubeUrlLooksValid,
} from './video-editor-values';

const word = (hanzi: string, extra: object = {}) => ({
  hanzi,
  wordId: null,
  levelId: null,
  levelCode: null,
  pinyin: null,
  meaningVi: null,
  occurrences: 1,
  status: 'pending' as const,
  ...extra,
});

describe('video editor values', () => {
  it('reads hh:mm:ss with optional milliseconds and writes them back', () => {
    expect(parseTime('00:00:04')).toBe(4000);
    expect(parseTime('01:02:05,042')).toBe(3_725_042);
    expect(parseTime('1:02:05.5')).toBe(3_725_500);
    expect(parseTime('00:60:00')).toBeNull();
    expect(parseTime('4')).toBeNull();
    expect(formatTime(4000)).toBe('00:00:04');
    expect(formatTime(3_725_042)).toBe('01:02:05,042');
  });

  it('checks lines like the backend, with 1-based line numbers', () => {
    const line = (
      start: string,
      end: string,
      hanzi = '你好',
      meaningVi = '',
    ) => ({
      start,
      end,
      hanzi,
      pinyin: '',
      meaningVi,
    });
    expect(checkLines([])).toEqual({
      lines: null,
      issues: ['Cần ít nhất 1 dòng phụ đề.'],
      submittable: false,
    });
    const result = checkLines([
      line('00:00:01', '00:00:03', '你好', 'Xin chào'),
      line('00:00:02', '00:00:04'),
      line('00:00:05', '00:00:05'),
      line('00:00:06', 'x', ' '),
    ]);
    expect(result.lines).toBeNull();
    expect(result.issues).toEqual([
      'Dòng 2: bắt đầu trước khi dòng trước kết thúc.',
      'Dòng 3: thời gian kết thúc phải sau thời gian bắt đầu.',
      'Dòng 4: mốc thời gian không hợp lệ.',
      'Dòng 4: cần chữ Hán.',
    ]);
    const ok = checkLines([
      line('00:00:01', '00:00:03', ' 你好 ', 'Xin chào'),
      line('00:00:03', '00:00:04'),
    ]);
    expect(ok).toEqual({
      lines: [
        {
          startMs: 1000,
          endMs: 3000,
          hanzi: '你好',
          pinyin: null,
          meaningVi: 'Xin chào',
        },
        {
          startMs: 3000,
          endMs: 4000,
          hanzi: '你好',
          pinyin: null,
          meaningVi: null,
        },
      ],
      issues: [],
      submittable: true,
    });
    expect(checkLines([line('00:00:01', '00:00:02')]).submittable).toBe(false);
  });

  it('shows local tags over segmented words and sends only tags still segmented', () => {
    const words = [
      word('押金', {
        wordId: 5,
        levelId: 6,
        levelCode: 'HSK6',
        status: 'linked',
      }),
      word('退房', { wordId: 8 }),
      word('甪'),
    ];
    const tags = {
      退房: { levelId: 3, levelCode: 'HSK3' },
      甪: {
        wordId: 12,
        hanzi: '犰狳',
        pinyin: 'qiúyú',
        meaningVi: 'con tatu',
        levelCode: 'HSK6',
      },
      不见: { levelId: 3, levelCode: 'HSK3' },
    };
    expect(applyWordTags(words, tags)).toEqual([
      words[0],
      {
        ...words[1],
        levelId: 3,
        levelCode: 'HSK3',
        status: 'linked',
        tagged: true,
      },
      {
        ...words[2],
        wordId: 12,
        pinyin: 'qiúyú',
        meaningVi: 'con tatu',
        levelCode: 'HSK6',
        status: 'linked',
        tagged: true,
      },
    ]);
    expect(tagsForWords(words, tags)).toEqual([
      { hanzi: '退房', levelId: 3 },
      { hanzi: '甪', wordId: 12 },
    ]);
  });

  it('checks the YouTube URL shapes the backend accepts', () => {
    expect(
      youtubeUrlLooksValid('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    ).toBe(true);
    expect(youtubeUrlLooksValid('https://youtu.be/dQw4w9WgXcQ')).toBe(true);
    expect(youtubeUrlLooksValid('http://youtu.be/dQw4w9WgXcQ')).toBe(false);
    expect(
      youtubeUrlLooksValid('https://www.youtube.com/shorts/dQw4w9WgXcQ'),
    ).toBe(false);
    expect(youtubeUrlLooksValid('')).toBe(false);
  });

  it('blocks a JSON body over 102 400 bytes before sending it (V1)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    try {
      // 34 133 × 3-byte characters + the JSON around them > 102 400 bytes.
      const result = await callVideoApi(
        '/api/admin/videos/41/revisions',
        'POST',
        {
          lines: [{ hanzi: '字'.repeat(34_133) }],
        },
      );
      expect(result).toEqual({
        ok: false,
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
      });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(videoErrorMessage(413, 'PAYLOAD_TOO_LARGE')).toBe(
        'Bản sửa vượt 100 KB. Hãy rút gọn nghĩa hoặc chia video thành nhiều phần.',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('maps backend error codes to Vietnamese messages', () => {
    expect(videoErrorMessage(413, 'SRT_TOO_LARGE')).toBe(
      'Nội dung SRT vượt 90 KB. Hãy chia video thành nhiều phần.',
    );
    expect(videoErrorMessage(422, 'VIDEO_URL_INVALID')).toBe(
      'URL YouTube không hợp lệ hoặc không được hỗ trợ.',
    );
    expect(videoErrorMessage(400, 'VIDEO_WORD_TAGS_INVALID')).toBe(
      'Có từ gắn tay không hợp lệ: từ không còn trong phụ đề, từ hoặc cấp không còn công khai. Hãy tách từ lại và kiểm tra phần gắn.',
    );
    expect(videoErrorMessage(409, 'CONTENT_ARCHIVED')).toBe(
      'Video đã lưu trữ — không thể thay đổi.',
    );
    expect(videoErrorMessage(403)).toBe(
      'Bạn không có quyền thực hiện thao tác này.',
    );
    expect(videoErrorMessage(503)).toBe(
      'Thao tác tạm thời không khả dụng. Hãy thử lại.',
    );
  });

  it.each([
    [503, 'VIDEO_SUBTITLE_DRAFT_DISABLED', 'Tính năng chưa bật'],
    [503, 'AI_DISABLED', 'chưa được cấu hình đúng'],
    [503, 'AI_PROVIDER_BUSY', 'đang bận'],
    [504, 'VIDEO_SUBTITLE_DRAFT_TIMEOUT', 'quá lâu'],
    // A proxy in front of the site gives up without a JSON body.
    [524, undefined, 'quá lâu'],
    [504, undefined, 'quá lâu'],
    [422, 'VIDEO_UNSUPPORTED', 'không đọc được video'],
    [422, 'VIDEO_SUBTITLES_INVALID', 'Không tìm thấy lời tiếng Trung'],
    [422, 'VIDEO_URL_INVALID', 'URL YouTube không hợp lệ'],
    [429, 'TOO_MANY_REQUESTS', '10 lần mỗi giờ'],
    [503, undefined, 'tạm thời không khả dụng'],
  ])(
    'explains a failed subtitle draft: %i %s (M3.8d)',
    (status, code, text) => {
      expect(draftErrorMessage(status, code)).toContain(text);
    },
  );

  it('builds the metadata body or names the first field to fix', () => {
    const input = {
      youtubeUrl: ' https://youtu.be/dQw4w9WgXcQ ',
      title: '  Đặt phòng ',
      channel: ' ',
      description: '',
      levelId: '3',
      orderIndex: '2',
    };
    expect(metadataBody(input)).toEqual({
      body: {
        youtubeUrl: 'https://youtu.be/dQw4w9WgXcQ',
        title: 'Đặt phòng',
        channel: null,
        description: null,
        levelId: 3,
        orderIndex: 2,
      },
    });
    expect(metadataBody({ ...input, youtubeUrl: 'x' })).toMatchObject({
      field: 'youtubeUrl',
    });
    expect(metadataBody({ ...input, title: ' ' })).toMatchObject({
      field: 'title',
    });
    expect(metadataBody({ ...input, levelId: '' })).toMatchObject({
      field: 'levelId',
    });
    expect(metadataBody({ ...input, orderIndex: '1.5' })).toMatchObject({
      field: 'orderIndex',
    });
  });
});

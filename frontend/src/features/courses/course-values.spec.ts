import { describe, expect, it } from 'vitest';

import { courseFailureMessage } from './course-values';

describe('courseFailureMessage — ADR-009 C4 codes (GĐ5-CLOSE)', () => {
  it.each([
    [
      'COURSE_UNIT_LEVEL_NOT_ALLOWED',
      400,
      'Chỉ đơn vị của khoá theo chủ đề mới gắn cấp HSK.',
    ],
    [
      'COURSE_TOPIC_EXISTS',
      400,
      'Đã có một khoá theo chủ đề đang dùng; chỉ được có một khoá như vậy.',
    ],
    [
      'COURSE_TOPIC_REQUIRED',
      409,
      'Không lưu trữ được khoá theo chủ đề: bài chỉ có cấp HSK cần khoá này.',
    ],
    [
      'LESSON_TOPIC_COURSE_ARCHIVED',
      409,
      'Khoá theo chủ đề đã lưu trữ nên bài chỉ có cấp HSK không có đơn vị để vào.',
    ],
    [
      'CONTENT_CONSTRAINT_CONFLICT',
      409,
      'Thay đổi trái quy tắc của khoá: đơn vị đã có bài không đổi được cấp HSK, và chỉ khoá theo chủ đề có đơn vị gắn cấp.',
    ],
  ])('%s has its own sentence', (code, status, sentence) => {
    expect(courseFailureMessage(status, code)).toBe(sentence);
  });
});

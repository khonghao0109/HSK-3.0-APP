/**
 * Giá trị/type dùng chung server ↔ client của màn Cấp độ (M5.4). Module
 * thuần, không kéo Zod (client-bundle-guard).
 */

export type LevelCounts = {
  words: number;
  wordsWithAudio: number;
  lessons: number;
  publishedLessons: number;
  tests: number;
  publishedTests: number;
  stories: number;
  publishedStories: number;
};

/** Một dòng của GET /admin/cms/levels (api.md A.8j). */
export type AdminLevelRow = {
  id: number;
  name: string;
  code: string;
  orderIndex: number;
  minBand: number;
  maxBand: number;
  status: string;
  updatedAt: string;
  counts: LevelCounts;
};

/** Level nháp hiện "Chưa mở" như levels.html; còn lại theo nhãn trạng thái chung. */
export function levelStatusText(
  status: string,
  contentLabel: (status: string) => string,
): string {
  return status === 'draft' ? 'Chưa mở' : contentLabel(status);
}

/** `details.children` của 409 LEVEL_HAS_PUBLISHED_CHILDREN → nhãn tiếng Việt. */
const CHILD_LABEL: Record<string, string> = {
  lessons: 'bài học',
  stories: 'truyện',
  tests: 'đề thi',
  courseUnits: 'đơn vị khoá học',
  videos: 'video',
  questions: 'câu hỏi',
  grammarPoints: 'điểm ngữ pháp',
  examBlueprints: 'cấu trúc đề',
  questionSets: 'bộ câu hỏi',
  words: 'từ vựng',
};

export function levelHasChildrenMessage(
  children: Record<string, number> | undefined,
): string {
  const parts = Object.entries(children ?? {})
    .filter(([key, count]) => count > 0 && key in CHILD_LABEL)
    .map(([key, count]) => `${count} ${CHILD_LABEL[key]}`);
  return parts.length > 0
    ? `Không thể lưu trữ: cấp này còn nội dung đã xuất bản (${parts.join(', ')}). Lưu trữ nội dung đó trước.`
    : 'Không thể lưu trữ: cấp này còn nội dung đã xuất bản. Lưu trữ nội dung đó trước.';
}

/** 409 riêng của Level (sửa/xuất bản/lưu trữ); mã khác dùng câu chung CMS. */
export const LEVEL_CONFLICT_MESSAGE: Record<string, string> = {
  CONTENT_CONCURRENT_UPDATE:
    'Có người vừa cập nhật cấp này. Tải lại trang rồi thử lại.',
  CONTENT_UNIQUE_CONFLICT:
    'Tên hoặc thứ tự đã được dùng cho cấp khác. Chọn giá trị khác.',
  CONTENT_ARCHIVED: 'Cấp đã lưu trữ, không thể thay đổi.',
};

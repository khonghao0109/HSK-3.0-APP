/**
 * Giá trị dùng chung server ↔ client của màn Soạn truyện (M5.4, Q458).
 * Module thuần, không kéo Zod. Luật khớp backend `story-content.ts`:
 * 1–200 block; block `paragraph` (hanzi bắt buộc, ≤ 2000) hoặc block `text`
 * cũ (`value` ≤ 10000) — block cũ được giữ nguyên khi lưu.
 */

export const STORY_MAX_BLOCKS = 200;
export const STORY_FIELD_MAX = 2_000;
export const STORY_TEXT_MAX = 10_000;

export type StoryBlock =
  | { type: 'paragraph'; hanzi: string; pinyin: string; meaningVi: string }
  | { type: 'text'; value: string };

export type StoryFormInitial = {
  title: string;
  levelId: number | null;
  lessonId: number | null;
  orderIndex: number;
  slug: string;
  blocks: StoryBlock[];
};

export type StoryLevelOption = { id: number; code: string };
export type StoryLessonOption = { id: number; levelId: number; title: string };

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Block lưu trong DB/snapshot → block của form; block lạ → null. */
function blockFrom(value: unknown): StoryBlock | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.type === 'text' && typeof record.value === 'string') {
    return { type: 'text', value: record.value };
  }
  if (record.type === 'paragraph' && typeof record.hanzi === 'string') {
    return {
      type: 'paragraph',
      hanzi: record.hanzi,
      pinyin: text(record.pinyin),
      meaningVi: text(record.meaningVi),
    };
  }
  return null;
}

/**
 * Snapshot bản sửa mới nhất (hoặc Story live) → giá trị form. Sai shape →
 * null để trang rơi về bản live, không đoán.
 */
export function storyInitialFrom(value: unknown): StoryFormInitial | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.title !== 'string' ||
    typeof record.slug !== 'string' ||
    typeof record.levelId !== 'number' ||
    typeof record.orderIndex !== 'number' ||
    !Array.isArray(record.content)
  ) {
    return null;
  }
  const blocks = record.content.map(blockFrom);
  if (blocks.some((block) => block === null)) return null;
  return {
    title: record.title,
    slug: record.slug,
    levelId: record.levelId,
    lessonId: typeof record.lessonId === 'number' ? record.lessonId : null,
    orderIndex: record.orderIndex,
    blocks: blocks as StoryBlock[],
  };
}

/** Block form → `content` gửi backend; pinyin/nghĩa rỗng thì bỏ. */
export function storyContentPayload(blocks: StoryBlock[]): unknown[] {
  return blocks.map((block) => {
    if (block.type === 'text') return { type: 'text', value: block.value };
    const pinyin = block.pinyin.trim();
    const meaningVi = block.meaningVi.trim();
    return {
      type: 'paragraph',
      hanzi: block.hanzi.trim(),
      ...(pinyin ? { pinyin } : {}),
      ...(meaningVi ? { meaningVi } : {}),
    };
  });
}

/** Số chữ Hán của truyện (thẻ Trạng thái, story-editor.html). */
export function storyHanziCount(blocks: StoryBlock[]): number {
  return blocks.reduce(
    (total, block) =>
      total +
      (block.type === 'text' ? block.value : block.hanzi).replace(
        /[^\p{Script=Han}]/gu,
        '',
      ).length,
    0,
  );
}

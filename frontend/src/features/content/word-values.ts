/**
 * Giá trị dùng chung server ↔ client của màn Từ vựng (M5.4, Q460). Module
 * thuần, không kéo Zod. Luật khớp `WordRevisionDto` (backend
 * cms/dto/word-authoring.dto.ts): 0–20 nghĩa, mỗi nghĩa cần nghĩa Việt hoặc
 * Anh; chuỗi rỗng ở trường tuỳ chọn = null.
 */

export const WORD_MAX_MEANINGS = 20;
export const WORD_MEANING_MAX = 500;
export const WORD_POS_MAX = 32;
/** `pinyinTone` sau khi trim + chữ thường (CC-CEDICT: `xue2 sheng5`). */
export const PINYIN_TONE_PATTERN = /^[a-zü:]+[1-5]?(?: [a-zü:]+[1-5]?)*$/u;

export type WordMeaningRow = {
  meaningVi: string;
  meaningEn: string;
  partOfSpeech: string;
};

export type WordFormInitial = {
  hanzi: string;
  traditional: string;
  pinyin: string;
  pinyinTone: string;
  hanViet: string;
  levelIds: number[];
  meanings: WordMeaningRow[];
};

export type WordLevelOption = { id: number; code: string };
export type WordSourceMeaning = {
  id: number;
  meaningVi: string | null;
  meaningEn: string | null;
  partOfSpeech: string | null;
  source: string;
};
export type WordSourceLevel = { levelId: number; code: string; source: string };

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/**
 * Snapshot bản sửa mới nhất hoặc `currentSnapshot` (từ chưa có bản sửa, ví
 * dụ từ CC-CEDICT) → giá trị form. Sai shape → null, không đoán.
 */
export function wordInitialFrom(value: unknown): WordFormInitial | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const { levelIds, meanings } = record;
  if (
    typeof record.hanzi !== 'string' ||
    typeof record.pinyin !== 'string' ||
    !Array.isArray(levelIds) ||
    !levelIds.every((id) => typeof id === 'number') ||
    !Array.isArray(meanings) ||
    !meanings.every((m) => typeof m === 'object' && m !== null)
  ) {
    return null;
  }
  return {
    hanzi: record.hanzi,
    traditional: text(record.traditional),
    pinyin: record.pinyin,
    pinyinTone: text(record.pinyinTone),
    hanViet: text(record.hanViet),
    levelIds: levelIds as number[],
    meanings: (meanings as Record<string, unknown>[]).map((m) => ({
      meaningVi: text(m.meaningVi),
      meaningEn: text(m.meaningEn),
      partOfSpeech: text(m.partOfSpeech),
    })),
  };
}

/**
 * Nguồn prefill của trang sửa: snapshot bản sửa mới nhất (backend trả
 * revisions desc), nếu chưa có bản sửa (từ CC-CEDICT) thì `currentSnapshot`.
 */
export function wordFormInitial(detail: {
  revisions: { snapshot: unknown }[];
  currentSnapshot: unknown;
}): WordFormInitial | null {
  const latest = detail.revisions[0];
  return latest
    ? wordInitialFrom(latest.snapshot)
    : wordInitialFrom(detail.currentSnapshot);
}

const orNull = (value: string) => value.trim() || null;

/** Giá trị form → body `WordRevision` gửi backend. */
export function wordPayload(form: WordFormInitial) {
  return {
    hanzi: form.hanzi.trim(),
    traditional: orNull(form.traditional),
    pinyin: form.pinyin.trim(),
    pinyinTone: orNull(form.pinyinTone.toLowerCase()),
    hanViet: orNull(form.hanViet),
    levelIds: form.levelIds,
    meanings: form.meanings.map((m) => ({
      meaningVi: orNull(m.meaningVi),
      meaningEn: orNull(m.meaningEn),
      partOfSpeech: orNull(m.partOfSpeech),
    })),
  };
}

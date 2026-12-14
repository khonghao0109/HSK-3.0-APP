/**
 * Q458: `Story.content` is 1..200 blocks, each a legacy `{ type: 'text', value }`
 * or a paragraph `{ type: 'paragraph', hanzi, pinyin?, meaningVi? }`.
 * Returns the JSON path of the first problem, or null when valid.
 */
export const STORY_MAX_BLOCKS = 200;
export const STORY_FIELD_MAX = 2_000;
// Legacy text blocks came from seed scripts with no limit; keep room for them.
const STORY_TEXT_MAX = 10_000;

const ALLOWED_KEYS = new Map<unknown, readonly string[]>([
  ['text', ['type', 'value']],
  ['paragraph', ['type', 'hanzi', 'pinyin', 'meaningVi']],
]);

export function storyContentIssue(content: unknown): string | null {
  if (
    !Array.isArray(content) ||
    content.length < 1 ||
    content.length > STORY_MAX_BLOCKS
  ) {
    return '$';
  }
  for (const [index, block] of content.entries()) {
    const path = `$[${index}]`;
    if (typeof block !== 'object' || block === null || Array.isArray(block)) {
      return path;
    }
    const record = block as Record<string, unknown>;
    const allowed = ALLOWED_KEYS.get(record.type);
    if (!allowed) return `${path}.type`;
    const unknownKey = Object.keys(record).find(
      (key) => !allowed.includes(key),
    );
    if (unknownKey) return `${path}.${unknownKey}`;
    if (record.type === 'text') {
      if (!isText(record.value, STORY_TEXT_MAX)) return `${path}.value`;
      continue;
    }
    if (!isText(record.hanzi, STORY_FIELD_MAX)) return `${path}.hanzi`;
    for (const key of ['pinyin', 'meaningVi']) {
      const value = record[key];
      if (value === undefined || value === null) continue;
      if (typeof value !== 'string' || value.length > STORY_FIELD_MAX) {
        return `${path}.${key}`;
      }
    }
  }
  return null;
}

function isText(value: unknown, max: number): boolean {
  return (
    typeof value === 'string' && value.trim().length >= 1 && value.length <= max
  );
}

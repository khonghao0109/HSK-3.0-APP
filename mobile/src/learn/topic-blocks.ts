/**
 * Blocks of `Topic.content` the lesson units show, as on the web
 * (frontend learner-lesson/topic-content.ts). Unknown or malformed blocks are skipped,
 * never shown raw.
 */

export type GrammarChipRole = 'subj' | 'verb' | 'key' | 'mw' | 'other';
export type MediaRef = { mediaId: number };

export type GrammarPointBlock = {
  kind: 'grammar_point';
  title: string;
  formula: { role: GrammarChipRole; zh: string; vi: string }[];
  explanation: string;
  examples: { hanzi: string; pinyin: string; vi: string; highlight: string | null }[];
};
export type DialogueLine = { speaker: string; hanzi: string; pinyin: string; vi: string };
export type DialogueBlock = { kind: 'dialogue'; lines: DialogueLine[]; audio?: MediaRef };
/** Q366: the whole-paragraph audio sits on the paragraph's first text block. */
export type TextBlock = { kind: 'text'; value: string; audio?: MediaRef };
export type TopicBlock = TextBlock | DialogueBlock | GrammarPointBlock | { kind: 'vocabulary_list' };

const CHIP_ROLES: readonly string[] = ['subj', 'verb', 'key', 'mw', 'other'];
type Fields = Record<string, unknown>;

function record(value: unknown): Fields | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Fields) : null;
}
function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}
/** Every item read by `read`, or null when the list is empty or one item fails. */
function list<T>(value: unknown, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const items: T[] = [];
  for (const item of value) {
    const parsed = read(item);
    if (parsed === null) return null;
    items.push(parsed);
  }
  return items;
}
function audioOf(block: Fields): MediaRef | null {
  const mediaId = record(block.audio)?.mediaId;
  return typeof mediaId === 'number' && Number.isSafeInteger(mediaId) && mediaId > 0 ? { mediaId } : null;
}
const withAudio = <T extends object>(block: T, audio: MediaRef | null): T => (audio ? { ...block, audio } : block);

function grammarPoint(block: Fields): GrammarPointBlock | null {
  const title = text(block.title);
  const explanation = text(block.explanation);
  const formula = list(block.formula, (item) => {
    const chip = record(item);
    const zh = text(chip?.zh);
    const vi = text(chip?.vi);
    const role = chip?.role;
    return zh && vi && typeof role === 'string' && CHIP_ROLES.includes(role) ? { role: role as GrammarChipRole, zh, vi } : null;
  });
  const examples = list(block.examples, (item) => {
    const example = record(item);
    const hanzi = text(example?.hanzi);
    const pinyin = text(example?.pinyin);
    const vi = text(example?.vi);
    if (!hanzi || !pinyin || !vi) return null;
    const highlight = text(example?.highlight);
    return { hanzi, pinyin, vi, highlight: highlight && hanzi.includes(highlight) ? highlight : null };
  });
  return title && explanation && formula && examples ? { kind: 'grammar_point', title, formula, explanation, examples } : null;
}

function dialogue(block: Fields): DialogueBlock | null {
  const lines = list(block.lines, (item) => {
    const line = record(item);
    const speaker = text(line?.speaker);
    const hanzi = text(line?.hanzi);
    const pinyin = text(line?.pinyin);
    const vi = text(line?.vi);
    return speaker && hanzi && pinyin && vi ? { speaker, hanzi, pinyin, vi } : null;
  });
  return lines ? withAudio<DialogueBlock>({ kind: 'dialogue', lines }, audioOf(block)) : null;
}

export function topicBlocks(content: unknown): TopicBlock[] {
  if (!Array.isArray(content)) return [];
  const blocks: TopicBlock[] = [];
  for (const item of content) {
    const block = record(item);
    if (!block) continue;
    const value = text(block.value);
    if (block.type === 'text' && value) blocks.push(withAudio<TextBlock>({ kind: 'text', value }, audioOf(block)));
    else if (block.type === 'vocabulary_list' && block.value === 'lesson_words') blocks.push({ kind: 'vocabulary_list' });
    else if (block.type === 'grammar_point') {
      const point = grammarPoint(block);
      if (point) blocks.push(point);
    } else if (block.type === 'dialogue') {
      const read = dialogue(block);
      if (read) blocks.push(read);
    }
  }
  return blocks;
}

export type KeyTextBlock = TextBlock | DialogueBlock;

/** What each unit screen shows (web topic-unit-view.tsx). */
export function unitBlocks(type: 'grammar', content: unknown): GrammarPointBlock[];
export function unitBlocks(type: 'key_text', content: unknown): KeyTextBlock[];
export function unitBlocks(type: 'grammar' | 'key_text', content: unknown): TopicBlock[] {
  const blocks = topicBlocks(content);
  return type === 'grammar'
    ? blocks.filter((block) => block.kind === 'grammar_point')
    : blocks.filter((block) => block.kind === 'text' || block.kind === 'dialogue');
}

/** Block index → paragraph number of its audio; numbers only when several paragraphs have audio. */
export function audioParagraphs(blocks: readonly TopicBlock[]): Map<number, number | null> {
  const indexes = blocks.flatMap((block, index) => (block.kind === 'text' && block.audio ? [index] : []));
  return new Map(indexes.map((index, n) => [index, indexes.length > 1 ? n + 1 : null]));
}

/** A speaker shows as the first letter of the name. */
export const speakerInitial = (name: string) => [...name.trim()][0]?.toLocaleUpperCase('vi') ?? '';

/** Speakers alternate two colours by order of first appearance. */
export function speakerTones(speakers: readonly string[]): Map<string, 'a' | 'b'> {
  const tones = new Map<string, 'a' | 'b'>();
  for (const speaker of speakers) if (!tones.has(speaker)) tones.set(speaker, tones.size % 2 === 0 ? 'a' : 'b');
  return tones;
}

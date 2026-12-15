import { createHash } from 'node:crypto';
import { isAbsolute, normalize } from 'node:path';

import { normalizePinyin } from '../../common/utils/normalize-pinyin';
import {
  LESSON_EXERCISE_IMPORT_MAX_ROWS,
  validateLessonExerciseAuthoring,
} from '../../common/validation/lesson-exercise-authoring.validator';
import { validateTopicContentBlocks } from '../../common/validation/topic-content-blocks';

import {
  buildTextbookExercises,
  isClassroomPhrase,
  isSentencePattern,
  stripParenthetical,
  type ExerciseSkips,
  type ExerciseWord,
  type TextbookExercise,
} from './textbook-exercises';

/**
 * M2.13a: converts PO seeddata of the HSK 2.0 textbook (vocabulary file +
 * lesson file) into one `textbook` import file per lesson
 * (`docs/process/content-pipeline.md` §9). Pure and deterministic: no I/O, no
 * clock, output order follows the input. Seeddata is untrusted: every record
 * is checked against a closed schema and every issue names its exact path.
 */

export const TEXTBOOK_COURSE = {
  code: 'HSK2_TEXTBOOK',
  kind: 'textbook',
  curriculumVersion: 'HSK_2_0',
  title: 'Giáo trình HSK chuẩn 2.0',
  orderIndex: 200,
} as const;

export const TEXTBOOK_DATA_SOURCE = {
  code: 'HSK20_TEXTBOOK_PO_V1',
  version: '1.0.0',
} as const;

// Limits of the CMS blocks (`topic-content-blocks.ts`).
const DIALOGUE_MAX_LINES = 40;
const FORMULA_MAX_CHIPS = 12;
const SLUG_TAIL_MAX = 60;

export interface TextbookWord {
  readonly hanzi: string;
  readonly pinyin: string;
  readonly meaningVi: string;
  readonly partOfSpeech: string | null;
  /** `null`: the overlay dropped it (`dropAudio`). */
  readonly audioRef: string | null;
  readonly topicKey: 'vocabulary';
}

export type TextbookBlock =
  | { readonly type: 'vocabulary_list'; readonly value: 'lesson_words' }
  | { readonly type: 'text'; readonly value: string }
  | {
      readonly type: 'dialogue';
      readonly lines: ReadonlyArray<{
        speaker: string;
        hanzi: string;
        pinyin: string;
        vi: string;
      }>;
    }
  | {
      readonly type: 'grammar_point';
      readonly title: string;
      readonly formula: ReadonlyArray<{ role: string; zh: string; vi: string }>;
      readonly explanation: string;
      readonly examples: ReadonlyArray<{
        hanzi: string;
        pinyin: string;
        vi: string;
      }>;
    };

export interface TextbookTopic {
  readonly key: 'vocabulary' | 'key_text' | 'grammar';
  readonly type: 'vocabulary' | 'key_text' | 'grammar';
  readonly title: string;
  readonly orderIndex: number;
  readonly isPremium: false;
  readonly isLocked: false;
  readonly content: readonly TextbookBlock[];
}

export interface TextbookLessonFile {
  readonly format: 'textbook';
  readonly formatVersion: 1;
  readonly course: typeof TEXTBOOK_COURSE;
  readonly unit: {
    readonly gradeNumber: number;
    readonly volume: null;
    readonly orderIndex: number;
    readonly title: string;
  };
  readonly dataSource: typeof TEXTBOOK_DATA_SOURCE;
  readonly lesson: {
    readonly sourceKey: string;
    readonly slug: string;
    readonly title: string;
    readonly description: string;
    readonly orderIndex: number;
  };
  readonly words: readonly TextbookWord[];
  /** PO 23/11/2026: punctuated vocabulary rows; never Words (M2.13b). */
  readonly classroomPhrases: readonly ExerciseWord[];
  readonly topics: readonly TextbookTopic[];
  /** Draft exercises from the real words, via exercise import (M2.13b). */
  readonly exercises: readonly TextbookExercise[];
  readonly exerciseSkips: ExerciseSkips;
  /** Breve vowels repaired to third-tone carons (M2.13b FIX). */
  readonly pinyinFixes: number;
  /** `X (Y)` hanzi reduced to `X` (M2.13b FIX-2). */
  readonly parentheticalStripped: number;
  /** `太......了` patterns moved to the classroom block (M2.13b FIX-2). */
  readonly patternsMoved: number;
  /** Grammar examples dropped for lack of a meaning (M2.13b FIX). */
  readonly grammarExamplesSkipped: number;
  /** Grammar points dropped: no meaningful example and no explanation. */
  readonly grammarPointsSkipped: number;
  /**
   * Key texts in seeddata order for the audio phase (M2.13d); files are never
   * read here. `hanzi` equals the lines of the text's `dialogue` block, which
   * is how the audio importer finds the block. Per-line refs are only counted.
   */
  readonly keyTexts: readonly TextbookKeyText[];
  /** Key-text lines without a speaker, emitted as paragraphs (M2.13f). */
  readonly speakerlessLines: number;
  /** Grade 5 grammar fields `category`/`case` read and dropped (M2.13f). */
  readonly grammarFieldsIgnored: number;
  /** Grammar points without an explanation, kept whole as text (M2.13f). */
  readonly grammarAsText: number;
  /** Grammar points with neither an explanation nor a meaning (M2.13f). */
  /** Grammar points with more than 12 formula chips, kept as text (M2.13f). */
  readonly grammarFormulaAsText: number;
  /** Grammar points without an example, kept as text (M2.13f, PO 26/11). */
  readonly grammarNoExample: number;
  /** Grammar points whose example exceeds the CMS limits, kept as text (M2.13f). */
  readonly grammarExampleAsText: number;
  readonly grammarEmptyDropped: number;
  /** Empty line fields filled from the overlay of this grade (M2.13f). */
  readonly overlayFilled: number;
  /** Vocabulary hanzi replaced by the overlay's `vocabFixes` (PO 30/11). */
  readonly overlayVocabFixed: number;
}

export interface TextbookKeyText {
  readonly dialogue: boolean;
  /** M2.13g: a `paragraph` text, one `text` block per line (Q366). */
  readonly paragraph: boolean;
  readonly audioRef: string;
  /**
   * Q367: set only when the overlay's `keyTextAudioFixes` replaced
   * `audioRef`; the audio importer refuses a file with another hash.
   */
  readonly audioSha256?: string;
  readonly hanzi: readonly string[];
  readonly lineAudioRefs: number;
}

export interface TextbookSeeddataIssue {
  readonly code:
    | 'field_unknown'
    | 'field_missing'
    | 'field_type'
    | 'field_empty'
    | 'lesson_duplicate'
    | 'lesson_missing_in_vocab'
    | 'lesson_missing_in_lessons'
    | 'lesson_empty'
    | 'block_too_long'
    | 'grammar_meaning_empty'
    | 'block_invalid'
    | 'exercise_invalid'
    | 'exercise_count'
    | 'overlay_invalid'
    | 'overlay_hash_mismatch'
    | 'overlay_overwrite'
    | 'overlay_target_missing';
  readonly path: string;
  /** Shape of the rejected value (type, never the value itself). */
  readonly detail?: string;
}

function shapeOf(value: unknown): string {
  if (typeof value !== 'string') return value === null ? 'null' : typeof value;
  if (/^\d+$/.test(value)) return 'string(digits)';
  if (/\d+\s*$/.test(value)) return 'string(text+digits)';
  return 'string(text)';
}

export class TextbookSeeddataError extends Error {
  constructor(readonly issues: readonly TextbookSeeddataIssue[]) {
    super(
      `seeddata không hợp lệ (${String(issues.length)} lỗi):\n${issues
        .map(
          (issue) =>
            `- ${issue.code} ${issue.path}${issue.detail === undefined ? '' : ` [${issue.detail}]`}`,
        )
        .join('\n')}`,
    );
    this.name = 'TextbookSeeddataError';
  }
}

export interface ConvertTextbookInput {
  readonly vocab: unknown;
  /** `null`: vocabulary only, no key text or grammar yet (grade 6, Q497). */
  readonly lessons: unknown;
  readonly grade: number;
  readonly from: number;
  /** Omitted: up to the last lesson of the vocabulary file (whole grade). */
  readonly to?: number;
  /**
   * M2.13f: line meanings/pinyin supplied outside seeddata
   * (`content-pipeline.md` §9). Fills empty fields only.
   */
  readonly overlay?: unknown;
}

// `lessonNumber`: an int, or a label ending with it ("Bài 1") as in the vocab
// file. `ignored`: a known field this phase does not use (may be absent).
// `optionalText`: a string that may be absent or empty (M2.13f).
type FieldKind =
  | 'text'
  | 'optionalText'
  | 'int'
  | 'lessonNumber'
  | 'id'
  | 'array'
  | 'ignored';

const LESSON_LABEL = /^\D{0,12}?(\d+)$/u;

export function lessonNumberOf(value: unknown): number | null {
  if (Number.isSafeInteger(value) && (value as number) >= 1) {
    return value as number;
  }
  if (typeof value !== 'string') return null;
  const match = LESSON_LABEL.exec(value.trim());
  const number = match === null ? NaN : Number(match[1]);
  return Number.isSafeInteger(number) && number >= 1 ? number : null;
}

const BREVE_TO_CARON: Readonly<Record<string, string>> = {
  ă: 'ǎ',
  ĕ: 'ě',
  ĭ: 'ǐ',
  ŏ: 'ǒ',
  ŭ: 'ǔ',
  Ă: 'Ǎ',
  Ĕ: 'Ě',
  Ĭ: 'Ǐ',
  Ŏ: 'Ǒ',
  Ŭ: 'Ǔ',
};

/**
 * M2.13b FIX: seeddata writes the third tone with a breve (ă U+0103) instead
 * of a caron (ǎ U+01CE). Only these ten letters change.
 */
export function fixBrevePinyin(value: string): {
  value: string;
  count: number;
} {
  let count = 0;
  const fixed = value.replace(/[ăĕĭŏŭĂĔĬŎŬ]/gu, (letter) => {
    count += 1;
    return BREVE_TO_CARON[letter];
  });
  return { value: fixed, count };
}

interface VocabWord {
  han: string;
  pinyin: string;
  vi: string;
  pos: string;
  audio_file: string;
}

interface VocabLesson {
  bai: number;
  pinyinFixes: number;
  parentheticalStripped: number;
  ten: string;
  ten_vi: string;
  tu_vung: VocabWord[];
}

interface LessonLine {
  speaker: string;
  text_han: string;
  pinyin: string;
  meaning: string;
  audio: string;
}

interface LessonText {
  type: 'dialog' | 'paragraph';
  audio_file: string;
  content: LessonLine[];
}

interface LessonGrammar {
  pattern: string;
  structure: string;
  type: string;
  explanation: string;
  example: string;
  pinyin: string;
  meaning: string;
}

interface LessonRecord {
  bai: number;
  pinyinFixes: number;
  grammarFieldsIgnored: number;
  ten: string;
  ten_vi: string;
  bai_khoa: LessonText[];
  ngu_phap: LessonGrammar[];
}

class Checker {
  readonly issues: TextbookSeeddataIssue[] = [];

  /** Checks a closed object schema; returns null when the value is unusable. */
  record(
    value: unknown,
    path: string,
    fields: Readonly<Record<string, FieldKind>>,
    optionalEmpty: readonly string[] = [],
  ): Record<string, unknown> | null {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      this.issues.push({ code: 'field_type', path });
      return null;
    }
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      if (!(key in fields)) {
        this.issues.push({ code: 'field_unknown', path: `${path}.${key}` });
      }
    }
    let ok = true;
    for (const [key, kind] of Object.entries(fields)) {
      const at = `${path}.${key}`;
      const field = record[key];
      if (kind === 'ignored') continue;
      if (kind === 'optionalText') {
        if (field !== undefined && typeof field !== 'string') {
          this.issues.push({ code: 'field_type', path: at });
          ok = false;
        }
        continue;
      }
      if (field === undefined) {
        this.issues.push({ code: 'field_missing', path: at });
        ok = false;
      } else if (kind === 'text') {
        if (typeof field !== 'string') {
          this.issues.push({ code: 'field_type', path: at });
          ok = false;
        } else if (field.trim() === '' && !optionalEmpty.includes(key)) {
          this.issues.push({ code: 'field_empty', path: at });
          ok = false;
        }
      } else if (kind === 'int') {
        if (!Number.isSafeInteger(field) || (field as number) < 1) {
          this.issues.push({
            code: 'field_type',
            path: at,
            detail: shapeOf(field),
          });
          ok = false;
        }
      } else if (kind === 'lessonNumber') {
        if (lessonNumberOf(field) === null) {
          this.issues.push({
            code: 'field_type',
            path: at,
            detail: shapeOf(field),
          });
          ok = false;
        }
      } else if (kind === 'id') {
        if (
          !(typeof field === 'string' && field.trim() !== '') &&
          !Number.isSafeInteger(field)
        ) {
          this.issues.push({ code: 'field_type', path: at });
          ok = false;
        }
      } else if (!Array.isArray(field)) {
        this.issues.push({ code: 'field_type', path: at });
        ok = false;
      }
    }
    return ok ? record : null;
  }

  array(value: unknown, path: string): unknown[] {
    if (Array.isArray(value)) return value;
    this.issues.push({ code: 'field_type', path });
    return [];
  }
}

const VOCAB_LESSON_FIELDS = {
  bai: 'lessonNumber',
  ten: 'text',
  ten_vi: 'text',
  tu_vung: 'array',
} as const;
const VOCAB_WORD_FIELDS = {
  id: 'id',
  han: 'text',
  pinyin: 'text',
  vi: 'text',
  pos: 'text',
  audio_file: 'text',
  audio: 'ignored',
} as const;
const LESSON_FIELDS = {
  bai: 'int',
  ten: 'text',
  ten_vi: 'text',
  bai_khoa: 'array',
  ngu_phap: 'array',
} as const;
const TEXT_FIELDS = {
  type: 'text',
  audio_file: 'text',
  content: 'array',
  text_id: 'ignored',
  title_han: 'ignored',
  title_vi: 'ignored',
  text_han: 'ignored',
  text_vi: 'ignored',
  fileURL: 'ignored',
} as const;
// M2.13f: a line without a speaker is a paragraph; line audio is optional;
// `type` (`stage_direction`) marks narration and is not used.
const LINE_FIELDS = {
  speaker: 'optionalText',
  text_han: 'text',
  pinyin: 'text',
  meaning: 'text',
  audio: 'optionalText',
  speaker_vi: 'ignored',
  type: 'ignored',
} as const;
const GRAMMAR_FIELDS = {
  pattern: 'text',
  structure: 'text',
  type: 'text',
  explanation: 'text',
  example: 'text',
  pinyin: 'text',
  meaning: 'text',
  gramID: 'ignored',
  patternID: 'ignored',
  // Grade 5 only (M2.13f): not used, counted.
  category: 'ignored',
  case: 'ignored',
} as const;
const GRAMMAR_COUNTED_IGNORED = ['category', 'case'];
// Empty in part of the seeddata: not used, or handled per lesson in range.
// `explanation` may be empty too: a point with neither is dropped (M2.13b FIX).
// M2.13f: grade 5 has points without an example (example/pinyin empty).
const GRAMMAR_OPTIONAL_EMPTY = [
  'type',
  'structure',
  'meaning',
  'explanation',
  'example',
  'pinyin',
];

/** ASCII of a Vietnamese title: no diacritics, đ → d, kebab-case. */
export function slugTail(title: string): string {
  const ascii = title
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const cut = ascii.slice(0, SLUG_TAIL_MAX).replace(/-+$/g, '');
  return cut === '' ? 'bai' : cut;
}

function isSupplementary(entry: unknown): boolean {
  if (typeof entry !== 'object' || entry === null) return false;
  const tenVi = (entry as Record<string, unknown>).ten_vi;
  return typeof tenVi === 'string' && slugTail(tenVi).includes('bo-sung');
}

function readVocab(raw: unknown, check: Checker): Map<number, VocabLesson> {
  const entries = check.array(raw, 'vocab');
  // The last entry "Từ vựng bổ sung" is a word pool, not a lesson.
  const lessons =
    entries.length > 0 && isSupplementary(entries[entries.length - 1])
      ? entries.slice(0, -1)
      : entries;
  const byNumber = new Map<number, VocabLesson>();
  lessons.forEach((entry, index) => {
    const path = `vocab[${String(index)}]`;
    const record = check.record(entry, path, VOCAB_LESSON_FIELDS);
    const words = check
      .array(
        typeof entry === 'object' && entry !== null
          ? (entry as Record<string, unknown>).tu_vung
          : undefined,
        `${path}.tu_vung`,
      )
      .map((word, wordIndex) =>
        check.record(
          word,
          `${path}.tu_vung[${String(wordIndex)}]`,
          VOCAB_WORD_FIELDS,
          ['pos'],
        ),
      );
    if (record === null || words.some((word) => word === null)) return;
    const bai = lessonNumberOf(record.bai) as number;
    if (byNumber.has(bai)) {
      check.issues.push({ code: 'lesson_duplicate', path: `${path}.bai` });
      return;
    }
    let pinyinFixes = 0;
    let parentheticalStripped = 0;
    // PO 01/12/2026 (2b-4): no surrounding spaces, no book-title marks 《》.
    const pinyin = (value: unknown): string => {
      const fixed = fixBrevePinyin((value as string).trim());
      pinyinFixes += fixed.count;
      return fixed.value;
    };
    const han = (value: unknown): string => {
      const stripped = stripParenthetical(
        (value as string).trim().replace(/[《》]/gu, ''),
      );
      if (stripped.stripped) parentheticalStripped += 1;
      return stripped.value;
    };
    const tuVung = (words as Array<Record<string, unknown>>).map((word) => ({
      han: han(word.han),
      pinyin: stripParenthetical(pinyin(word.pinyin)).value,
      vi: word.vi as string,
      pos: word.pos as string,
      audio_file: word.audio_file as string,
    }));
    byNumber.set(bai, {
      bai,
      pinyinFixes,
      parentheticalStripped,
      ten: record.ten as string,
      ten_vi: record.ten_vi as string,
      tu_vung: tuVung.map((word) => ({
        han: word.han,
        pinyin: word.pinyin,
        vi: word.vi,
        pos: word.pos,
        audio_file: word.audio_file,
      })),
    });
  });
  return byNumber;
}

function readLessons(raw: unknown, check: Checker): Map<number, LessonRecord> {
  const byNumber = new Map<number, LessonRecord>();
  check.array(raw, 'lessons').forEach((entry, index) => {
    const path = `lessons[${String(index)}]`;
    const record = check.record(entry, path, LESSON_FIELDS);
    const source =
      typeof entry === 'object' && entry !== null
        ? (entry as Record<string, unknown>)
        : {};
    let ok = record !== null;
    check.array(source.bai_khoa, `${path}.bai_khoa`).forEach((text, t) => {
      const at = `${path}.bai_khoa[${String(t)}]`;
      const textRecord = check.record(text, at, TEXT_FIELDS);
      if (
        textRecord !== null &&
        textRecord.type !== 'dialog' &&
        textRecord.type !== 'paragraph'
      ) {
        check.issues.push({ code: 'field_type', path: `${at}.type` });
        ok = false;
      }
      const lines =
        typeof text === 'object' && text !== null
          ? (text as Record<string, unknown>).content
          : undefined;
      check.array(lines, `${at}.content`).forEach((line, l) => {
        const lineRecord = check.record(
          line,
          `${at}.content[${String(l)}]`,
          LINE_FIELDS,
        );
        if (lineRecord === null) ok = false;
      });
      if (textRecord === null) ok = false;
    });
    check.array(source.ngu_phap, `${path}.ngu_phap`).forEach((grammar, g) => {
      if (
        check.record(
          grammar,
          `${path}.ngu_phap[${String(g)}]`,
          GRAMMAR_FIELDS,
          GRAMMAR_OPTIONAL_EMPTY,
        ) === null
      ) {
        ok = false;
      }
    });
    if (!ok || record === null) return;
    const bai = record.bai as number;
    if (byNumber.has(bai)) {
      check.issues.push({ code: 'lesson_duplicate', path: `${path}.bai` });
      return;
    }
    const texts = source.bai_khoa as Array<Record<string, unknown>>;
    const grammar = source.ngu_phap as Array<Record<string, string>>;
    const grammarFieldsIgnored = grammar.reduce(
      (sum, item) =>
        sum + GRAMMAR_COUNTED_IGNORED.filter((key) => key in item).length,
      0,
    );
    let pinyinFixes = 0;
    const pinyin = (value: string): string => {
      const fixed = fixBrevePinyin(value);
      pinyinFixes += fixed.count;
      return fixed.value;
    };
    const record2 = {
      bai,
      ten: record.ten as string,
      ten_vi: record.ten_vi as string,
      bai_khoa: texts.map((text) => ({
        type: text.type as LessonText['type'],
        audio_file: text.audio_file as string,
        content: (text.content as Array<Record<string, string>>).map(
          (line) => ({
            speaker: (line.speaker ?? '').trim(),
            text_han: line.text_han,
            pinyin: pinyin(line.pinyin),
            meaning: line.meaning,
            audio: line.audio ?? '',
          }),
        ),
      })),
      ngu_phap: grammar.map((item) => ({
        pattern: item.pattern,
        structure: item.structure,
        type: item.type,
        explanation: item.explanation,
        example: item.example,
        pinyin: pinyin(item.pinyin),
        meaning: item.meaning,
      })),
    };
    byNumber.set(bai, { ...record2, pinyinFixes, grammarFieldsIgnored });
  });
  return byNumber;
}

function paragraph(line: LessonLine): TextbookBlock {
  return {
    type: 'text',
    value: `${line.text_han}\n${line.pinyin}\n${line.meaning}`,
  };
}

/**
 * A paragraph text becomes one text block per line. In a dialogue, runs of
 * lines with a speaker become dialogue blocks (at most 40 lines each) and a
 * line without one (narration, M2.13f) a text block, in seeddata order.
 */
function keyTextBlocks(texts: readonly LessonText[]): TextbookBlock[] {
  const blocks: TextbookBlock[] = [];
  for (const text of texts) {
    if (text.type === 'paragraph') {
      for (const line of text.content) blocks.push(paragraph(line));
      continue;
    }
    let run: LessonLine[] = [];
    const flush = () => {
      if (run.length === 0) return;
      blocks.push({
        type: 'dialogue',
        lines: run.map((line) => ({
          speaker: line.speaker,
          hanzi: line.text_han,
          pinyin: line.pinyin,
          vi: line.meaning,
        })),
      });
      run = [];
    };
    for (const line of text.content) {
      if (line.speaker === '') {
        flush();
        blocks.push(paragraph(line));
        continue;
      }
      run.push(line);
      if (run.length === DIALOGUE_MAX_LINES) flush();
    }
    flush();
  }
  return blocks;
}

/**
 * `structure` ("Chủ ngữ + 是 + N") becomes formula chips split on "+". The
 * seeddata has no Vietnamese label per chip, so a chip repeats its own text;
 * chips with Han characters are the key words.
 */
function grammarBlock(grammar: LessonGrammar): TextbookBlock {
  // M2.13b FIX: an example without a meaning is dropped, never invented. With
  // no example left a grammar_point is invalid (examples 1–5), so the point
  // keeps its title and explanation as a text block.
  if (grammar.meaning.trim() === '') {
    return {
      type: 'text',
      value: `${grammar.pattern}\n${grammar.explanation}`,
    };
  }
  const chips = formulaChips(grammar);
  // M2.13f (TL 26/11): without an explanation, or with more formula chips than
  // the CMS allows, a grammar_point is invalid, so the point is kept as text
  // with every field it has, one per line.
  if (
    grammar.explanation.trim() === '' ||
    chips.length > FORMULA_MAX_CHIPS ||
    exampleTooLong(grammar) ||
    grammar.example.trim() === ''
  ) {
    return {
      type: 'text',
      value: [
        grammar.pattern,
        grammar.structure === grammar.pattern ? '' : grammar.structure,
        grammar.explanation,
        grammar.example,
        grammar.pinyin,
        grammar.meaning,
      ]
        .filter((part) => part.trim() !== '')
        .join('\n'),
    };
  }
  return {
    type: 'grammar_point',
    title: grammar.pattern,
    formula: chips.map((chip) => ({
      role: /\p{Script=Han}/u.test(chip) ? 'key' : 'other',
      zh: chip,
      vi: chip,
    })),
    explanation: grammar.explanation,
    examples: [
      { hanzi: grammar.example, pinyin: grammar.pinyin, vi: grammar.meaning },
    ],
  };
}

// CMS example limits (`topic-content-blocks.ts`): hanzi 120, pinyin/vi 240.
function exampleTooLong(grammar: LessonGrammar): boolean {
  return (
    grammar.example.length > 120 ||
    grammar.pinyin.length > 240 ||
    grammar.meaning.length > 240
  );
}

function formulaChips(grammar: LessonGrammar): string[] {
  const source =
    grammar.structure.trim() === '' ? grammar.pattern : grammar.structure;
  // A chip longer than the CMS limit (zh ≤ 20) is split on spaces.
  return source
    .split('+')
    .flatMap((part) => (part.trim().length > 20 ? part.split(/\s+/u) : [part]))
    .map((part) => part.trim())
    .filter((part) => part !== '');
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function buildFile(
  grade: number,
  vocab: VocabLesson,
  lesson: LessonRecord,
  gradePool: readonly ExerciseWord[],
  overlayFilled: number,
  overlayVocabFixed = 0,
  audioSha256: ReadonlyMap<number, string> = new Map(),
): TextbookLessonFile {
  const number = pad(lesson.bai);
  const sourceKey = `hsk2-textbook:g${String(grade)}:l${number}`;
  // M2.13b FIX: a word repeated in a lesson is kept once (first wins).
  const seenWords = new Set<string>();
  const nonPhrases = vocab.tu_vung.filter((word) => !isPhraseRow(word.han));
  const realWords = nonPhrases.filter((word) => {
    const key = `${word.han}\u0000${normalizePinyin(word.pinyin)}`;
    if (seenWords.has(key)) return false;
    seenWords.add(key);
    return true;
  });
  const repeatedWords = nonPhrases.length - realWords.length;
  const classroomPhrases = vocab.tu_vung
    .filter((word) => isPhraseRow(word.han))
    .map(toExerciseWord);
  const patternsMoved = classroomPhrases.filter((phrase) =>
    isSentencePattern(phrase.hanzi),
  ).length;
  const vocabularyContent: TextbookBlock[] = [
    { type: 'vocabulary_list', value: 'lesson_words' },
  ];
  if (classroomPhrases.length > 0) {
    vocabularyContent.push({
      type: 'text',
      value: [
        patternsMoved > 0
          ? 'Câu và cấu trúc dùng trong lớp'
          : 'Câu dùng trong lớp',
        ...classroomPhrases.map(
          (phrase) =>
            `${phrase.hanzi} — ${phrase.pinyin} — ${phrase.meaningVi}`,
        ),
      ].join('\n'),
    });
  }
  const { exercises, skipped } = buildTextbookExercises(
    sourceKey,
    realWords.map(toExerciseWord),
    gradePool,
  );
  const topics: TextbookTopic[] = [
    {
      key: 'vocabulary',
      type: 'vocabulary',
      title: `Từ vựng bài ${String(lesson.bai)}`,
      orderIndex: 1,
      isPremium: false,
      isLocked: false,
      content: vocabularyContent,
    },
  ];
  const keyText = keyTextBlocks(lesson.bai_khoa);
  if (keyText.length > 0) {
    topics.push({
      key: 'key_text',
      type: 'key_text',
      title: `Bài khoá bài ${String(lesson.bai)}`,
      orderIndex: 2,
      isPremium: false,
      isLocked: false,
      content: keyText,
    });
  }
  const grammarPoints = lesson.ngu_phap.filter(
    (item) => item.meaning.trim() !== '' || item.explanation.trim() !== '',
  );
  if (grammarPoints.length > 0) {
    topics.push({
      key: 'grammar',
      type: 'grammar',
      title: `Ngữ pháp bài ${String(lesson.bai)}`,
      orderIndex: 3,
      isPremium: false,
      isLocked: false,
      content: grammarPoints.map(grammarBlock),
    });
  }
  return {
    format: 'textbook',
    formatVersion: 1,
    course: TEXTBOOK_COURSE,
    unit: {
      gradeNumber: grade,
      volume: null,
      orderIndex: grade,
      title: `HSK 2.0 — Cấp ${String(grade)}`,
    },
    dataSource: TEXTBOOK_DATA_SOURCE,
    lesson: {
      sourceKey,
      slug: `hsk2-textbook-g${String(grade)}-l${number}-${slugTail(lesson.ten_vi)}`,
      title: lesson.ten_vi,
      description: lesson.ten,
      orderIndex: lesson.bai,
    },
    words: realWords.map((word) => ({
      hanzi: word.han,
      pinyin: word.pinyin,
      meaningVi: word.vi,
      partOfSpeech: word.pos.trim() === '' ? null : word.pos,
      audioRef: word.audio_file === NO_AUDIO ? null : word.audio_file,
      topicKey: 'vocabulary',
    })),
    classroomPhrases,
    topics,
    exercises,
    exerciseSkips: {
      ...skipped,
      duplicateWords: skipped.duplicateWords + repeatedWords,
    },
    pinyinFixes: vocab.pinyinFixes + lesson.pinyinFixes,
    parentheticalStripped: vocab.parentheticalStripped,
    patternsMoved,
    grammarExamplesSkipped: lesson.ngu_phap.filter(
      (item) => item.meaning.trim() === '',
    ).length,
    grammarPointsSkipped: lesson.ngu_phap.length - grammarPoints.length,
    keyTexts: lesson.bai_khoa.map((text, textIndex) => {
      // The audio importer matches a dialogue block by its lines' hanzi.
      const spoken =
        text.type === 'paragraph'
          ? []
          : text.content.filter((line) => line.speaker !== '');
      const fixedSha = audioSha256.get(textIndex);
      return {
        dialogue: spoken.length > 0,
        paragraph: text.type === 'paragraph',
        audioRef: text.audio_file,
        ...(fixedSha === undefined ? {} : { audioSha256: fixedSha }),
        hanzi: (spoken.length > 0 ? spoken : text.content).map(
          (line) => line.text_han,
        ),
        lineAudioRefs: text.content.filter((line) => line.audio !== '').length,
      };
    }),
    speakerlessLines: lesson.bai_khoa
      .filter((text) => text.type !== 'paragraph')
      .reduce(
        (sum, text) =>
          sum + text.content.filter((line) => line.speaker === '').length,
        0,
      ),
    grammarFieldsIgnored: lesson.grammarFieldsIgnored,
    grammarAsText: grammarPoints.filter(
      (item) => item.meaning.trim() !== '' && item.explanation.trim() === '',
    ).length,
    grammarFormulaAsText: grammarPoints.filter(
      (item) =>
        item.meaning.trim() !== '' &&
        item.explanation.trim() !== '' &&
        formulaChips(item).length > FORMULA_MAX_CHIPS,
    ).length,
    grammarExampleAsText: grammarPoints.filter(
      (item) =>
        item.meaning.trim() !== '' &&
        item.explanation.trim() !== '' &&
        formulaChips(item).length <= FORMULA_MAX_CHIPS &&
        exampleTooLong(item),
    ).length,
    grammarNoExample: grammarPoints.filter(
      (item) =>
        item.meaning.trim() !== '' &&
        item.explanation.trim() !== '' &&
        formulaChips(item).length <= FORMULA_MAX_CHIPS &&
        !exampleTooLong(item) &&
        item.example.trim() === '',
    ).length,
    grammarEmptyDropped: lesson.ngu_phap.length - grammarPoints.length,
    overlayFilled,
    overlayVocabFixed,
  };
}

/** Classroom phrase or sentence pattern: shown in the block, never a Word. */
function isPhraseRow(hanzi: string): boolean {
  return isClassroomPhrase(hanzi) || isSentencePattern(hanzi);
}

function toExerciseWord(word: VocabWord): ExerciseWord {
  return { hanzi: word.han, pinyin: word.pinyin, meaningVi: word.vi };
}

const OVERLAY_ENTRY_FIELDS = [
  'bai',
  'text',
  'line',
  'hanziSha256',
  'meaning',
  'pinyin',
];
const OVERLAY_FILL_FIELDS = ['meaning', 'pinyin'] as const;
const OVERLAY_VOCAB_FIX_FIELDS = [
  'bai',
  'word',
  'from',
  'to',
  'pinyinFrom',
  'pinyinTo',
  'meaningFrom',
  'meaningTo',
  'dropAudio',
  'note',
];
/** Marks a word whose audio file reads another word; never a seeddata value. */
const NO_AUDIO = '-';

/**
 * PO 30/11/2026: an overlay may correct one vocabulary hanzi (`vocabFixes`:
 * lesson, word index, the exact source hanzi, the replacement and a mandatory
 * note with the reason), and since PO 01/12 optionally its pinyin
 * (`pinyinFrom`/`pinyinTo`). Q497: also its meaning (`meaningFrom`/`meaningTo`),
 * and `dropAudio: true` when the hanzi was misread, as the audio file reads the
 * misread hanzi. A changed source is refused, never guessed.
 */
function applyVocabFixes(
  rawVocab: unknown,
  overlay: unknown,
  check: Checker,
): { vocab: unknown; fixed: Map<number, number> } {
  const fixed = new Map<number, number>();
  const fixes =
    typeof overlay === 'object' && overlay !== null && !Array.isArray(overlay)
      ? (overlay as Record<string, unknown>).vocabFixes
      : undefined;
  if (fixes === undefined) return { vocab: rawVocab, fixed };
  const vocab = structuredClone(rawVocab);
  if (!Array.isArray(fixes)) {
    check.issues.push({ code: 'overlay_invalid', path: 'overlay.vocabFixes' });
    return { vocab, fixed };
  }
  const list = Array.isArray(vocab) ? (vocab as unknown[]) : [];
  fixes.forEach((value, index) => {
    const at = `overlay.vocabFixes[${String(index)}]`;
    const entry =
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    if (
      entry === null ||
      Object.keys(entry).some(
        (key) => !OVERLAY_VOCAB_FIX_FIELDS.includes(key),
      ) ||
      !isIndex(entry.bai) ||
      !isIndex(entry.word) ||
      typeof entry.from !== 'string' ||
      typeof entry.to !== 'string' ||
      !/^\p{Script=Han}+$/u.test(entry.to) ||
      typeof entry.note !== 'string' ||
      entry.note.trim() === '' ||
      // PO 01/12/2026: an optional pinyin fix names its exact source too.
      (entry.pinyinFrom === undefined) !== (entry.pinyinTo === undefined) ||
      (entry.pinyinTo !== undefined &&
        (typeof entry.pinyinFrom !== 'string' ||
          typeof entry.pinyinTo !== 'string' ||
          entry.pinyinTo.trim() === '')) ||
      (entry.meaningFrom === undefined) !== (entry.meaningTo === undefined) ||
      (entry.meaningTo !== undefined &&
        (typeof entry.meaningFrom !== 'string' ||
          typeof entry.meaningTo !== 'string' ||
          entry.meaningTo.trim() === '')) ||
      (entry.dropAudio !== undefined && entry.dropAudio !== true)
    ) {
      check.issues.push({ code: 'overlay_invalid', path: at });
      return;
    }
    const lesson = list.find(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        lessonNumberOf((item as Record<string, unknown>).bai) === entry.bai,
    ) as Record<string, unknown> | undefined;
    const words = Array.isArray(lesson?.tu_vung) ? lesson.tu_vung : [];
    const word = words[entry.word] as Record<string, unknown> | undefined;
    if (typeof word !== 'object' || word === null) {
      check.issues.push({ code: 'overlay_target_missing', path: at });
      return;
    }
    if (
      word.han !== entry.from ||
      (entry.pinyinFrom !== undefined && word.pinyin !== entry.pinyinFrom) ||
      (entry.meaningFrom !== undefined && word.vi !== entry.meaningFrom)
    ) {
      check.issues.push({ code: 'overlay_hash_mismatch', path: at });
      return;
    }
    word.han = entry.to;
    if (entry.pinyinTo !== undefined) word.pinyin = entry.pinyinTo;
    if (entry.meaningTo !== undefined) word.vi = entry.meaningTo;
    if (entry.dropAudio === true) word.audio_file = NO_AUDIO;
    fixed.set(entry.bai, (fixed.get(entry.bai) ?? 0) + 1);
  });
  return { vocab, fixed };
}

const OVERLAY_AUDIO_FIX_FIELDS = [
  'bai',
  'text',
  'from',
  'to',
  'sha256',
  'note',
];

/** Relative and inside its base dir; `resolveAudioPath` re-checks real paths. */
function isRelativeRef(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    !isAbsolute(value) &&
    normalize(value).split(/[\\/]/u)[0] !== '..'
  );
}

/**
 * PO 02/12/2026 (Q367): points one key text at a re-encoded copy of its audio
 * when the media scan rejects the original by mistake. `from` must equal the
 * source `audio_file`; `sha256` is the hash of `to`, checked by the audio
 * importer when it reads the file. Mutates the (already cloned) lessons.
 * Returns the expected hash per lesson and text index.
 */
function applyKeyTextAudioFixes(
  lessons: unknown,
  overlay: unknown,
  check: Checker,
): Map<number, Map<number, string>> {
  const fixed = new Map<number, Map<number, string>>();
  const fixes =
    typeof overlay === 'object' && overlay !== null && !Array.isArray(overlay)
      ? (overlay as Record<string, unknown>).keyTextAudioFixes
      : undefined;
  if (fixes === undefined) return fixed;
  if (!Array.isArray(fixes)) {
    check.issues.push({
      code: 'overlay_invalid',
      path: 'overlay.keyTextAudioFixes',
    });
    return fixed;
  }
  const list = Array.isArray(lessons) ? (lessons as unknown[]) : [];
  fixes.forEach((value, index) => {
    const at = `overlay.keyTextAudioFixes[${String(index)}]`;
    const entry =
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    if (
      entry === null ||
      Object.keys(entry).some(
        (key) => !OVERLAY_AUDIO_FIX_FIELDS.includes(key),
      ) ||
      !isIndex(entry.bai) ||
      !isIndex(entry.text) ||
      !isRelativeRef(entry.from) ||
      !isRelativeRef(entry.to) ||
      typeof entry.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/u.test(entry.sha256) ||
      typeof entry.note !== 'string' ||
      entry.note.trim() === ''
    ) {
      check.issues.push({ code: 'overlay_invalid', path: at });
      return;
    }
    const lesson = list.find(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        (item as Record<string, unknown>).bai === entry.bai,
    ) as Record<string, unknown> | undefined;
    const texts = Array.isArray(lesson?.bai_khoa) ? lesson.bai_khoa : [];
    const text = texts[entry.text] as Record<string, unknown> | undefined;
    if (typeof text !== 'object' || text === null) {
      check.issues.push({ code: 'overlay_target_missing', path: at });
      return;
    }
    if (text.audio_file !== entry.from) {
      check.issues.push({ code: 'overlay_hash_mismatch', path: at });
      return;
    }
    text.audio_file = entry.to;
    const byText = fixed.get(entry.bai) ?? new Map<number, string>();
    byText.set(entry.text, entry.sha256);
    fixed.set(entry.bai, byText);
  });
  return fixed;
}

function isIndex(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

/**
 * M2.13f: fills empty `meaning`/`pinyin` of key-text lines from an overlay
 * (`seeddata/`, gitignored). An entry is keyed by lesson, text and line plus
 * the sha256 of the line's hanzi, so a changed source line is refused rather
 * than mismatched. Never overwrites a value. Returns a copy; input untouched.
 */
function applyOverlay(
  rawLessons: unknown,
  overlay: unknown,
  grade: number,
  check: Checker,
): { lessons: unknown; filled: Map<number, number> } {
  const filled = new Map<number, number>();
  if (overlay === undefined) return { lessons: rawLessons, filled };
  const lessons = structuredClone(rawLessons);
  const record =
    typeof overlay === 'object' && overlay !== null && !Array.isArray(overlay)
      ? (overlay as Record<string, unknown>)
      : null;
  if (
    record === null ||
    record.format !== 'textbook-overlay' ||
    record.formatVersion !== 1 ||
    !Array.isArray(record.lines)
  ) {
    check.issues.push({ code: 'overlay_invalid', path: 'overlay' });
    return { lessons, filled };
  }
  if (record.grade !== grade) {
    check.issues.push({ code: 'overlay_invalid', path: 'overlay.grade' });
    return { lessons, filled };
  }
  const list = Array.isArray(lessons) ? (lessons as unknown[]) : [];
  (record.lines as unknown[]).forEach((value, index) => {
    const at = `overlay.lines[${String(index)}]`;
    const entry =
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    const fields = OVERLAY_FILL_FIELDS.filter(
      (key) => entry !== null && key in entry,
    );
    if (
      entry === null ||
      Object.keys(entry).some((key) => !OVERLAY_ENTRY_FIELDS.includes(key)) ||
      !isIndex(entry.bai) ||
      !isIndex(entry.text) ||
      !isIndex(entry.line) ||
      typeof entry.hanziSha256 !== 'string' ||
      !/^[0-9a-f]{64}$/u.test(entry.hanziSha256) ||
      fields.length === 0 ||
      fields.some(
        (key) => typeof entry[key] !== 'string' || entry[key].trim() === '',
      )
    ) {
      check.issues.push({ code: 'overlay_invalid', path: at });
      return;
    }
    const lesson = list.find(
      (item) =>
        typeof item === 'object' &&
        item !== null &&
        (item as Record<string, unknown>).bai === entry.bai,
    ) as Record<string, unknown> | undefined;
    const texts = Array.isArray(lesson?.bai_khoa) ? lesson.bai_khoa : [];
    const text = texts[entry.text] as Record<string, unknown> | undefined;
    const lines = Array.isArray(text?.content) ? text.content : [];
    const line = lines[entry.line] as Record<string, unknown> | undefined;
    if (typeof line !== 'object' || line === null) {
      check.issues.push({ code: 'overlay_target_missing', path: at });
      return;
    }
    const hash = createHash('sha256')
      .update(typeof line.text_han === 'string' ? line.text_han : '')
      .digest('hex');
    if (hash !== entry.hanziSha256) {
      check.issues.push({ code: 'overlay_hash_mismatch', path: at });
      return;
    }
    for (const key of fields) {
      const current = line[key];
      if (typeof current === 'string' && current.trim() !== '') {
        check.issues.push({ code: 'overlay_overwrite', path: `${at}.${key}` });
        continue;
      }
      line[key] = entry[key];
      const bai = entry.bai;
      filled.set(bai, (filled.get(bai) ?? 0) + 1);
    }
  });
  return { lessons, filled };
}

export function convertTextbookSeeddata(
  input: ConvertTextbookInput,
): Array<{ fileName: string; content: TextbookLessonFile }> {
  const { files, failures } = convertTextbookSeeddataEach(input);
  if (failures.length > 0) {
    throw new TextbookSeeddataError(failures.flatMap((f) => f.issues));
  }
  return files;
}

/**
 * Like `convertTextbookSeeddata`, but a lesson-level issue only fails that
 * lesson (M2.13b FIX `--continue-on-error`). File-wide issues (schema, lesson
 * mismatch) still throw.
 */
export function convertTextbookSeeddataEach(input: ConvertTextbookInput): {
  files: Array<{ fileName: string; content: TextbookLessonFile }>;
  failures: Array<{ bai: number; issues: TextbookSeeddataIssue[] }>;
} {
  const check = new Checker();
  const vocabFixes = applyVocabFixes(input.vocab, input.overlay, check);
  const vocab = readVocab(vocabFixes.vocab, check);
  const overlaid = applyOverlay(
    input.lessons ?? vocabularyOnlyLessons(vocab),
    input.overlay,
    input.grade,
    check,
  );
  const audioFixes = applyKeyTextAudioFixes(
    overlaid.lessons,
    input.overlay,
    check,
  );
  const lessons = readLessons(overlaid.lessons, check);
  if (check.issues.length > 0) throw new TextbookSeeddataError(check.issues);

  for (const bai of [...vocab.keys()].sort((a, b) => a - b)) {
    if (!lessons.has(bai)) {
      check.issues.push({
        code: 'lesson_missing_in_lessons',
        path: `vocab bai=${String(bai)}`,
      });
    }
  }
  for (const bai of [...lessons.keys()].sort((a, b) => a - b)) {
    if (!vocab.has(bai)) {
      check.issues.push({
        code: 'lesson_missing_in_vocab',
        path: `lessons bai=${String(bai)}`,
      });
    }
  }
  if (check.issues.length > 0) throw new TextbookSeeddataError(check.issues);

  // R21 "cùng cấp": every real word of the grade's vocabulary file.
  const gradePool = [...vocab.keys()]
    .sort((a, b) => a - b)
    .flatMap((bai) => vocab.get(bai)?.tu_vung ?? [])
    .filter((word) => !isPhraseRow(word.han))
    .map(toExerciseWord);
  const files: Array<{ fileName: string; content: TextbookLessonFile }> = [];
  const to = input.to ?? Math.max(input.from - 1, ...vocab.keys());
  const failures: Array<{ bai: number; issues: TextbookSeeddataIssue[] }> = [];
  for (let bai = input.from; bai <= to; bai += 1) {
    const issuesBefore = check.issues.length;
    const lessonFailed = (): boolean => {
      if (check.issues.length === issuesBefore) return false;
      failures.push({ bai, issues: check.issues.splice(issuesBefore) });
      return true;
    };
    const vocabLesson = vocab.get(bai);
    const lesson = lessons.get(bai);
    if (vocabLesson === undefined || lesson === undefined) {
      check.issues.push({
        code: 'lesson_missing_in_vocab',
        path: `bai=${String(bai)}`,
      });
      lessonFailed();
      continue;
    }
    if (vocabLesson.tu_vung.length === 0) {
      check.issues.push({
        code: 'lesson_empty',
        path: `vocab bai=${String(bai)}`,
      });
      lessonFailed();
      continue;
    }
    const content = buildFile(
      input.grade,
      vocabLesson,
      lesson,
      gradePool,
      overlaid.filled.get(bai) ?? 0,
      vocabFixes.fixed.get(bai) ?? 0,
      audioFixes.get(bai),
    );
    if (content.exercises.length > LESSON_EXERCISE_IMPORT_MAX_ROWS) {
      // One exercise import request accepts the shared row limit.
      check.issues.push({
        code: 'exercise_count',
        path: `lessons bai=${String(bai)} exercises`,
      });
    }
    content.exercises.forEach((exercise, index) => {
      try {
        validateLessonExerciseAuthoring(
          {
            type: exercise.type,
            prompt: exercise.prompt,
            content: exercise.content,
            answer: exercise.answer,
            explanation: exercise.explanation,
          },
          'publish',
        );
      } catch {
        check.issues.push({
          code: 'exercise_invalid',
          path: `lessons bai=${String(bai)} exercises[${String(index)}]`,
        });
      }
    });
    // Never emit a file the CMS validator (and so the importer) rejects.
    for (const topic of content.topics) {
      for (const issue of validateTopicContentBlocks(
        topic.type,
        topic.content,
      )) {
        check.issues.push({
          code: 'block_invalid',
          path: `lessons bai=${String(bai)} ${topic.key} ${issue.path}`,
        });
      }
    }
    if (lessonFailed()) continue;
    files.push({ fileName: `lesson-${pad(bai)}.json`, content });
  }
  return { files, failures };
}

/** Q497: the lesson file a grade without key texts would have. */
function vocabularyOnlyLessons(vocab: ReadonlyMap<number, VocabLesson>) {
  return [...vocab.values()].map(({ bai, ten, ten_vi }) => ({
    bai,
    ten,
    ten_vi,
    bai_khoa: [],
    ngu_phap: [],
  }));
}

/** Stable bytes for hashing: insertion-ordered keys, 2-space indent, final LF. */
export function serializeTextbookLesson(file: TextbookLessonFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

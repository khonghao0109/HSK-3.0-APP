import { createHash } from 'node:crypto';

import { isSourceType, SOURCE_TYPES } from '../source-types';

/**
 * One line of the backend export (`AiExportRow` in
 * backend/src/modules/ai-export/ai-content-export.ts, chat-spec §3). The two
 * services share no code, so the shape is checked here, strictly: a line this
 * file does not fully understand stops the ingest before anything is written.
 */
export type ExportCitation =
  | { type: 'word'; label: string; wordId: number }
  | { type: 'grammar'; label: string; code: string }
  | { type: 'topic'; label: string; lessonId: number; topicId: number }
  | { type: 'lesson'; label: string; lessonId: number };

export type ExportRow = {
  key: string;
  type: ExportCitation['type'];
  level: string | null;
  title: string;
  text: string;
  citation: ExportCitation;
  path: string | null;
  course: string | null;
};

/** Safe to print: a line number and a fixed reason, never a part of the row. */
export class IngestError extends Error {
  constructor(
    message: string,
    readonly line?: number,
  ) {
    super(message);
    this.name = 'IngestError';
  }
}

const ROW_KEYS = [
  'key',
  'type',
  'level',
  'title',
  'text',
  'citation',
  'path',
  'course',
];
const ID = '([1-9]\\d{0,14})';
const KEY: Record<ExportRow['type'], RegExp> = {
  word: new RegExp(`^word:${ID}$`),
  grammar: /^grammar:([A-Za-z0-9][A-Za-z0-9._-]{0,99})$/,
  topic: new RegExp(`^topic:${ID}:${ID}$`),
  lesson: new RegExp(`^lesson:${ID}$`),
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const hasExactKeys = (value: object, keys: readonly string[]): boolean =>
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
/** Non-blank text PostgreSQL can store: no NUL, no unpaired surrogate. */
const isText = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  !value.includes('\0') &&
  !/\p{Surrogate}/u.test(value);
const isTextOrNull = (value: unknown): value is string | null =>
  value === null || isText(value);

/** Returns the row with its keys in a fixed order, or the reason it is refused. */
function parseRow(value: unknown): ExportRow | string {
  if (!isRecord(value)) return 'not a JSON object';
  if (!hasExactKeys(value, ROW_KEYS)) return 'unknown or missing key';
  const { key, type, level, title, text, citation, path, course } = value;
  if (!isSourceType(type))
    return `type must be one of ${SOURCE_TYPES.join(', ')}`;
  const ids = typeof key === 'string' ? KEY[type].exec(key) : null;
  if (typeof key !== 'string' || !ids)
    return 'key does not have the format of its type';
  if (!isTextOrNull(level)) return 'level must be null or a non-empty string';
  if (!isText(title)) return 'title must be a non-empty string';
  if (!isText(text)) return 'text must be a non-empty string';
  if (!isTextOrNull(path) || (path !== null && !path.startsWith('/')))
    return 'path must be null or start with /';
  if (!isTextOrNull(course)) return 'course must be null or a non-empty string';

  if (!isRecord(citation) || citation.type !== type || !isText(citation.label))
    return 'citation must carry the type of the row and a label';
  const { label } = citation;
  const expected: ExportCitation =
    type === 'word'
      ? { type, label, wordId: Number(ids[1]) }
      : type === 'grammar'
        ? { type, label, code: ids[1] }
        : type === 'topic'
          ? { type, label, lessonId: Number(ids[1]), topicId: Number(ids[2]) }
          : { type, label, lessonId: Number(ids[1]) };
  // Strict equality per key: the ids must be numbers and agree with `key`.
  if (
    !hasExactKeys(citation, Object.keys(expected)) ||
    !Object.entries(expected).every(([name, id]) => citation[name] === id)
  )
    return 'citation does not match its type or the key';
  return { key, type, level, title, text, citation: expected, path, course };
}

/**
 * Validates the whole export. Throws on the first bad line, naming its 1-based
 * number. Only one blank line is accepted: the one after the final newline.
 */
export function parseExportFile(content: string): ExportRow[] {
  const lines = content.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const seen = new Set<string>();
  return lines.map((line, index) => {
    const fail = (reason: string) =>
      new IngestError(`Line ${index + 1}: ${reason}`, index + 1);
    if (line.trim() === '') throw fail('blank line');
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      // The parser's own message quotes the input.
      throw fail('not valid JSON');
    }
    const row = parseRow(value);
    if (typeof row === 'string') throw fail(row);
    if (seen.has(row.key)) throw fail('duplicate key');
    seen.add(row.key);
    return row;
  });
}

/**
 * `rag_document.content_sha256`: changes when any stored value changes.
 * `course` has no column, so it is left out: a new course code alone must not
 * throw away vectors and pay to recompute an identical row.
 */
export function rowSha256(row: ExportRow): string {
  // parseRow builds rows and citations in a fixed key order.
  // JSON.stringify drops an undefined value.
  const stored = { ...row, course: undefined };
  return createHash('sha256').update(JSON.stringify(stored)).digest('hex');
}

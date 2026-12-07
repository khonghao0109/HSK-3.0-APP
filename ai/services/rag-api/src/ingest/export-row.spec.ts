import { SOURCE_TYPES } from '../source-types';
import { IngestError, parseExportFile, rowSha256 } from './export-row';

const word = {
  key: 'word:12',
  type: 'word',
  level: 'HSK1',
  title: '喜欢 xǐhuan',
  text: '喜欢 xǐhuan\n(động từ) thích',
  citation: { type: 'word', label: '喜欢 xǐhuan', wordId: 12 },
  path: '/learn/dictionary/12',
  course: null,
};
const grammar = {
  key: 'grammar:HSK1-G031',
  type: 'grammar',
  level: 'HSK1',
  title: 'Câu chữ 是',
  text: 'Câu chữ 是\nA 是 B',
  citation: { type: 'grammar', label: 'Câu chữ 是', code: 'HSK1-G031' },
  path: null,
  course: null,
};
const topic = {
  key: 'topic:45:210',
  type: 'topic',
  level: null,
  title: 'Bài 1: Ngữ pháp',
  text: 'Bài 1: Ngữ pháp\n也 và 都',
  citation: {
    type: 'topic',
    label: 'Bài 1: Ngữ pháp',
    lessonId: 45,
    topicId: 210,
  },
  path: '/learn/lessons/45/grammar',
  course: 'hsk1-standard',
};
const lesson = {
  key: 'lesson:45',
  type: 'lesson',
  level: 'HSK2',
  title: 'Chào hỏi',
  text: 'Chào hỏi\nGiới thiệu bản thân',
  citation: { type: 'lesson', label: 'Chào hỏi', lessonId: 45 },
  path: '/learn/lessons/45',
  course: null,
};
const jsonl = (...rows: unknown[]) =>
  rows.map((row) => JSON.stringify(row)).join('\n') + '\n';

function failure(content: string): IngestError {
  try {
    parseExportFile(content);
  } catch (error) {
    if (error instanceof IngestError) return error;
    throw error;
  }
  throw new Error('expected parseExportFile to throw');
}

describe('parseExportFile (M7.4b3)', () => {
  it('reads one row per line, with or without a final newline', () => {
    const content = jsonl(word, grammar, topic, lesson);
    expect(parseExportFile(content)).toEqual([word, grammar, topic, lesson]);
    expect(parseExportFile(content.trimEnd())).toHaveLength(4);
    expect(parseExportFile('')).toEqual([]);
  });

  it('hashes a row by its values, whatever the key order of the line', () => {
    const [a] = parseExportFile(jsonl(word));
    const reordered = Object.fromEntries(Object.entries(word).reverse());
    const [b] = parseExportFile(jsonl(reordered));
    expect(rowSha256(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(rowSha256(b)).toBe(rowSha256(a));
    for (const changed of [
      { ...word, text: `${word.text}!` },
      { ...word, level: 'HSK2' },
      { ...word, path: '/learn/dictionary/12/x' },
      { ...word, citation: { ...word.citation, label: 'x' } },
    ])
      expect(rowSha256(parseExportFile(jsonl(changed))[0])).not.toBe(
        rowSha256(a),
      );
    // No column stores the course, so it is not part of the hash.
    expect(rowSha256(parseExportFile(jsonl({ ...word, course: 'c' }))[0])).toBe(
      rowSha256(a),
    );
  });

  it('accepts exactly the source types that retrieval filters by', () => {
    const rows = parseExportFile(jsonl(word, grammar, topic, lesson));
    expect(rows.map((row) => row.type)).toEqual([...SOURCE_TYPES]);
  });

  it.each<[string, unknown, string]>([
    ['an unknown key', { ...word, userId: 7 }, 'unknown or missing key'],
    ['a missing key', { ...word, course: undefined }, 'unknown or missing key'],
    ['an array', [word], 'not a JSON object'],
    ['a type outside the list', { ...word, type: 'exam' }, 'type'],
    ['a key of another type', { ...word, key: 'lesson:12' }, 'key'],
    ['a word key that is not an integer', { ...word, key: 'word:x' }, 'key'],
    ['a word key with a leading zero', { ...word, key: 'word:012' }, 'key'],
    ['a topic key with one id', { ...topic, key: 'topic:45' }, 'key'],
    ['a lesson key with two ids', { ...lesson, key: 'lesson:45:1' }, 'key'],
    ['an empty grammar code', { ...grammar, key: 'grammar:' }, 'key'],
    ['a numeric level', { ...word, level: 1 }, 'level'],
    ['an empty level', { ...word, level: '' }, 'level'],
    ['an empty title', { ...word, title: '' }, 'title'],
    ['a blank text', { ...word, text: ' \n ' }, 'text'],
    ['a text that is not a string', { ...word, text: ['x'] }, 'text'],
    ['a NUL character', { ...word, text: 'a\u0000b' }, 'text'],
    ['a lone surrogate', { ...word, title: 'a\ud83d' }, 'title'],
    [
      'a citation that is not an object',
      { ...word, citation: 'x' },
      'citation',
    ],
    [
      'a citation with an extra key',
      { ...word, citation: { ...word.citation, lessonId: 1 } },
      'citation',
    ],
    [
      'a citation without its id',
      { ...lesson, citation: { type: 'lesson', label: 'x' } },
      'citation',
    ],
    [
      'a citation of another type',
      { ...word, citation: { type: 'lesson', label: 'x', lessonId: 12 } },
      'citation',
    ],
    [
      'a citation with an empty label',
      { ...word, citation: { ...word.citation, label: '' } },
      'citation',
    ],
    [
      'a word citation that disagrees with the key',
      { ...word, citation: { ...word.citation, wordId: 13 } },
      'citation',
    ],
    [
      'a word citation with a string id',
      { ...word, citation: { ...word.citation, wordId: '12' } },
      'citation',
    ],
    [
      'a grammar citation that disagrees with the key',
      { ...grammar, citation: { ...grammar.citation, code: 'HSK1-G032' } },
      'citation',
    ],
    [
      'a topic citation that disagrees with the key',
      { ...topic, citation: { ...topic.citation, topicId: 211 } },
      'citation',
    ],
    ['a relative path', { ...word, path: 'learn/dictionary/12' }, 'path'],
    ['a numeric path', { ...word, path: 12 }, 'path'],
    ['a numeric course', { ...word, course: 3 }, 'course'],
  ])('refuses %s and names the line', (_name, bad, reason) => {
    const error = failure(jsonl(grammar, bad, lesson));
    expect(error.line).toBe(2);
    expect(error.message).toMatch(/^Line 2: /);
    expect(error.message).toContain(reason);
  });

  it('refuses a line that is not JSON, a blank line and a duplicate key', () => {
    expect(failure(`${JSON.stringify(word)}\n{"key":\n`).message).toBe(
      'Line 2: not valid JSON',
    );
    const blank = failure(
      `${JSON.stringify(word)}\n\n${JSON.stringify(lesson)}\n`,
    );
    expect(blank.message).toBe('Line 2: blank line');
    expect(failure(`${JSON.stringify(word)}\n\n`).line).toBe(2);
    expect(failure(`  \n${JSON.stringify(word)}\n`).line).toBe(1);
    expect(failure(jsonl(word, lesson, word)).message).toBe(
      'Line 3: duplicate key',
    );
  });

  it('never quotes the row in its error', () => {
    const error = failure(
      jsonl({ ...word, text: 'bí mật 秘密', privateNote: 'bí mật 秘密' }),
    );
    expect(`${error.message}\n${error.stack}`).not.toMatch(
      /bí mật|秘密|privateNote/,
    );
  });
});

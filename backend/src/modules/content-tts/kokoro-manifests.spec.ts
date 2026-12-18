import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { spokenPinyin } from './kokoro-phones';
import {
  approvalErrors,
  type Checksums,
  itemInputSha256,
  type TtsItem,
  type TtsManifest,
  validateManifest,
} from './tts-manifest';

const read = <T>(path: string): T =>
  JSON.parse(readFileSync(join(__dirname, '../../../content', path), 'utf8'));
const load = (name: string) => read<TtsManifest>(`hsk1/audio/${name}.json`);
const texts = (items: readonly { sourceKey: string }[]) =>
  (items as TtsItem[]).map(({ sourceKey, text, turns }) => ({
    sourceKey,
    texts: turns?.map((turn) => turn.text) ?? [text],
  }));

describe('Kokoro manifests (Q508)', () => {
  const exam = read<{
    sections: {
      parts: {
        questions: {
          sourceKey: string;
          transcript: {
            turns: { speaker: string; hanzi: string; pinyin: string }[];
          } | null;
        }[];
      }[];
    }[];
  }>('hsk1/exam/mock-01.json');
  const questions = exam.sections
    .flatMap(({ parts }) => parts.flatMap((part) => part.questions))
    .filter(({ transcript }) => transcript !== null);

  it.each(['kokoro-slice-01', 'kokoro-mock-01-listening', 'kokoro-hsk1-words'])(
    '%s is valid',
    (name) => {
      expect(validateManifest(load(name))).toEqual([]);
    },
  );

  it.each(['kokoro-mock-01-listening', 'kokoro-hsk1-words'])(
    '%s is approved, with the sha256 of every file and a data source to load them under',
    (name) => {
      const manifest = load(name);
      const checksums = read<Checksums>(`hsk1/audio/${name}.checksums.json`);
      expect(approvalErrors(manifest)).toEqual([]);
      expect(
        Object.fromEntries(
          Object.entries(checksums).map(([key, row]) => [key, row.inputSha256]),
        ),
      ).toEqual(
        Object.fromEntries(
          manifest.items.map((item) => [item.sourceKey, itemInputSha256(item)]),
        ),
      );
      const migration = readFileSync(
        join(
          __dirname,
          '../../../prisma/migrations/20261219090000_kokoro_audio_data_source/migration.sql',
        ),
        'utf8',
      );
      for (const text of Object.values(manifest.dataSource))
        expect(migration).toContain(`'${text}'`);
    },
  );

  it('reads the HSK1 words without a recording as their reviewed pinyin says', () => {
    const { items } = load('kokoro-hsk1-words');
    expect(items).toHaveLength(169);
    for (const { sourceKey, text, pinyinTone } of items) {
      const [, lesson, index] =
        /^hsk1:l(\d{2}):w(\d{2})$/u.exec(sourceKey) ?? [];
      const word = read<{ words: { hanzi: string; pinyin: string }[] }>(
        `pilot/hsk1/lesson-${lesson}.json`,
      ).words[Number(index) - 1];
      expect([text, pinyinTone]).toEqual([
        word.hanzi,
        spokenPinyin(word.hanzi, word.pinyin),
      ]);
    }
  });

  it('keeps the 60 texts of the approved Azure slice', () => {
    expect(texts(load('kokoro-slice-01').items)).toEqual(
      texts(load('slice-01').items),
    );
  });

  it('reads every text of the slice as its reviewed pinyin says', () => {
    const lesson = read<{
      words: {
        hanzi: string;
        pinyin: string;
        example: { hanzi: string; pinyin: string };
      }[];
    }>('pilot/hsk1/lesson-01.json');
    const sources = [
      ...lesson.words.flatMap((word) => [word, word.example]),
      ...questions.flatMap(({ transcript }) => transcript?.turns ?? []),
    ];
    expect(
      load('kokoro-slice-01').items.flatMap(({ turns, pinyinTone }) =>
        turns === undefined ? [pinyinTone] : turns.map((t) => t.pinyinTone),
      ),
    ).toEqual(sources.map((s) => spokenPinyin(s.hanzi, s.pinyin)));
  });

  it('reads the 20 listening questions word for word, twice', () => {
    const { items } = load('kokoro-mock-01-listening');
    expect(items).toHaveLength(20);
    expect(
      items.map(({ sourceKey, turns }) => ({
        sourceKey,
        turns: turns?.map(({ text, pinyinTone }) => ({ text, pinyinTone })),
      })),
    ).toEqual(
      questions.map(({ sourceKey, transcript }) => ({
        sourceKey,
        turns: transcript?.turns.map(({ hanzi, pinyin }) => ({
          text: hanzi,
          pinyinTone: spokenPinyin(hanzi, pinyin),
        })),
      })),
    );
    expect(items.every(({ repeat }) => repeat?.times === 2)).toBe(true);
  });

  it('gives the two speakers of every dialogue different voices', () => {
    const dialogues = load('kokoro-mock-01-listening').items.filter(
      ({ turns }) => turns?.length === 2,
    );
    expect(dialogues).toHaveLength(10);
    for (const { turns } of dialogues)
      expect(new Set(turns?.map(({ voice }) => voice)).size).toBe(2);
  });
});

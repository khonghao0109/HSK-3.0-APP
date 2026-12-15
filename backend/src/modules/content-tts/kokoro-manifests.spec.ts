import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { spokenPinyin } from './kokoro-phones';
import {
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

  it.each(['kokoro-slice-01', 'kokoro-mock-01-listening'])(
    '%s is valid',
    (name) => {
      expect(validateManifest(load(name))).toEqual([]);
    },
  );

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

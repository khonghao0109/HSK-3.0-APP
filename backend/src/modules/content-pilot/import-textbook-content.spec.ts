import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  assertTextbookFile,
  isTextbookSyllableVariant,
  pickTextbookWordCandidate,
} from './import-textbook-content';
import {
  convertTextbookSeeddata,
  serializeTextbookLesson,
} from './textbook-seeddata.converter';

// As stored: `pinyin` toneless, `pinyinTone` numbered.
const row = (id: number, pinyinTone: string) => ({
  id,
  pinyin: pinyinTone.replace(/\d/gu, ''),
  pinyinTone,
});

describe('pickTextbookWordCandidate n/ng rule (M2.13f)', () => {
  it('keeps the plain match and flags nothing', () => {
    expect(
      pickTextbookWordCandidate([row(1, 'ben1 biao1')], 'bēn biāo'),
    ).toEqual({
      match: row(1, 'ben1 biao1'),
      ngNormalized: false,
    });
  });

  it('takes the only candidate that differs by one syllable-final n/ng', () => {
    for (const source of ['bēng biāo', 'bēngbiāo']) {
      expect(pickTextbookWordCandidate([row(1, 'ben1 biao1')], source)).toEqual(
        {
          match: row(1, 'ben1 biao1'),
          ngNormalized: true,
        },
      );
    }
    expect(
      pickTextbookWordCandidate([row(2, 'beng1 biao1')], 'bēn biāo'),
    ).toEqual({ match: row(2, 'beng1 biao1'), ngNormalized: true });
  });

  it('refuses when the dictionary has two candidates', () => {
    expect(
      pickTextbookWordCandidate(
        [row(1, 'ben1 biao1'), row(2, 'ben1 piao1')],
        'bēng biāo',
      ),
    ).toEqual({ match: undefined, ngNormalized: false });
  });

  it('refuses another difference, two n/ng pairs or a different tone', () => {
    for (const [candidate, source] of [
      ['ben1 biao1', 'bēn piāo'],
      ['ben1 bian1', 'bēng biāng'],
      ['ben1 biao1', 'béng biāo'],
    ]) {
      expect(pickTextbookWordCandidate([row(1, candidate)], source)).toEqual({
        match: undefined,
        ngNormalized: false,
      });
    }
  });
});

describe('pickTextbookWordCandidate with capital tone marks (M2.13f 2b-3)', () => {
  // Dictionary rows as seeded: toneless, spaced syllables.
  const dict = (id: number, pinyin: string) => ({
    id,
    pinyin,
    pinyinTone: null,
  });
  it.each([
    ['Àidíshēng', 'ai di sheng'],
    ['Ānnà', 'an na'],
    ['Liùyī Értóngjié', 'liu yi er tong jie'],
  ])('matches textbook %s to dictionary %s', (source, candidate) => {
    expect(pickTextbookWordCandidate([dict(7, candidate)], source)).toEqual({
      match: dict(7, candidate),
      ngNormalized: false,
    });
  });
});

describe('isTextbookSyllableVariant (M2.13f 2b-3, PO 30/11)', () => {
  const dict = (id: number, pinyin: string) => ({
    id,
    pinyin,
    pinyinTone: null,
  });
  it('flags a real syllable difference: 流血 liú xiě against liu xue', () => {
    expect(isTextbookSyllableVariant([dict(1, 'liu xue')], 'liú xiě')).toBe(
      true,
    );
  });
  it.each([
    ['a tone-only difference', [dict(1, 'liu xue')], 'liǔ xuě'],
    ['spacing and capitals only', [dict(1, 'ai di sheng')], 'Àidíshēng'],
    ['no candidate (a new word, not a variant)', [], 'liú xiě'],
    [
      'one of several candidates shares the syllables',
      [dict(1, 'liu xue'), dict(2, 'liu xie')],
      'liú xiě',
    ],
  ])('does not flag %s', (_label, candidates, pinyin) => {
    expect(isTextbookSyllableVariant(candidates, pinyin)).toBe(false);
  });
});

describe('assertTextbookFile exercise rows (PO 30/11: 150)', () => {
  const fixture = (name: string) =>
    JSON.parse(
      readFileSync(
        join(__dirname, '../../../test/fixtures/textbook', name),
        'utf8',
      ),
    ) as unknown;
  const withRows = (rows: number) => {
    const [first] = convertTextbookSeeddata({
      vocab: fixture('hsk1-ext-vocab.json'),
      lessons: fixture('hsk1-ext-lessons.json'),
      grade: 1,
      from: 1,
      to: 1,
    });
    const file = JSON.parse(serializeTextbookLesson(first.content)) as {
      lesson: { sourceKey: string };
      exercises: Array<Record<string, unknown>>;
    };
    const [one] = file.exercises;
    file.exercises = Array.from({ length: rows }, (_, i) => ({
      ...one,
      sourceKey: `${file.lesson.sourceKey}:e${String(i + 1).padStart(3, '0')}`,
      orderIndex: i,
    }));
    return file;
  };

  it('accepts 150 exercise rows', () => {
    expect(assertTextbookFile(withRows(150)).exercises).toHaveLength(150);
  });

  it('refuses 151 exercise rows', () => {
    expect(() => assertTextbookFile(withRows(151))).toThrow(/150/u);
  });
});

describe('pickTextbookWordCandidate with a tone on n/m (M2.13i 嗯 ńg)', () => {
  it('picks 嗯 ng2, not en1, for textbook ńg', () => {
    expect(
      pickTextbookWordCandidate([row(22598, 'en1'), row(121934, 'ng2')], 'ńg'),
    ).toEqual({ match: row(121934, 'ng2'), ngNormalized: false });
  });
  it('picks the toned row over a toneless duplicate (demo 121934 vs 121939)', () => {
    const duplicate = { id: 121939, pinyin: 'ng', pinyinTone: null };
    expect(
      pickTextbookWordCandidate(
        [row(22598, 'en1'), row(121934, 'ng2'), duplicate],
        'ńg',
      ).match,
    ).toEqual(row(121934, 'ng2'));
  });
  it.each([
    ['ňg', 'ng3'],
    ['ǹg', 'ng4'],
    ['ḿ', 'm2'],
  ])('matches %s to %s', (source, tone) => {
    expect(pickTextbookWordCandidate([row(5, tone)], source)).toEqual({
      match: row(5, tone),
      ngNormalized: false,
    });
  });
  it('is not a syllable variant of ng', () => {
    expect(isTextbookSyllableVariant([row(121934, 'ng2')], 'ńg')).toBe(false);
  });
});

/// <reference types="jest" />

import { PrismaClient } from '@prisma/client';

import {
  importHanziInfo,
  UNIHAN_SOURCE_CODE,
  type HanziInfo,
} from '../src/modules/dictionary-data/hanzi-info-import';
import {
  CEDICT_SOURCE_CODE,
  importMeasureWords,
  parseCedictMeasureWords,
} from '../src/modules/dictionary-data/measure-words';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/** M3.4d, M2.9b: radicals, approved Hán Việt readings and measure words (idempotent, never a guess). */
describe('Hanzi info and measure word import', () => {
  const prisma = new PrismaClient();
  const chars = ['鳯', '麤', '鱻'];
  const codes = ["901'", '902'];
  const texts = ['鳯麤', '鳯鱻', '鳯龗', '麤', '鱻', '龗'];
  const wordIds = new Map<string, number>();
  let otherSource: number;

  const info = (readings: [string, string[]][]): HanziInfo => ({
    radicals: [
      { code: "901'", hanzi: '鳥', strokeCount: 11 },
      { code: '902', hanzi: '鹿', strokeCount: 11 },
    ],
    radicalNames: new Map([["901'", ['điểu']]]),
    characters: [
      { hanzi: '鳯', radicalCode: "901'" },
      { hanzi: '麤', radicalCode: '902' },
      { hanzi: '鱻', radicalCode: '902' },
    ],
    readings: new Map(readings),
  });
  const APPROVED: [string, string[]][] = [
    ['鳯', ['phượng']],
    ['麤', ['thô']],
    ['鱻', ['tiên', 'tiển']],
  ];

  const clean = async () => {
    await prisma.word.deleteMany({ where: { hanzi: { in: texts } } });
    await prisma.character.deleteMany({ where: { hanzi: { in: chars } } });
    await prisma.radical.deleteMany({ where: { code: { in: codes } } });
  };
  const hanVietOf = async (hanzi: string) =>
    (
      await prisma.word.findUniqueOrThrow({
        where: { id: wordIds.get(hanzi) },
        select: { hanViet: true },
      })
    ).hanViet;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    await clean();
    const source = await prisma.dataSource.findFirstOrThrow({
      where: { code: { notIn: [UNIHAN_SOURCE_CODE, CEDICT_SOURCE_CODE] } },
      select: { id: true },
    });
    otherSource = source.id;
    await prisma.character.create({
      data: { hanzi: '鳯', strokeCount: 14, dataSourceId: otherSource },
    });
    const level = await prisma.level.upsert({
      where: { code: 'HSK1' },
      update: {},
      create: {
        code: 'HSK1',
        name: 'HSK 1',
        orderIndex: 1,
        minBand: 1,
        maxBand: 1,
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true },
    });
    for (const [hanzi, pinyin, hsk] of [
      ['鳯麤', 'feng4 cu1', true],
      ['鳯鱻', 'feng4 xian1', true],
      ['鳯龗', 'feng4 ling2', false],
      ['麤', 'cu1', false],
      ['鱻', 'xian1', false],
      ['龗', 'ling2', false],
    ] as const) {
      const word = await prisma.word.create({
        data: {
          hanzi,
          pinyin: pinyin.replace(/\d/g, ''),
          pinyinNormalized: pinyin.replace(/\d/g, ''),
          pinyinTone: pinyin,
          ...(hsk ? { wordLevels: { create: { levelId: level.id } } } : {}),
        },
      });
      wordIds.set(hanzi, word.id);
    }
  });

  afterAll(async () => {
    try {
      await clean();
    } finally {
      await prisma.$disconnect();
    }
  });

  it('has the UNIHAN data source from the migration', async () => {
    expect(
      await prisma.dataSource.findUnique({
        where: { code: UNIHAN_SOURCE_CODE },
      }),
    ).toMatchObject({ license: 'Unicode License v3', version: '17.0.0' });
  });

  it('writes radicals and readings, keeps strokes and their source, and composes only unambiguous words', async () => {
    await prisma.word.update({
      where: { id: wordIds.get('龗') },
      data: { hanViet: 'linh' },
    });
    const result = await importHanziInfo(prisma, info(APPROVED));
    // None of its characters is in the import: left as it was.
    expect(await hanVietOf('龗')).toBe('linh');
    expect(result.radicals).toEqual({ created: 2, updated: 0, unchanged: 0 });
    expect(result.characters).toEqual({
      created: 2,
      updated: 1,
      unchanged: 0,
      withHanViet: 3,
    });
    expect(
      await prisma.character.findUniqueOrThrow({
        where: { hanzi: '鳯' },
        include: { radical: { include: { dataSource: true } } },
      }),
    ).toMatchObject({
      hanViet: 'phượng',
      strokeCount: 14,
      dataSourceId: otherSource,
      radical: {
        hanzi: '鳥',
        hanViet: 'điểu',
        strokeCount: 11,
        dataSource: { code: UNIHAN_SOURCE_CODE },
      },
    });
    expect(
      (await prisma.character.findUniqueOrThrow({ where: { hanzi: '鱻' } }))
        .hanViet,
    ).toBe('tiên, tiển');
    expect(await hanVietOf('鳯麤')).toBe('phượng thô');
    expect(await hanVietOf('麤')).toBe('thô');
    expect(await hanVietOf('鳯鱻')).toBeNull();
    expect(await hanVietOf('鱻')).toBeNull();
  });

  it('leaves the Hán Việt of a word that was entered in the CMS alone', async () => {
    // Revisions are immutable, so the word is used by this test only.
    const wordId = wordIds.get('鳯龗')!;
    const enter = (revision: number, hanViet: string | null) =>
      prisma.contentRevision.create({
        data: {
          entityType: 'word',
          entityId: wordId,
          revision,
          snapshot: { hanViet },
        },
      });
    await prisma.word.update({
      where: { id: wordId },
      data: { hanViet: 'phượng linh' },
    });
    await enter(1, null);
    await enter(2, 'phượng linh');
    // 龗 has no reading: the import alone would blank the word.
    const result = await importHanziInfo(prisma, info(APPROVED));
    expect(result.words).toMatchObject({ changed: 0, keptFromCms: 1 });
    expect(await hanVietOf('鳯龗')).toBe('phượng linh');
  });

  it('changes nothing the second time, and takes a word back when a character gets a second reading', async () => {
    const again = await importHanziInfo(prisma, info(APPROVED));
    expect(again.radicals).toEqual({ created: 0, updated: 0, unchanged: 2 });
    expect(again.characters).toMatchObject({ updated: 0, unchanged: 3 });
    expect(again.words.changed).toBe(0);

    await importHanziInfo(
      prisma,
      info([
        ['鳯', ['phượng', 'phụng']],
        ['麤', ['thô']],
      ]),
    );
    expect(await hanVietOf('鳯麤')).toBeNull();
    expect(await hanVietOf('麤')).toBe('thô');
    expect(
      (await prisma.character.findUniqueOrThrow({ where: { hanzi: '鱻' } }))
        .hanViet,
    ).toBeNull();
  });

  it('links measure words of HSK words only, in order, idempotently, and leaves other sources alone', async () => {
    const entries = parseCedictMeasureWords(
      [
        '鳯麤 鳯麤 [feng4 cu1] /x/CL:鱻[xian1],麤[cu1],龖[da2],鳯麤[feng4 cu1]/',
        '麤 麤 [cu1] /x/CL:鱻[xian1]/',
      ].join('\n'),
    );
    await prisma.wordMeasureWord.create({
      data: {
        wordId: wordIds.get('鳯鱻')!,
        measureWordId: wordIds.get('麤')!,
        dataSourceId: otherSource,
      },
    });
    const first = await importMeasureWords(prisma, entries);
    expect(first).toMatchObject({ words: 1, created: 2, missing: ['龖[da2]'] });
    const rows = () =>
      prisma.wordMeasureWord.findMany({
        where: { wordId: { in: [...wordIds.values()] } },
        orderBy: [{ wordId: 'asc' }, { orderIndex: 'asc' }],
        select: {
          word: { select: { hanzi: true } },
          measureWord: { select: { hanzi: true } },
          dataSource: { select: { code: true } },
        },
      });
    expect(
      (await rows()).map((r) => `${r.word.hanzi}:${r.measureWord.hanzi}`),
    ).toEqual(['鳯麤:鱻', '鳯麤:麤', '鳯鱻:麤']);
    expect((await rows())[0].dataSource?.code).toBe(CEDICT_SOURCE_CODE);
    expect(await importMeasureWords(prisma, entries)).toMatchObject({
      created: 0,
      updated: 0,
      removed: 0,
      unchanged: 2,
    });
    // A word that leaves HSK keeps no row of CC-CEDICT, and gets them back with its Level.
    const levels = { where: { wordId: wordIds.get('鳯麤') } };
    const [{ levelId }] = await prisma.wordLevel.findMany(levels);
    await prisma.wordLevel.deleteMany(levels);
    expect(await importMeasureWords(prisma, entries)).toMatchObject({
      words: 0,
      removed: 2,
    });
    expect(await rows()).toHaveLength(1);
    await prisma.wordLevel.create({
      data: { wordId: wordIds.get('鳯麤')!, levelId },
    });
    expect(await importMeasureWords(prisma, entries)).toMatchObject({
      created: 2,
    });
    expect(await importMeasureWords(prisma, new Map())).toMatchObject({
      words: 0,
      removed: 2,
    });
    expect(await rows()).toHaveLength(1);
  });
});

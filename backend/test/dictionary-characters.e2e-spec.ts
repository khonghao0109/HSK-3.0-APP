/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { CHARACTER_WORDS_LIMIT } from '../src/modules/dictionary/character-detail';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/** M3.4d: GET /dictionary/characters/:hanzi, and the Hán Việt, radical and strokes of GET /dictionary/words/:id. */
describe('Dictionary characters E2E (M3.4d)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let levelId: number;
  let levelName: string;
  let higherId: number;
  let draftLevelId: number;
  /** HSK5 and HSK6 as this suite found them; the database is shared. */
  let previousLevels: {
    code: string;
    status: 'draft' | 'published' | 'archived';
    publishedAt: Date | null;
    deletedAt: Date | null;
  }[] = [];
  // Rare characters: no other suite has words with them.
  const CHAR = '燊';
  const OTHER = '焱';
  const BARE = '燚';
  const RADICAL = '986';
  const LEVELS = ['HSK5', 'HSK6'] as const;
  const strokeData = {
    strokes: ['M 0 0 L 9 9 Z', 'M 1 0 L 1 9 Z'],
    medians: [
      [
        [0, 0],
        [9, 9],
      ],
      [
        [1, 0],
        [1, 9],
      ],
    ],
  };
  const radical = { hanzi: '火', hanViet: 'hỏa', strokeCount: 4 };

  const get = (path: string) =>
    request(app.getHttpServer()).get(`/api/v1/dictionary/${path}`);
  const character = (hanzi: string) =>
    get(`characters/${encodeURIComponent(hanzi)}`);
  const clean = async () => {
    await prisma.word.deleteMany({
      where: { OR: [{ hanzi: { contains: CHAR } }, { hanzi: OTHER }] },
    });
    await prisma.character.deleteMany({
      where: { hanzi: { in: [CHAR, OTHER, BARE] } },
    });
    await prisma.radical.deleteMany({ where: { code: RADICAL } });
  };
  const word = async (
    hanzi: string,
    over: {
      tone?: string;
      hsk?: boolean;
      level?: number;
      status?: 'draft' | 'published';
      deletedAt?: Date;
      hanViet?: string;
    } = {},
  ) =>
    (
      await prisma.word.create({
        data: {
          hanzi,
          pinyin: 'm34d',
          pinyinNormalized: 'm34d',
          pinyinTone: over.tone ?? 'shen1',
          status: over.status ?? 'published',
          deletedAt: over.deletedAt,
          hanViet: over.hanViet,
          meanings: {
            create: [
              { meaningOrder: 1, meaningEn: 'x', meaningVi: `nghĩa ${hanzi}` },
            ],
          },
          ...(over.hsk === false
            ? {}
            : {
                wordLevels: { create: { levelId: over.level ?? levelId } },
              }),
        },
        select: { id: true },
      })
    ).id;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: createSafeValidationException,
      }),
    );
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    await clean();
    const level = await prisma.level.upsert({
      where: { code: 'HSK1' },
      update: { status: 'published', deletedAt: null },
      create: {
        code: 'HSK1',
        name: 'HSK 1',
        orderIndex: 1,
        minBand: 1,
        maxBand: 1,
        status: 'published',
        publishedAt: new Date(),
      },
      select: { id: true, name: true },
    });
    levelId = level.id;
    levelName = level.name;
    previousLevels = await prisma.level.findMany({
      where: { code: { in: [...LEVELS] } },
      select: { code: true, status: true, publishedAt: true, deletedAt: true },
    });
    const extra = async (code: string, band: number, published: boolean) => {
      const state = {
        status: published ? ('published' as const) : ('draft' as const),
        publishedAt: published ? new Date() : null,
        deletedAt: null,
      };
      const row = await prisma.level.upsert({
        where: { code },
        update: state,
        create: {
          code,
          name: `HSK ${band}`,
          orderIndex: band,
          minBand: band,
          maxBand: band,
          ...state,
        },
        select: { id: true },
      });
      return row.id;
    };
    higherId = await extra(LEVELS[0], 5, true);
    draftLevelId = await extra(LEVELS[1], 6, false);
    const source = await prisma.dataSource.findUniqueOrThrow({
      where: { code: 'MAKEMEAHANZI_GRAPHICS' },
    });
    const { id: radicalId } = await prisma.radical.create({
      data: { code: RADICAL, ...radical },
    });
    await prisma.character.createMany({
      data: [
        {
          hanzi: CHAR,
          hanViet: 'sân, tân',
          strokeCount: 2,
          strokeData,
          radicalId,
          dataSourceId: source.id,
        },
        { hanzi: BARE },
      ],
    });
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await clean();
        for (const code of LEVELS) {
          const before = previousLevels.find((level) => level.code === code);
          if (before)
            await prisma.level.update({ where: { code }, data: before });
          else await prisma.level.deleteMany({ where: { code } });
        }
      }
    } finally {
      if (app) await app.close();
    }
  });

  it('returns the character, its own words with every reading, and only public HSK words that contain it', async () => {
    const plain = await word(CHAR, { tone: 'shen2', hsk: false });
    const own = await word(CHAR, { tone: 'shen1' });
    const long = await word(`${CHAR}大大`);
    const short = await word(`大${CHAR}`);
    const higher = await word(`小${CHAR}`, { level: higherId });
    await word(CHAR, { tone: 'shen3', status: 'draft' });
    await word(CHAR, { tone: 'shen4', deletedAt: new Date() });
    await word(`${CHAR}级`, { level: draftLevelId });
    await word(`${CHAR}草`, { status: 'draft' });
    await word(`${CHAR}删`, { deletedAt: new Date() });
    await word(`${CHAR}外`, { hsk: false });

    const { data } = (await character(CHAR).expect(200)).body;
    expect(data).toMatchObject({
      hanzi: CHAR,
      hanViet: 'sân, tân',
      strokeCount: 2,
      radical,
      ...strokeData,
      strokeSource: {
        code: 'MAKEMEAHANZI_GRAPHICS',
        license: 'Arphic Public License',
      },
    });
    expect(data.radical).toEqual(radical);
    // The HSK reading first, though it was created later.
    expect(data.entries.map((w: { id: number }) => w.id)).toEqual([own, plain]);
    expect(data.entries[0]).toEqual({
      id: own,
      hanzi: CHAR,
      pinyin: 'm34d',
      pinyinTone: 'shen1',
      meanings: [{ en: 'x', vi: `nghĩa ${CHAR}` }],
      level: levelName,
      audio: null,
    });
    // Lowest Level, then shorter first; drafts, deleted words, non-HSK words and words of a draft Level are out.
    expect(data.words.map((w: { id: number }) => w.id)).toEqual([
      short,
      long,
      higher,
    ]);
    expect(JSON.stringify(data)).not.toMatch(/dataSourceId|radicalId/u);
  });

  it(`lists at most ${CHARACTER_WORDS_LIMIT} words`, async () => {
    for (let i = 0; i < CHARACTER_WORDS_LIMIT + 1; i += 1)
      await word(`${CHAR}${String.fromCodePoint(0x4e00 + i)}长长`);
    const { data } = (await character(CHAR).expect(200)).body;
    expect(data.words).toHaveLength(CHARACTER_WORDS_LIMIT);
  });

  it('gives nulls and empty lists for a character without data, 404 for an unknown one, 400 for anything else', async () => {
    expect((await character(BARE).expect(200)).body.data).toEqual({
      hanzi: BARE,
      hanViet: null,
      strokeCount: null,
      radical: null,
      strokes: null,
      medians: null,
      strokeSource: null,
      entries: [],
      words: [],
    });
    expect((await character('龘').expect(404)).body.error.code).toBe(
      'CHARACTER_NOT_FOUND',
    );
    await character('你好').expect(400);
    await character('abc').expect(400);
    // The strokes route keeps its own path.
    await get('characters/strokes').expect(400);
  });

  it('GET /dictionary/words/:id carries the Hán Việt of the word and the data of each distinct character', async () => {
    const id = await word(`${CHAR}${OTHER}${CHAR}`, {
      hanViet: 'sân diễm sân',
    });
    const { data } = (await get(`words/${id}`).expect(200)).body;
    expect(data.hanViet).toBe('sân diễm sân');
    expect(data.characters).toEqual([
      { hanzi: CHAR, hanViet: 'sân, tân', strokeCount: 2, radical },
      { hanzi: OTHER, hanViet: null, strokeCount: null, radical: null },
    ]);
  });
});

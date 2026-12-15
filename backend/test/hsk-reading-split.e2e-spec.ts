/// <reference types="jest" />

import { Prisma, PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

const migration = (name: string) =>
  readFileSync(
    join(__dirname, '../prisma/migrations', name, 'migration.sql'),
    'utf8',
  );
const SPLIT = migration('20261215100000_hsk2_hsk3_reading_split');
const RENAME = migration('20261214130100_hsk2_9_reading_fix_gf0025')
  .split('\n')
  .filter(
    (line) =>
      line.startsWith('UPDATE "Word" SET "pinyinTone"') &&
      /'(只|背|为)'/u.test(line),
  );

/** Before the GĐ4 migration of this database finished / after it. */
const BEFORE = new Date('2026-01-01T00:00:00Z');
const AFTER = new Date('2099-01-01T00:00:00Z');

class Rollback extends Error {}

/** CONTENT reconcile: GĐ4 renamed the row in place; this migration gives the old reading its own row. */
describe('HSK2–HSK3 reading split (20261215100000) E2E', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    assertDisposableTestDatabase();
    prisma = new PrismaClient();
  });
  afterAll(() => prisma?.$disconnect());

  /** Rolled back at the end: nothing of this reaches the other suites. */
  const inRollback = (run: (tx: Prisma.TransactionClient) => Promise<void>) =>
    expect(
      prisma.$transaction(
        async (tx) => {
          // The fixture skips parents it does not test (media owners, video revisions…).
          await tx.word.deleteMany({
            where: { hanzi: { in: ['只', '背', '为', '倒', '得', '书'] } },
          });
          await run(tx);
          throw new Rollback();
        },
        { timeout: 30_000 },
      ),
    ).rejects.toThrow(Rollback);

  async function level(tx: Prisma.TransactionClient, n: number) {
    return tx.level.upsert({
      where: { code: `HSK${n}` },
      update: {},
      create: {
        name: `HSK${n}`,
        code: `HSK${n}`,
        orderIndex: 800 + n,
        minBand: n,
        maxBand: n,
      },
    });
  }

  async function word(
    tx: Prisma.TransactionClient,
    hanzi: string,
    pinyin: string,
    pinyinTone: string,
    meanings: string[],
    traditional = hanzi,
  ) {
    const { id: levelId } = await level(tx, 2);
    return tx.word.create({
      data: {
        hanzi,
        traditional,
        pinyin,
        pinyinNormalized: pinyin,
        pinyinTone,
        hanViet: `hv-${hanzi}`,
        status: 'published',
        publishedAt: BEFORE,
        createdAt: BEFORE,
        wordLevels: { create: { levelId } },
        meanings: {
          create: meanings.map((meaningEn, i) => ({
            meaningOrder: i + 1,
            meaningEn,
          })),
        },
      },
    });
  }

  const COUNTER =
    'classifier for birds and certain animals, one of a pair, some utensils, vessels etc';

  async function seed(tx: Prisma.TransactionClient) {
    await level(tx, 3);
    const zhi = await word(tx, '只', 'zhi', 'zhi1', [
      COUNTER,
      'only; merely; just',
    ]);
    const bei = await word(tx, '背', 'bei', 'bei1', [
      "to carry on one's back",
      'the back of a body or object',
    ]);
    const wei = await word(tx, '为', 'wei', 'wei2', [
      'to become',
      'because of',
    ]);
    const dao = await word(tx, '倒', 'dao', 'dao3', ['to fall', 'to pour out']);
    const de = await word(tx, '得', 'de', 'de2', ['to obtain']);
    const shu = await word(tx, '书', 'shu', 'shu1', ['book']);
    const user = (n: number) =>
      tx.user.create({
        data: { email: `split-${n}@example.com`, password: 'x' },
      });
    const [old, recent, resaved] = [
      await user(1),
      await user(2),
      await user(3),
    ];
    const { id: levelId } = await level(tx, 2);
    let orderIndex = 900;
    const lesson = (slug: string, createdAt: Date) =>
      tx.lesson.create({
        data: {
          title: slug,
          slug,
          orderIndex: (orderIndex += 1),
          levelId,
          createdAt,
        },
      });
    const lessons = {
      zhiOnly: await lesson('hsk2-textbook-g3-l03-x', BEFORE),
      zhiCounter: await lesson('hsk2-textbook-g3-l18-x', AFTER),
      topicOld: await lesson('split-topic-old', BEFORE),
      topicNew: await lesson('split-topic-new', AFTER),
      bei: await lesson('hsk2-textbook-g5-l04-x', AFTER),
      wei: await lesson('hsk2-textbook-g5-l14-x', AFTER),
    };
    const particle = await lesson('hsk2-textbook-g2-l12-x', AFTER);
    const pour = await lesson('hsk2-textbook-g4-l17-x', AFTER);
    const obtain = await lesson('split-topic-obtain', BEFORE);
    const taught: [{ id: number }, { id: number }][] = [
      [lessons.zhiOnly, zhi],
      [lessons.zhiCounter, zhi],
      [lessons.topicOld, zhi],
      [lessons.topicNew, zhi],
      [lessons.bei, bei],
      [lessons.wei, wei],
      [particle, de],
      [pour, dao],
      [obtain, de],
    ];
    for (const [l, w] of taught)
      await tx.lessonWord.create({ data: { lessonId: l.id, wordId: w.id } });
    const cards: { id: number }[] = [];
    for (const [u, createdAt] of [
      [old, BEFORE],
      [recent, AFTER],
    ] as const) {
      const key = { userId: u.id, wordId: zhi.id, createdAt };
      await tx.userWord.create({ data: key });
      await tx.userWordProgress.create({
        data: { ...key, status: 'learning' },
      });
      cards.push(await tx.reviewCard.create({ data: key }));
    }
    await tx.reviewEvent.create({
      data: {
        cardId: cards[0].id,
        grade: 'good',
        previousState: 'new',
        nextState: 'learning',
        previousDueAt: BEFORE,
        nextDueAt: AFTER,
        previousIntervalDays: 0,
        nextIntervalDays: 1,
        previousEaseFactor: 2.5,
        nextEaseFactor: 2.5,
        idempotencyKey: 'split-1',
        reviewedAt: BEFORE,
      },
    });
    await tx.pronunciationPractice.create({
      data: {
        lessonId: lessons.topicOld.id,
        wordId: zhi.id,
        targetType: 'word',
        targetText: '只',
        pinyin: 'zhī',
        orderIndex: 1,
        createdAt: BEFORE,
      },
    });
    // Saved, unsaved and saved again after the rename: the card is the old one.
    await tx.userWord.create({
      data: { userId: resaved.id, wordId: zhi.id, createdAt: AFTER },
    });
    await tx.reviewCard.create({
      data: { userId: resaved.id, wordId: zhi.id, createdAt: BEFORE },
    });
    const example = { wordId: zhi.id, hanzi: '一只猫', createdAt: BEFORE };
    const counter = await tx.wordMeaning.findFirstOrThrow({
      where: { wordId: zhi.id, meaningEn: COUNTER },
    });
    const only = await tx.wordMeaning.findFirstOrThrow({
      where: { wordId: zhi.id, meaningOrder: 2 },
    });
    await tx.wordExample.createMany({
      data: [
        { ...example, meaningId: counter.id, orderIndex: 1 },
        { ...example, hanzi: '只有', meaningId: only.id, orderIndex: 2 },
        { ...example, hanzi: '两只手', orderIndex: 3 },
      ],
    });
    await tx.wordMeasureWord.create({
      data: { wordId: shu.id, measureWordId: zhi.id },
    });
    await tx.video.create({
      data: {
        title: 'split',
        youtubeVideoId: 'splitsplit1',
        levelId,
        orderIndex: 900,
        words: {
          create: {
            hanzi: '只',
            wordId: zhi.id,
            occurrences: 1,
            orderIndex: 1,
          },
        },
      },
    });
    const media = await tx.media.create({
      data: {
        url: 'split://only.mp3',
        type: 'audio',
        mimeType: 'audio/mpeg',
        processingStatus: 'ready',
        createdAt: BEFORE,
      },
    });
    await tx.word.updateMany({
      where: { id: { in: [zhi.id, bei.id] } },
      data: { audioId: media.id },
    });
    return {
      zhi,
      bei,
      wei,
      dao,
      shu,
      old,
      recent,
      resaved,
      de,
      particle,
      pour,
      obtain,
      lessons,
      cards,
      media,
    };
  }

  const readings = async (tx: Prisma.TransactionClient) =>
    (
      await tx.word.findMany({
        where: { hanzi: { in: ['只', '背', '为', '倒', '得'] } },
        include: {
          wordLevels: { include: { level: true } },
          meanings: { orderBy: { meaningOrder: 'asc' } },
        },
        orderBy: [{ hanzi: 'asc' }, { pinyinTone: 'asc' }],
      })
    ).map((w) => ({
      id: w.id,
      key: `${w.hanzi} ${w.pinyinTone}`,
      traditional: w.traditional,
      levels: w.wordLevels.map((l) => l.level.code).sort(),
      meanings: w.meanings.map((m) => m.meaningEn),
      audioId: w.audioId,
      hanViet: w.hanViet,
      status: w.status,
    }));

  /** Every row that may point at one of the words, as plain data. */
  const references = async (tx: Prisma.TransactionClient) => ({
    lessonWords: await tx.lessonWord.findMany({ orderBy: { id: 'asc' } }),
    userWords: await tx.userWord.findMany({ orderBy: { id: 'asc' } }),
    progresses: await tx.userWordProgress.findMany({ orderBy: { id: 'asc' } }),
    cards: await tx.reviewCard.findMany({ orderBy: { id: 'asc' } }),
    events: (await tx.reviewEvent.findMany({ orderBy: { id: 'asc' } })).map(
      (e) => ({ ...e, id: String(e.id) }),
    ),
    videoWords: await tx.videoWord.findMany({ orderBy: { id: 'asc' } }),
    practices: await tx.pronunciationPractice.findMany({
      orderBy: { id: 'asc' },
    }),
    examples: await tx.wordExample.findMany({ orderBy: { id: 'asc' } }),
    measureWords: await tx.wordMeasureWord.findMany({ orderBy: { id: 'asc' } }),
    meanings: await tx.wordMeaning.findMany({ orderBy: { id: 'asc' } }),
    sources: await tx.wordSource.findMany({ orderBy: { id: 'asc' } }),
  });

  it('gives the old reading its own row and moves what learners saw under it', () =>
    inRollback(async (tx) => {
      const s = await seed(tx);
      expect(RENAME).toHaveLength(3);
      for (const statement of RENAME) await tx.$executeRawUnsafe(statement);
      const before = await references(tx);
      await tx.$executeRawUnsafe(SPLIT);

      const after = await readings(tx);
      const of = (key: string) => after.find((w) => w.key === key)!;
      expect(after.map((w) => w.key).sort()).toEqual(
        [
          '得 de2',
          '得 de5',
          '为 wei2',
          '为 wei4',
          '倒 dao3',
          '倒 dao4',
          '只 zhi1',
          '只 zhi3',
          '背 bei1',
          '背 bei4',
        ].sort(),
      );
      // The old row keeps its id and its HSK2 level; the new one is HSK3.
      expect(of('只 zhi3').id).toBe(s.zhi.id);
      expect(of('只 zhi3').levels).toEqual(['HSK2']);
      expect(of('只 zhi1')).toMatchObject({
        traditional: '隻',
        levels: ['HSK3'],
        hanViet: 'hv-只',
        status: 'published',
        audioId: s.media.id,
      });
      expect(of('只 zhi1').meanings).toEqual([COUNTER]);
      expect(of('只 zhi3').meanings).toEqual(['only; merely; just']);
      expect(of('背 bei1').meanings[0]).toBe("to carry on one's back");
      expect(of('背 bei4').meanings).toEqual(['the back of a body or object']);
      expect(of('倒 dao4').levels).toEqual(['HSK2']);
      // The audio reads the old sound; 只.mp3 is the textbook file of both readings.
      expect(of('背 bei1').audioId).toBe(s.media.id);
      expect(of('背 bei4').audioId).toBeNull();
      expect(of('只 zhi3').audioId).toBe(s.media.id);

      const zhi1 = of('只 zhi1').id;
      const refs = await references(tx);
      const lessonWord = (lesson: { id: number }) =>
        refs.lessonWords.find((row) => row.lessonId === lesson.id)?.wordId;
      expect(lessonWord(s.lessons.zhiOnly)).toBe(s.zhi.id); // teaches zhǐ
      expect(lessonWord(s.lessons.zhiCounter)).toBe(zhi1); // teaches zhī
      expect(lessonWord(s.lessons.topicOld)).toBe(zhi1);
      expect(lessonWord(s.lessons.topicNew)).toBe(s.zhi.id);
      expect(lessonWord(s.lessons.bei)).toBe(of('背 bei1').id);
      expect(lessonWord(s.lessons.wei)).toBe(of('为 wei2').id);
      expect(lessonWord(s.particle)).toBe(of('得 de5').id);
      expect(lessonWord(s.pour)).toBe(of('倒 dao4').id);
      expect(lessonWord(s.obtain)).toBe(s.de.id); // 得 was never renamed
      // A saved word and its card stay together.
      for (const rows of [refs.userWords, refs.cards])
        expect(rows.find((x) => x.userId === s.resaved.id)?.wordId).toBe(
          s.zhi.id,
        );
      for (const rows of [refs.userWords, refs.progresses, refs.cards]) {
        const at = (u: { id: number }) =>
          rows.find((row) => row.userId === u.id)?.wordId;
        expect(at(s.old)).toBe(zhi1);
        expect(at(s.recent)).toBe(s.zhi.id);
      }
      expect(refs.practices.find((p) => p.targetText === '只')?.wordId).toBe(
        zhi1,
      );
      expect(
        refs.examples
          .filter((e) => [zhi1, s.zhi.id].includes(e.wordId))
          .map((e) => [e.hanzi, e.wordId]),
      ).toEqual([
        ['一只猫', zhi1],
        ['只有', s.zhi.id],
        ['两只手', zhi1],
      ]);
      // The classifier is always zhī (隻).
      expect(
        refs.measureWords.find((m) => m.wordId === s.shu.id)?.measureWordId,
      ).toBe(zhi1);
      // ADR-001: the review history is unchanged and still belongs to the same card.
      expect(refs.events).toEqual(before.events);
      // VideoWord mirrors an immutable VideoRevision and only links the character.
      expect(refs.videoWords).toEqual(before.videoWords);
      expect(refs.videoWords.map((v) => v.wordId)).toContain(s.zhi.id);
      expect(refs.cards.find((c) => c.id === s.cards[0].id)?.wordId).toBe(zhi1);
    }));

  it('changes nothing the second time', () =>
    inRollback(async (tx) => {
      await seed(tx);
      for (const statement of RENAME) await tx.$executeRawUnsafe(statement);
      await tx.$executeRawUnsafe(SPLIT);
      const once = [await readings(tx), await references(tx)];
      await tx.$executeRawUnsafe(SPLIT);
      expect([await readings(tx), await references(tx)]).toEqual(once);
    }));

  it('takes over a row an admin already made, without breaking unique keys', () =>
    inRollback(async (tx) => {
      const s = await seed(tx);
      for (const statement of RENAME) await tx.$executeRawUnsafe(statement);
      const draft = await tx.word.create({
        data: {
          hanzi: '只',
          pinyin: 'zhi',
          pinyinNormalized: 'zhi',
          pinyinTone: 'zhi1',
          meanings: {
            create: [
              { meaningOrder: 1, meaningVi: 'con, chiếc', meaningEn: COUNTER },
              { meaningOrder: 2, meaningEn: COUNTER },
            ],
          },
          // Same orderIndex as the examples that follow the moved meanings.
          examples: {
            create: [
              { hanzi: '一只狗', orderIndex: 1 },
              { hanzi: '三只鸟', orderIndex: 3 },
            ],
          },
        },
        include: { meanings: { orderBy: { meaningOrder: 'asc' } } },
      });
      const own = await tx.wordExample.create({
        data: {
          wordId: draft.id,
          meaningId: draft.meanings[1].id,
          hanzi: '四只鱼',
          orderIndex: 4,
        },
      });
      // The dictionary copy on the old row has a source; the admin's has none.
      const source = await tx.dataSource.findFirstOrThrow();
      await tx.wordMeaning.updateMany({
        where: { wordId: s.zhi.id },
        data: { dataSourceId: source.id },
      });
      const before = await references(tx);
      await tx.userWord.create({
        data: { userId: s.old.id, wordId: draft.id },
      });
      await tx.$executeRawUnsafe(SPLIT);
      const once = [await readings(tx), await references(tx)];
      const zhi1 = (await readings(tx)).filter((w) => w.key === '只 zhi1');
      expect(zhi1).toEqual([
        expect.objectContaining({
          id: draft.id,
          status: 'published',
          levels: ['HSK3'],
          meanings: [null, COUNTER],
          audioId: s.media.id,
        }),
      ]);
      const refs = await references(tx);
      expect(
        refs.lessonWords.find((x) => x.lessonId === s.lessons.zhiCounter.id)
          ?.wordId,
      ).toBe(draft.id);
      // Every example survives on the row that says its reading, each at its own place.
      const examples = refs.examples.filter((e) => e.wordId === draft.id);
      expect(examples.map((e) => e.hanzi).sort()).toEqual(
        ['一只狗', '一只猫', '三只鸟', '两只手', '四只鱼'].sort(),
      );
      expect(new Set(examples.map((e) => e.orderIndex)).size).toBe(5);
      // One English copy, the sourced one: the CMS deletes unsourced meanings on
      // publish, which an attached example would block. The Vietnamese text stays.
      const kept = refs.meanings
        .filter((m) => m.wordId === draft.id)
        .sort((x, y) => x.meaningOrder - y.meaningOrder);
      expect(kept.map((m) => [m.meaningVi, m.meaningEn])).toEqual([
        ['con, chiếc', null],
        [null, COUNTER],
      ]);
      expect(kept[1].dataSourceId).toBe(source.id);
      for (const id of [own.id, examples.find((e) => e.hanzi === '一只猫')?.id])
        expect(examples.find((e) => e.id === id)?.meaningId).toBe(kept[1].id);
      expect(examples.find((e) => e.hanzi === '一只狗')?.orderIndex).toBe(1);
      expect(refs.events).toEqual(before.events);
      // This learner already had both: nothing is lost or merged.
      expect(
        refs.userWords
          .filter((x) => x.userId === s.old.id)
          .map((x) => x.wordId)
          .sort((a, b) => a - b),
      ).toEqual([s.zhi.id, draft.id].sort((a, b) => a - b));
      await tx.$executeRawUnsafe(SPLIT);
      expect([await readings(tx), await references(tx)]).toEqual(once);
    }));

  it('never hides a published second row because the old one is archived', () =>
    inRollback(async (tx) => {
      const de = await word(tx, '得', 'de', 'de2', ['to obtain']);
      await tx.word.update({
        where: { id: de.id },
        data: { status: 'archived', deletedAt: AFTER },
      });
      const particle = await tx.word.create({
        data: {
          hanzi: '得',
          pinyin: 'de',
          pinyinNormalized: 'de',
          pinyinTone: 'de5',
          status: 'published',
        },
      });
      await tx.$executeRawUnsafe(SPLIT);
      expect(
        await tx.word.findUniqueOrThrow({ where: { id: particle.id } }),
      ).toMatchObject({ status: 'published', deletedAt: null });
    }));

  it('keeps every learner row when the words were seeded after the rename', () =>
    inRollback(async (tx) => {
      // A fresh database: nobody ever saw zhī on this row.
      const zhi = await word(tx, '只', 'zhi', 'zhi3', ['only; merely; just']);
      const user = await tx.user.create({
        data: { email: 'split-9@example.com', password: 'x' },
      });
      await tx.userWord.create({
        data: { userId: user.id, wordId: zhi.id, createdAt: AFTER },
      });
      await tx.$executeRawUnsafe(SPLIT);
      expect(
        await tx.userWord.findFirstOrThrow({ where: { userId: user.id } }),
      ).toMatchObject({ wordId: zhi.id });
      const zhi1 = (await readings(tx)).find((w) => w.key === '只 zhi1');
      expect(zhi1?.meanings).toEqual([COUNTER]);
    }));

  it('does nothing without the dictionary words', () =>
    inRollback(async (tx) => {
      await tx.$executeRawUnsafe(SPLIT);
      expect(await readings(tx)).toEqual([]);
    }));
});

/// <reference types="jest" />

import { type Prisma, PrismaClient } from '@prisma/client';

import {
  draftGeminiMeaningBatch,
  geminiDraftBatchId,
  type MeaningDraftRequest,
  selectWordsWithoutVietnamese,
} from '../src/modules/content-hsk1/gemini-meaning-draft';
import {
  importMeaningBatch,
  rollbackMeaningBatch,
} from '../src/modules/content-hsk1/import-meaning-batch';
import { meaningBatchContentSha256 } from '../src/modules/content-hsk1/meaning-batch';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

class Rollback extends Error {}

/** Stands in for rag-api: no network in tests. */
const fakeRag: MeaningDraftRequest = (words) =>
  Promise.resolve({
    items: words.map((word, index) => ({
      index,
      hanzi: word.hanzi,
      partOfSpeech: 'danh từ',
      meaningVi: `nghĩa máy của ${word.hanzi}`,
    })),
    dropped: 0,
    missing: 0,
    usage: { attempts: 1, inputTokens: 100, outputTokens: 40 },
  });

/** M1.2c (Q567): chọn từ, lô Gemini đi qua workflow duyệt/nạp/gỡ của M1.2a. */
describe('Gemini meaning draft batch E2E', () => {
  let prisma: PrismaClient;
  beforeAll(() => {
    assertDisposableTestDatabase();
    prisma = new PrismaClient();
  });
  afterAll(() => prisma?.$disconnect());

  const level = (tx: Prisma.TransactionClient, code: 'HSK1' | 'HSK2') =>
    tx.level.upsert({
      where: { code },
      update: {},
      create: {
        name: code,
        code,
        orderIndex: code === 'HSK1' ? 811 : 812,
        minBand: code === 'HSK1' ? 1 : 2,
        maxBand: code === 'HSK1' ? 1 : 2,
      },
    });

  it('picks HSK words without Vietnamese, then imports only an approved batch and rolls it back', () =>
    expect(
      prisma.$transaction(
        async (tx) => {
          const hsk1 = await level(tx, 'HSK1');
          const hsk2 = await level(tx, 'HSK2');
          const ours = ['甲测', '乙测', '丙测', '丁测', '戊测', '己测'];
          await tx.word.deleteMany({ where: { hanzi: { in: ours } } });
          const word = (
            hanzi: string,
            levelId: number | null,
            extra: Partial<Prisma.WordCreateInput> = {},
            meanings: { meaningEn?: string; meaningVi?: string }[] = [
              { meaningEn: `english ${hanzi}` },
            ],
          ) =>
            tx.word.create({
              data: {
                hanzi,
                pinyin: 'ce',
                pinyinNormalized: 'ce',
                pinyinTone: 'ce4',
                status: 'published',
                ...extra,
                ...(levelId === null
                  ? {}
                  : { wordLevels: { create: { levelId } } }),
                meanings: {
                  create: meanings.map((m, i) => ({
                    meaningOrder: i + 1,
                    ...m,
                  })),
                },
              },
            });
          // Created first (smaller id) but on the higher level.
          await word('甲测', hsk2.id, {}, [
            { meaningEn: 'first' },
            { meaningEn: 'one' },
          ]);
          await word('乙测', hsk1.id);
          await word('丙测', hsk1.id, {}, [
            { meaningEn: 'third' },
            { meaningVi: 'đã có nghĩa' },
          ]);
          await word('丁测', hsk1.id, { status: 'draft' });
          await word('戊测', hsk1.id, { deletedAt: new Date() });
          await word('己测', null);

          const pick = async () =>
            (await selectWordsWithoutVietnamese(tx, 500)).filter((w) =>
              ours.includes(w.hanzi),
            );
          const lowFirst = hsk1.orderIndex < hsk2.orderIndex;
          const expected = [
            {
              hanzi: '乙测',
              pinyinTone: 'ce4',
              level: 'HSK1',
              meaningEn: 'english 乙测',
            },
            {
              hanzi: '甲测',
              pinyinTone: 'ce4',
              level: 'HSK2',
              meaningEn: 'first; one',
            },
          ];
          expect(await pick()).toEqual(
            lowFirst ? expected : expected.reverse(),
          );

          const { batch } = await draftGeminiMeaningBatch({
            words: await pick(),
            batchId: geminiDraftBatchId('2026-12-22', 99),
            request: fakeRag,
            save: () => undefined,
            log: () => undefined,
            sleep: () => Promise.resolve(),
          });
          const options = {
            fileName: 'gemini-vi-20261222-99.json',
            dryRun: false,
          };
          const viMeanings = () =>
            tx.wordMeaning.findMany({
              where: {
                word: { hanzi: { in: ours } },
                meaningVi: { startsWith: 'nghĩa máy' },
              },
              select: {
                meaningVi: true,
                partOfSpeech: true,
                dataSource: { select: { code: true } },
              },
              orderBy: { meaningVi: 'asc' },
            });

          // Not reviewed: refused, nothing reaches learners.
          await expect(
            importMeaningBatch(tx, batch, null, options),
          ).rejects.toThrow('chưa được duyệt');
          expect(await viMeanings()).toEqual([]);

          batch.review = {
            status: 'approved',
            reviewer: 'Người duyệt',
            reviewedAt: '2026-12-22',
            contentSha256: meaningBatchContentSha256(batch),
            notes: [],
          };
          expect(
            await importMeaningBatch(tx, batch, null, options),
          ).toMatchObject({
            dataSourceCode: 'GEMINI_VI_DRAFT_20261222_99',
            meaningsToCreate: 2,
            examplesToCreate: 0,
          });
          const source = { code: 'GEMINI_VI_DRAFT_20261222_99' };
          expect(await viMeanings()).toEqual([
            {
              meaningVi: 'nghĩa máy của 乙测',
              partOfSpeech: 'danh từ',
              dataSource: source,
            },
            {
              meaningVi: 'nghĩa máy của 甲测',
              partOfSpeech: 'danh từ',
              dataSource: source,
            },
          ]);
          // The next run skips them; a rerun of the same batch adds nothing.
          expect(await pick()).toEqual([]);
          expect(
            await importMeaningBatch(tx, batch, null, options),
          ).toMatchObject({
            meaningsToCreate: 0,
            meaningsExisting: 2,
          });

          expect(
            await rollbackMeaningBatch(tx, source.code, { dryRun: false }),
          ).toEqual({ examples: 0, meanings: 2 });
          expect(await viMeanings()).toEqual([]);
          expect(await pick()).toHaveLength(2);
          // The CC-CEDICT and hand-written rows stay.
          expect(
            await tx.wordMeaning.count({
              where: { word: { hanzi: { in: ours } } },
            }),
          ).toBe(8);

          // A Vietnamese meaning from another source landed meanwhile: the
          // whole batch is refused, nothing of it is loaded.
          const yi = await tx.word.findFirstOrThrow({
            where: { hanzi: '乙测' },
          });
          await tx.wordMeaning.create({
            data: {
              wordId: yi.id,
              meaningOrder: 9,
              meaningVi: 'nghĩa biên soạn',
            },
          });
          await expect(
            importMeaningBatch(tx, batch, null, options),
          ).rejects.toThrow(
            '(乙测, ce4) đã có nghĩa tiếng Việt của nguồn khác',
          );
          expect(await viMeanings()).toEqual([]);
          throw new Rollback();
        },
        { timeout: 30_000 },
      ),
    ).rejects.toThrow(Rollback));
});

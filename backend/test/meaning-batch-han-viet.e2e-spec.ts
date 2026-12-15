/// <reference types="jest" />

import { PrismaClient } from '@prisma/client';

import {
  importMeaningBatch,
  rollbackMeaningBatch,
} from '../src/modules/content-hsk1/import-meaning-batch';
import {
  buildMeaningLexicon,
  type MeaningBatch,
  meaningBatchContentSha256,
} from '../src/modules/content-hsk1/meaning-batch';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

class Rollback extends Error {}

/** GĐ8 M5.4: âm Hán Việt nhập qua CMS không bị lệnh nạp nội dung ghi đè. */
describe('meaning batch import keeps the Word row (hanViet) E2E', () => {
  let prisma: PrismaClient;
  beforeAll(() => {
    assertDisposableTestDatabase();
    prisma = new PrismaClient();
  });
  afterAll(() => prisma?.$disconnect());

  it('adds and removes an HSK2 meaning without touching the word an admin edited', () =>
    expect(
      prisma.$transaction(
        async (tx) => {
          const level = await tx.level.upsert({
            where: { code: 'HSK2' },
            update: {},
            create: {
              name: 'HSK2',
              code: 'HSK2',
              orderIndex: 802,
              minBand: 2,
              maxBand: 2,
            },
          });
          await tx.word.deleteMany({ where: { hanzi: '旅行' } });
          const word = await tx.word.create({
            data: {
              hanzi: '旅行',
              pinyin: 'lu: xing',
              pinyinNormalized: 'lu: xing',
              pinyinTone: 'lu:3 xing2',
              hanViet: 'lữ hành (biên tập viên)',
              status: 'published',
              wordLevels: { create: { levelId: level.id } },
            },
          });
          const batch: MeaningBatch = {
            schemaVersion: 1,
            batchId: 'hsk2-vi-99',
            lessons: [],
            dataSource: {
              code: 'HSK30_VI_HSK2_B99',
              name: 'Lô thử',
              version: '1',
              license: 'test',
              attribution: 'test',
              notes: 'test',
            },
            review: {
              status: 'approved',
              reviewer: 'Người duyệt',
              reviewedAt: '2026-12-15',
              contentSha256: null,
              notes: [],
            },
            properNames: [],
            entries: [
              {
                hanzi: '旅行',
                pinyin: 'lǚxíng',
                partOfSpeech: 'động từ',
                meaningVi: 'du lịch',
                examples: [
                  {
                    hanzi: '旅行。',
                    pinyin: 'Lǚxíng.',
                    translationVi: 'Du lịch.',
                  },
                ],
              },
            ],
          };
          batch.review.contentSha256 = meaningBatchContentSha256(batch);
          const lexicon = buildMeaningLexicon(
            [
              {
                hanzi: '旅行',
                pinyin: 'lu: xing',
                pinyin_tone: 'lu:3 xing2',
                level: 'HSK2',
              },
            ],
            'HSK2',
          );
          expect(
            await importMeaningBatch(tx, batch, lexicon, {
              fileName: 'batch-99.json',
              dryRun: false,
            }),
          ).toMatchObject({ meaningsToCreate: 1, examplesToCreate: 1 });
          const read = () =>
            tx.word.findUniqueOrThrow({ where: { id: word.id } });
          expect(await read()).toEqual(word);
          await rollbackMeaningBatch(tx, batch.dataSource.code, {
            dryRun: false,
          });
          expect(await read()).toEqual(word);
          throw new Rollback();
        },
        { timeout: 30_000 },
      ),
    ).rejects.toThrow(Rollback));
});

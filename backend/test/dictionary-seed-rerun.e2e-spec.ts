/// <reference types="jest" />

import { PrismaClient } from '@prisma/client';

import { seedDictionary } from '../scripts/dictionary/seed';
import { createDraftWords } from '../src/modules/content-pilot/import-textbook-content';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

class Rollback extends Error {}

/** TN.1: `seed:dictionary` run again after the textbook import. */
describe('seed:dictionary rerun (TN.1) E2E', () => {
  let prisma: PrismaClient;
  beforeAll(() => {
    assertDisposableTestDatabase();
    prisma = new PrismaClient();
  });
  afterAll(() => prisma?.$disconnect());

  it('leaves the source of textbook words alone', () =>
    expect(
      prisma.$transaction(
        async (tx) => {
          // The seed matches levels by name; other suites name theirs freely.
          for (const level of await tx.level.findMany())
            await tx.level.update({
              where: { id: level.id },
              data: {
                name: level.code === 'HSK7_9' ? 'HSK7-9' : level.code,
                orderIndex: 10_000 + level.id,
              },
            });
          await tx.word.deleteMany({
            where: { hanzi: { in: ['𠀀甲', '𠀀乙'] } },
          });
          const words = [
            {
              hanzi: '𠀀甲',
              traditional: '𠀀甲',
              pinyin: 'ce shi',
              pinyin_tone: 'ce4 shi4',
              is_pure: true,
              meaning_en: ['test', 'exam'],
              level: 'HSK1',
            },
          ];
          const sourcesOf = async (hanzi: string) =>
            (
              await tx.wordSource.findMany({
                where: { word: { hanzi } },
                include: { dataSource: true },
              })
            ).map((s) => [s.dataSource.code, s.sourceKey, s.isPrimary]);
          const log = () => undefined;
          await seedDictionary(tx, words, log);
          const textbook = await tx.dataSource.findUniqueOrThrow({
            where: { code: 'HSK20_TEXTBOOK_PO_V1' },
          });
          await createDraftWords(
            tx,
            [
              {
                hanzi: '𠀀乙',
                pinyin: 'shìjuàn',
                meaningVi: 'bài thi',
                partOfSpeech: 'Danh từ',
                audioRef: null,
                topicKey: 'vocabulary',
              },
            ],
            [0],
            textbook.id,
          );
          const own = [['HSK20_TEXTBOOK_PO_V1', '𠀀乙:shìjuàn', true]];
          expect(await sourcesOf('𠀀乙')).toEqual(own);
          // A migration moved the first meaning to another row and left a gap.
          await tx.wordMeaning.deleteMany({
            where: { word: { hanzi: '𠀀甲' }, meaningEn: 'test' },
          });
          await seedDictionary(
            tx,
            [{ ...words[0], meaning_en: ['exam'] }],
            log,
          );
          expect(
            await tx.wordMeaning.findMany({
              where: { word: { hanzi: '𠀀甲' } },
              select: { meaningEn: true },
            }),
          ).toEqual([{ meaningEn: 'exam' }]);
          expect(await sourcesOf('𠀀乙')).toEqual(own);
          expect(await sourcesOf('𠀀甲')).toEqual([
            ['CC_CEDICT_2026_05_04', '𠀀甲:ce shi', true],
          ]);
          throw new Rollback();
        },
        { timeout: 60_000 },
      ),
    ).rejects.toThrow(Rollback));
});

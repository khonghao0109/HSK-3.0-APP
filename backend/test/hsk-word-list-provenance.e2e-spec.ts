/// <reference types="jest" />

import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

const BACKEND = join(__dirname, '..');
const migration = (name: string) =>
  readFileSync(
    join(BACKEND, 'prisma/migrations', name, 'migration.sql'),
    'utf8',
  );

/** GĐ4-CLOSE M1.1 (Q180): hai migration dữ liệu, chạy trên PostgreSQL thật. */
describe('HSK word list provenance and HSK2–9 readings (M1.1) E2E', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    assertDisposableTestDatabase();
    prisma = new PrismaClient();
  });
  afterAll(() => prisma?.$disconnect());

  it('fills license, attribution, pinned reference and the checked file hash of all seven lists', async () => {
    const rows = await prisma.dataSource.findMany({
      where: { code: { startsWith: 'HSK_WORD_LIST_' } },
      orderBy: { code: 'asc' },
    });
    expect(rows.map((row) => row.code)).toEqual(
      ['1', '2', '3', '4', '5', '6', '7_9'].map((n) => `HSK_WORD_LIST_HSK${n}`),
    );
    for (const row of rows) {
      const file = `gf0025-hsk${row.code.split('HSK').pop()!.replace('_', '-')}.csv`;
      const sha256 = createHash('sha256')
        .update(readFileSync(join(BACKEND, 'scripts/dictionary/raw', file)))
        .digest('hex');
      expect(row.license).toBe(
        'GF0025-2021 national standard; digitisation ivankra/hsk30 MIT',
      );
      expect(row.attribution).toContain('GF0025-2021');
      expect(row.referenceUrl).toContain(
        '4ff9e3915ce87baaecd7ebe263085573a4ea3192/hsk30.csv',
      );
      expect(row.notes).not.toContain('must be verified');
      expect(row.notes).toContain(`${file}, sha256 ${sha256}`);
      expect(row.contentHash).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  it('moves old readings to the GF0025 ones, twice without further change, and leaves edited rows alone', async () => {
    const statements = migration('20261214130100_hsk2_9_reading_fix_gf0025')
      .split('\n')
      .filter(
        (line) => /'(圈|表示|示|只|审)'/u.test(line) && !line.startsWith('--'),
      );
    expect(statements.length).toBeGreaterThanOrEqual(7);

    class Rollback extends Error {}
    await expect(
      prisma.$transaction(async (tx) => {
        // Rolled back at the end: nothing of this reaches the other suites.
        const before: [string, string, string, string | null][] = [
          ['圈', 'quan', 'quan1', 'HSK4'],
          ['圈', 'juan', 'juan1', 'HSK4'],
          ['表示', 'biao shi', 'biao3 shi4', null],
          ['示', 'shi', 'shi4', 'HSK2'],
          ['只', 'zhi', 'zhi9', 'HSK2'], // edited by hand: the guard does not match
          ['审', 'shen', 'shen3', null],
        ];
        const levelIds = new Map<string, number>();
        for (const [code, minBand, maxBand] of [
          ['HSK2', 2, 2],
          ['HSK4', 4, 4],
          ['HSK7_9', 7, 9],
        ] as const) {
          const level = await tx.level.upsert({
            where: { code },
            update: {},
            create: {
              name: code,
              code,
              orderIndex: 800 + minBand,
              minBand,
              maxBand,
            },
          });
          levelIds.set(code, level.id);
        }
        await tx.word.deleteMany({
          where: { hanzi: { in: before.map(([hanzi]) => hanzi) } },
        });
        for (const [hanzi, pinyin, pinyinTone, level] of before) {
          await tx.word.create({
            data: {
              hanzi,
              pinyin,
              pinyinNormalized: pinyin,
              pinyinTone,
              ...(level
                ? { wordLevels: { create: { levelId: levelIds.get(level)! } } }
                : {}),
            },
          });
        }
        const read = async () =>
          (
            await tx.word.findMany({
              where: { hanzi: { in: before.map(([hanzi]) => hanzi) } },
              include: {
                wordLevels: { include: { level: true, dataSource: true } },
              },
              orderBy: { id: 'asc' },
            })
          ).map((word) => [
            word.hanzi,
            word.pinyinTone,
            ...word.wordLevels.map((link) => link.level.code),
          ]);
        const expected = [
          ['圈', 'quan1', 'HSK4'],
          ['圈', 'juan4', 'HSK7_9'],
          ['表示', 'biao3 shi4', 'HSK2'],
          ['示', 'shi4'],
          ['只', 'zhi9', 'HSK2'],
          ['审', 'shen3', 'HSK7_9'],
        ];
        for (let run = 0; run < 2; run += 1) {
          for (const statement of statements) {
            await tx.$executeRawUnsafe(statement);
          }
          expect(await read()).toEqual(expected);
        }
        const linked = await tx.wordLevel.findFirstOrThrow({
          where: { word: { hanzi: '审' } },
          include: { dataSource: true },
        });
        expect(linked.dataSource?.code).toBe('HSK_WORD_LIST_HSK7_9');
        throw new Rollback();
      }),
    ).rejects.toThrow(Rollback);
  });
});

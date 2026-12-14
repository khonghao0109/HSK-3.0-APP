import { Prisma, type PrismaClient } from '@prisma/client';

import { composeWordHanViet } from './han-viet';
import type { RadicalRow, UnihanCharacterRow } from './unihan-subset';

export const UNIHAN_SOURCE_CODE = 'UNIHAN';
const WORD_BATCH = 1_000;

export type HanziInfo = {
  radicals: readonly RadicalRow[];
  characters: readonly UnihanCharacterRow[];
  /** Approved names by radical code. */
  radicalNames: ReadonlyMap<string, readonly string[]>;
  /** Approved readings by character. */
  readings: ReadonlyMap<string, readonly string[]>;
};

type Counts = { created: number; updated: number; unchanged: number };
export type HanziInfoImportResult = {
  radicals: Counts;
  characters: Counts & { withHanViet: number };
  words: {
    changed: number;
    withHanViet: number;
    hskWithHanViet: number;
    keptFromCms: number;
  };
};

/**
 * M3.4d: writes `Radical`, `Character.radicalId`, `Character.hanViet` and `Word.hanViet`. Idempotent; leaves strokes,
 * pinyin and the data source of a character alone. `Word.hanViet` follows the approved lots, so a word whose character
 * gets a second reading goes back to null; a word whose reading was entered in the CMS (M5.4) keeps it.
 */
export async function importHanziInfo(
  prisma: PrismaClient,
  info: HanziInfo,
): Promise<HanziInfoImportResult> {
  const source = await prisma.dataSource.findUnique({
    where: { code: UNIHAN_SOURCE_CODE },
    select: { id: true },
  });
  if (!source)
    throw new Error(`Thiếu DataSource ${UNIHAN_SOURCE_CODE} (chạy migrate)`);

  const radicals: Counts = { created: 0, updated: 0, unchanged: 0 };
  const radicalIds = new Map<string, number>();
  const knownRadicals = new Map(
    (await prisma.radical.findMany()).map((row) => [row.code, row]),
  );
  for (const { code, hanzi, strokeCount } of info.radicals) {
    const data = {
      hanzi,
      strokeCount,
      hanViet: info.radicalNames.get(code)?.[0] ?? null,
      dataSourceId: source.id,
    };
    let row = knownRadicals.get(code);
    if (!row) {
      row = await prisma.radical.create({ data: { code, ...data } });
      radicals.created += 1;
    } else if (
      row.hanzi !== data.hanzi ||
      row.strokeCount !== data.strokeCount ||
      row.hanViet !== data.hanViet ||
      row.dataSourceId !== data.dataSourceId
    ) {
      await prisma.radical.update({ where: { code }, data });
      radicals.updated += 1;
    } else radicals.unchanged += 1;
    radicalIds.set(code, row.id);
  }

  const characters = { created: 0, updated: 0, unchanged: 0, withHanViet: 0 };
  const knownCharacters = new Map(
    (
      await prisma.character.findMany({
        where: { hanzi: { in: info.characters.map((row) => row.hanzi) } },
        select: { hanzi: true, hanViet: true, radicalId: true },
      })
    ).map((row) => [row.hanzi, row]),
  );
  for (const { hanzi, radicalCode } of info.characters) {
    const data = {
      radicalId: radicalIds.get(radicalCode) ?? null,
      hanViet: info.readings.get(hanzi)?.join(', ') || null,
    };
    if (data.hanViet) characters.withHanViet += 1;
    const current = knownCharacters.get(hanzi);
    if (!current) {
      await prisma.character.create({ data: { hanzi, ...data } });
      characters.created += 1;
    } else if (
      current.radicalId !== data.radicalId ||
      current.hanViet !== data.hanViet
    ) {
      await prisma.character.update({ where: { hanzi }, data });
      characters.updated += 1;
    } else characters.unchanged += 1;
  }

  return {
    radicals,
    characters,
    words: await syncWords(prisma, info),
  };
}

async function syncWords(
  prisma: PrismaClient,
  { readings, characters }: HanziInfo,
): Promise<HanziInfoImportResult['words']> {
  const known = new Set(characters.map((row) => row.hanzi));
  const words = await prisma.word.findMany({
    select: {
      id: true,
      hanzi: true,
      hanViet: true,
      wordLevels: { select: { id: true }, take: 1 },
    },
  });
  const fromCms = new Set(
    (
      await prisma.$queryRaw<{ entityId: number }[]>(Prisma.sql`
        SELECT DISTINCT "entityId" FROM "ContentRevision"
        WHERE "entityType" = 'word' AND snapshot->>'hanViet' IS NOT NULL`)
    ).map((row) => row.entityId),
  );
  const changes: { id: number; hanViet: string | null }[] = [];
  let keptFromCms = 0;
  let withHanViet = 0;
  let hskWithHanViet = 0;
  for (const word of words) {
    // Nothing is known about any of its characters: not this import's word.
    if (![...word.hanzi].some((char) => known.has(char))) continue;
    const kept = fromCms.has(word.id);
    if (kept) keptFromCms += 1;
    const hanViet = kept
      ? word.hanViet
      : composeWordHanViet(word.hanzi, readings);
    if (hanViet) {
      withHanViet += 1;
      if (word.wordLevels.length > 0) hskWithHanViet += 1;
    }
    if (hanViet !== word.hanViet) changes.push({ id: word.id, hanViet });
  }
  for (let i = 0; i < changes.length; i += WORD_BATCH) {
    const batch = changes.slice(i, i + WORD_BATCH);
    await prisma.$executeRaw(Prisma.sql`
      UPDATE "Word" w SET "hanViet" = v."hanViet", "updatedAt" = CURRENT_TIMESTAMP
      FROM unnest(${batch.map((row) => row.id)}::int[], ${batch.map((row) => row.hanViet)}::text[]) AS v("id", "hanViet")
      WHERE w."id" = v."id"`);
  }
  return { changed: changes.length, withHanViet, hskWithHanViet, keptFromCms };
}

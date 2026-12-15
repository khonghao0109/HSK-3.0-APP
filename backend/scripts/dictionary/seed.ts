import { type Prisma, PrismaClient } from '@prisma/client';
import * as fs from 'fs';
import * as path from 'path';
import { normalizeMeaning } from '../../src/common/utils/normalize-meaning';
import { normalizePinyin } from '../../src/common/utils/normalize-pinyin';

type FinalWord = {
  hanzi: string;
  pinyin: string;
  pinyin_tone?: string;
  traditional?: string;
  is_pure: boolean;
  meaning_en: string[];
  level: string | null;
};

const BATCH_SIZE = 1000;
const inputPath = path.join(__dirname, 'parsed/final_words.json');

const LEVELS = [
  { name: 'HSK1', code: 'HSK1', minBand: 1, maxBand: 1 },
  { name: 'HSK2', code: 'HSK2', minBand: 2, maxBand: 2 },
  { name: 'HSK3', code: 'HSK3', minBand: 3, maxBand: 3 },
  { name: 'HSK4', code: 'HSK4', minBand: 4, maxBand: 4 },
  { name: 'HSK5', code: 'HSK5', minBand: 5, maxBand: 5 },
  { name: 'HSK6', code: 'HSK6', minBand: 6, maxBand: 6 },
  { name: 'HSK7-9', code: 'HSK7_9', minBand: 7, maxBand: 9 },
] as const;

export async function seedDictionary(
  prisma: PrismaClient | Prisma.TransactionClient,
  words: readonly FinalWord[],
  log: (line: string) => void = (line) => console.log(line),
): Promise<void> {
  log('🚀 Start seeding...');

  // =========================
  // 1. SEED LEVEL
  // =========================
  const levelMap = new Map<string, number>();
  const levelSourceMap = new Map<string, number>();

  for (const [index, levelDefinition] of LEVELS.entries()) {
    const dataSource = await prisma.dataSource.findUnique({
      where: { code: `HSK_WORD_LIST_${levelDefinition.code}` },
      select: { id: true },
    });
    const level = await prisma.level.upsert({
      where: { name: levelDefinition.name },
      update: {
        code: levelDefinition.code,
        minBand: levelDefinition.minBand,
        maxBand: levelDefinition.maxBand,
        curriculumVersion: 'HSK_3_0',
        dataSourceId: dataSource?.id,
      },
      create: {
        ...levelDefinition,
        orderIndex: index + 1,
        curriculumVersion: 'HSK_3_0',
        status: 'published',
        publishedAt: new Date(),
        dataSourceId: dataSource?.id,
      },
    });
    levelMap.set(levelDefinition.name, level.id);
    if (dataSource) {
      levelSourceMap.set(levelDefinition.name, dataSource.id);
    }
  }

  log('✅ Levels ready');

  // =========================
  // 2. INSERT WORD (batch)
  // =========================
  for (let i = 0; i < words.length; i += BATCH_SIZE) {
    const batch = words.slice(i, i + BATCH_SIZE);

    await prisma.word.createMany({
      data: batch.map((w) => ({
        hanzi: w.hanzi,
        pinyin: w.pinyin,
        pinyinNormalized: normalizePinyin(w.pinyin),
        pinyinTone: w.pinyin_tone ?? null,
        traditional: w.traditional,
        isPure: w.is_pure,
        status: 'published',
        publishedAt: new Date(),
      })),
      skipDuplicates: true,
    });

    log(`📦 Word batch ${i} → ${i + BATCH_SIZE}`);
  }

  log('✅ Words inserted');

  // =========================
  // 3. WORD MAP — FIX BUG
  // =========================
  // BUG CŨ: chỉ select { hanzi } rồi dùng hanzi làm key
  //         → mất các từ đồng âm dị nghĩa (同音字) như 行 (háng / xíng)
  // FIX:    select thêm pinyin, dùng composite key "hanzi-pinyin"
  const dbWords = await prisma.word.findMany({
    select: { id: true, hanzi: true, pinyin: true, pinyinTone: true }, // Q358: + thanh
  });

  const wordMap = new Map<string, number>(); // key: "hanzi-pinyin"

  for (const w of dbWords) {
    const key = `${w.hanzi}-${w.pinyin}-${w.pinyinTone ?? ''}`;
    wordMap.set(key, w.id); // không cần check has() vì key là unique
  }

  log('✅ Word map ready');

  // =========================
  // 4. PREPARE DATA
  // =========================
  const cedictSource = await prisma.dataSource.findUnique({
    where: { code: 'CC_CEDICT_2026_05_04' },
    select: { id: true },
  });
  const meaningsData: {
    wordId: number;
    meaningOrder: number;
    meaningEn: string;
    meaningEnNormalized: string;
    dataSourceId?: number;
  }[] = [];
  const levelsData: {
    wordId: number;
    levelId: number;
    dataSourceId?: number;
  }[] = [];

  // Track (wordId, meaningEn) đã thêm để tránh duplicate meanings
  const addedMeanings = new Set<string>();
  // Nghĩa đã có trong DB cũng bỏ qua: migration tách cách đọc để lại chỗ trống ở `meaningOrder`.
  for (const row of await prisma.wordMeaning.findMany({
    where: { meaningEn: { not: null } },
    select: { wordId: true, meaningEn: true },
  }))
    addedMeanings.add(`${row.wordId}-${row.meaningEn}`);

  for (const w of words) {
    // FIX: dùng composite key để lookup đúng word
    const key = `${w.hanzi}-${w.pinyin}-${w.pinyin_tone ?? ''}`;
    const wordId = wordMap.get(key);

    if (!wordId) continue;

    // Meanings — deduplicate trong memory trước khi insert
    for (const [meaningIndex, m] of w.meaning_en.entries()) {
      const meaningKey = `${wordId}-${m}`;
      if (!addedMeanings.has(meaningKey)) {
        addedMeanings.add(meaningKey);
        meaningsData.push({
          wordId,
          meaningOrder: meaningIndex + 1,
          meaningEn: m,
          meaningEnNormalized: normalizeMeaning(m),
          ...(cedictSource ? { dataSourceId: cedictSource.id } : {}),
        });
      }
    }

    // Levels
    if (w.level && levelMap.has(w.level)) {
      levelsData.push({
        wordId,
        levelId: levelMap.get(w.level)!,
        ...(levelSourceMap.has(w.level)
          ? { dataSourceId: levelSourceMap.get(w.level)! }
          : {}),
      });
    }
  }

  // =========================
  // 5. INSERT MEANINGS
  // =========================
  for (let i = 0; i < meaningsData.length; i += BATCH_SIZE) {
    await prisma.wordMeaning.createMany({
      data: meaningsData.slice(i, i + BATCH_SIZE),
      skipDuplicates: true,
    });
    log(`📦 Meaning batch ${i} → ${i + BATCH_SIZE}`);
  }

  log('✅ Meanings inserted');

  if (cedictSource) {
    // Chỉ từ của file này: từ do bộ nhập giáo trình hay CMS tạo có nguồn riêng.
    const seeded = new Set(
      words.map((w) => `${w.hanzi}-${w.pinyin}-${w.pinyin_tone ?? ''}`),
    );
    const ownWords = dbWords.filter((w) =>
      seeded.has(`${w.hanzi}-${w.pinyin}-${w.pinyinTone ?? ''}`),
    );
    for (let i = 0; i < ownWords.length; i += BATCH_SIZE) {
      await prisma.wordSource.createMany({
        data: ownWords.slice(i, i + BATCH_SIZE).map((word) => ({
          wordId: word.id,
          dataSourceId: cedictSource.id,
          sourceKey: `${word.hanzi}:${word.pinyin}`, // khoá cũ giữ nguyên; 干 gàn dùng '干:gan:gan4' (migration Q358)
          isPrimary: true,
        })),
        skipDuplicates: true,
      });
    }
  }

  // =========================
  // 6. INSERT WORD LEVELS
  // =========================
  for (let i = 0; i < levelsData.length; i += BATCH_SIZE) {
    await prisma.wordLevel.createMany({
      data: levelsData.slice(i, i + BATCH_SIZE),
      skipDuplicates: true,
    });
  }

  log('✅ Levels mapped');
  log('🎉 SEED COMPLETED');
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedDictionary(
    prisma,
    JSON.parse(fs.readFileSync(inputPath, 'utf-8')) as FinalWord[],
  )
    .catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => void prisma.$disconnect());
}

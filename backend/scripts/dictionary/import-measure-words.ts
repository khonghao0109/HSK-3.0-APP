import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PrismaClient } from '@prisma/client';

import {
  importMeasureWords,
  parseCedictMeasureWords,
} from '../../src/modules/dictionary-data/measure-words';

/**
 * M2.9b (Q494): nạp lượng từ của từ HSK vào `WordMeasureWord` từ mục `CL:` của CC-CEDICT đã có trong repo.
 * Chạy sau `seed:dictionary`; chạy lại không đổi gì.
 *   DATABASE_URL=... npm run dictionary:import:measure-words
 */
async function main() {
  const prisma = new PrismaClient();
  try {
    const entries = parseCedictMeasureWords(
      readFileSync(join(__dirname, 'raw/cedict_ts.u8'), 'utf8'),
    );
    console.log(JSON.stringify(await importMeasureWords(prisma, entries)));
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { PrismaClient } from '@prisma/client';

import { loadHanziInfo } from '../../src/modules/dictionary-data/hanzi-info-files';
import { importHanziInfo } from '../../src/modules/dictionary-data/hanzi-info-import';

/**
 * M3.4d: nạp bộ thủ (Unihan) và âm Hán Việt đã duyệt (Q493) vào `Radical`, `Character`, `Word.hanViet`. Mỗi lô phải
 * khớp sha256 lúc duyệt; lệch một lô thì dừng, không nạp gì. Chạy lại không đổi gì.
 *   DATABASE_URL=... npm run dictionary:import:hanzi-info
 */
async function main() {
  const info = loadHanziInfo(
    join(__dirname, '../../content/hanzi'),
    (file) => readFileSync(file, 'utf8'),
    (dir) => readdirSync(dir),
  );
  const prisma = new PrismaClient();
  try {
    console.log(JSON.stringify(await importHanziInfo(prisma, info)));
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

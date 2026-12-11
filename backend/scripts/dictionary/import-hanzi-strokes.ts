import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { PrismaClient } from '@prisma/client';

import {
  type GraphicsManifest,
  joinGraphicsParts,
} from '../../src/modules/dictionary-data/hanzi-graphics-subset';
import {
  importHanziStrokes,
  parseHanziGraphics,
} from '../../src/modules/dictionary-data/hanzi-strokes';

/**
 * Q357: nạp nét chữ Make Me a Hanzi vào `Character`. M7.5a Z2: đọc các phần theo manifest, kiểm sha256 từng phần và
 * bản ghép; thiếu hay lệch phần nào thì dừng, không nạp gì.
 *   DATABASE_URL=... npm run dictionary:import:strokes -- \
 *     --manifest content/hanzi/makemeahanzi/graphics-hsk1-9/manifest.json
 */
async function main() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--manifest');
  const file = index >= 0 ? args[index + 1] : undefined;
  if (!file) {
    console.error('Cần --manifest <manifest.json>');
    process.exit(2);
  }
  const dir = dirname(resolve(file));
  const manifest = JSON.parse(
    readFileSync(resolve(file), 'utf8'),
  ) as GraphicsManifest;
  const rows = parseHanziGraphics(
    joinGraphicsParts(manifest, (part) =>
      readFileSync(join(dir, part), 'utf8'),
    ),
  );
  const prisma = new PrismaClient();
  try {
    console.log(JSON.stringify(await importHanziStrokes(prisma, rows)));
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

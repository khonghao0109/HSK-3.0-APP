import { PrismaClient } from '@prisma/client';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { ApiClient } from '../../src/modules/content-pilot/import-pilot-content';
import { adminActorId } from '../../src/modules/content-pilot/import-textbook-grade';
import {
  importWordAudio,
  readKokoroAudio,
} from '../../src/modules/content-tts/kokoro-audio';

/**
 * Q536: gắn audio Kokoro cho từ HSK1 chưa có bản thu. Chạy lại được; không thay audio đã có.
 *
 *   DATABASE_URL=... API_BASE_URL=... ADMIN_TOKEN=... npm run content:import:kokoro-words -- \
 *     --manifest content/hsk1/audio/kokoro-hsk1-words.json --audio-dir <thư mục mp3> --ledger <ledger.json>
 */
async function main() {
  const args = process.argv.slice(2);
  const arg = (flag: string) => {
    const index = args.indexOf(flag);
    return index === -1 ? undefined : args[index + 1];
  };
  const manifest = arg('--manifest');
  const audioDir = arg('--audio-dir');
  const ledger = arg('--ledger');
  const { DATABASE_URL, API_BASE_URL, ADMIN_TOKEN } = process.env;
  if (
    !manifest ||
    !audioDir ||
    !ledger ||
    !DATABASE_URL ||
    !API_BASE_URL ||
    !ADMIN_TOKEN
  )
    throw new Error(
      'Cần --manifest, --audio-dir, --ledger và DATABASE_URL, API_BASE_URL, ADMIN_TOKEN (không đọc .env)',
    );
  // sourceKey của từ: `hsk1:l<bài>:w<thứ tự trong bài>` (build-kokoro-manifests.ts).
  const lessonsDir = join(__dirname, '../../content/pilot/hsk1');
  const words = new Map<string, { hanzi: string; pinyin: string }>();
  for (const name of readdirSync(lessonsDir)) {
    const number = /^lesson-(\d{2})\.json$/u.exec(name)?.[1];
    if (number === undefined) continue;
    const lesson = JSON.parse(readFileSync(join(lessonsDir, name), 'utf8')) as {
      words: { hanzi: string; pinyin: string }[];
    };
    lesson.words.forEach((word, index) =>
      words.set(`hsk1:l${number}:w${String(index + 1).padStart(2, '0')}`, word),
    );
  }
  const audio = readKokoroAudio(manifest, resolve(audioDir));
  const prisma = new PrismaClient();
  const log = (line: string) => console.log(line);
  const deps = { apiBaseUrl: API_BASE_URL, adminToken: ADMIN_TOKEN, prisma };
  try {
    const actorId = await adminActorId(new ApiClient(deps, log));
    const summary = await importWordAudio(
      { ...deps, log },
      { audio, words, ledgerPath: resolve(ledger), actorId },
    );
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `FAIL ${error.message}` : error);
  process.exitCode = 1;
});

import { PrismaClient } from '@prisma/client';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { readAiChatConfig } from '../../src/modules/ai/ai-chat-config';
import {
  MeaningDraftError,
  requestRagMeaningDraft,
  runMeaningDraftCommand,
} from '../../src/modules/content-hsk1/gemini-meaning-draft';

/**
 * M1.2c (Q567): Gemini soạn nháp nghĩa tiếng Việt cho từ HSK còn thiếu, qua rag-api.
 *
 *   npm run content:draft:meanings -- --dry-run [--limit 200]
 *   npm run content:draft:meanings -- --out /abs/ngoai-repo/gemini-vi-01.json [--limit 200] [--seq 1]
 *   npm run content:draft:meanings -- --check /abs/ngoai-repo/gemini-vi-01.json
 *
 * Cần `DATABASE_URL` (chỉ đọc); khi soạn cần thêm `AI_RAG_URL`, `AI_RAG_SHARED_SECRET`.
 * Duyệt và nạp: docs/operations/AI_CHAT_RUNBOOK.md mục 15.
 */
async function main() {
  const prisma = new PrismaClient();
  try {
    process.exitCode = await runMeaningDraftCommand(process.argv.slice(2), {
      db: prisma,
      makeRequest: () => {
        const { ragUrl, ragSecret } = readAiChatConfig();
        if (!ragUrl || !ragSecret)
          throw new MeaningDraftError(
            'Cần AI_RAG_URL và AI_RAG_SHARED_SECRET để gọi rag-api',
          );
        return requestRagMeaningDraft(ragUrl, ragSecret);
      },
      readFile: (path) => readFileSync(path, 'utf8'),
      writeFile: (path, text) => writeFileSync(path, text),
      fileExists: existsSync,
      log: (line) => console.log(line),
      sleep: (ms) => delay(ms),
      today: new Date().toISOString().slice(0, 10),
      repoRoot: resolve(__dirname, '../../..'),
    });
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof MeaningDraftError ? error.message : error);
  process.exitCode = 1;
});

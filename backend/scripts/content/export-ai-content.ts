import { createWriteStream, renameSync } from 'node:fs';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { PrismaClient } from '@prisma/client';

import {
  AI_EXPORT_DEFAULT_LEVEL_CODES,
  exportAiContent,
} from '../../src/modules/ai-export/ai-content-export';

/**
 * M7.4b2: writes the public content `rag-api` may retrieve from as JSONL
 * (docs/ai/chat-spec.md §3). Read-only on the database.
 *   DATABASE_URL=... npm run content:export:ai -- --out <file.jsonl> \
 *     [--levels HSK1,HSK2,HSK3] [--include-textbook-courses]
 * Textbook courses are left out unless `--include-textbook-courses` is given:
 * chat-spec §3.1 keeps them out of ingest until PO allows it.
 * The file is written next to its target and renamed when complete, so a
 * failed run never leaves a partial export under the final name.
 */
async function main(): Promise<void> {
  // strict: an unknown or misspelt flag, or a flag without its value, is an error.
  const { values } = parseArgs({
    options: {
      out: { type: 'string' },
      levels: { type: 'string' },
      'include-textbook-courses': { type: 'boolean', default: false },
    },
    strict: true,
  });
  const out = values.out;
  if (!out) throw new Error('Usage: content:export:ai -- --out <file.jsonl>');
  const levelCodes = values.levels?.split(',').filter(Boolean) ?? [
    ...AI_EXPORT_DEFAULT_LEVEL_CODES,
  ];
  if (levelCodes.length === 0) throw new Error('--levels needs a level code');
  const includeTextbookCourses = values['include-textbook-courses'];

  const target = resolve(out);
  const partial = `${target}.partial`;
  const file = createWriteStream(partial, { encoding: 'utf8' });
  const prisma = new PrismaClient();
  const counts: Record<string, number> = {};
  try {
    for await (const row of exportAiContent(prisma, {
      levelCodes,
      includeTextbookCourses,
    })) {
      counts[row.type] = (counts[row.type] ?? 0) + 1;
      if (!file.write(`${JSON.stringify(row)}\n`)) await once(file, 'drain');
    }
    file.end();
    await once(file, 'finish');
    renameSync(partial, target);
  } finally {
    await prisma.$disconnect();
  }
  console.log(
    `levels=${levelCodes.join(',')} textbookCourses=${includeTextbookCourses ? 'included' : 'excluded'} rows=${JSON.stringify(counts)}`,
  );
  console.log(`written: ${target}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

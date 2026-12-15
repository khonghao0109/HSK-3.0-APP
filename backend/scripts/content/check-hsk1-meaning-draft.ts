import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  loadMeaningLexicon,
  type MeaningBatch,
  type MeaningLevel,
  validateMeaningBatch,
} from '../../src/modules/content-hsk1/meaning-batch';

/**
 * Kiểm một file nháp `{ level?, words: [{hanzi, pinyin}], properNames, entries }`
 * bằng đúng luật của lô (bỏ phần dataSource/review). Dùng khi soạn.
 *   npx ts-node scripts/content/check-hsk1-meaning-draft.ts <draft.json>
 */
const draft = JSON.parse(readFileSync(resolve(process.argv[2]), 'utf8')) as {
  /** Mặc định HSK1. */
  level?: MeaningLevel;
  words: { hanzi: string; pinyin: string }[];
  properNames?: MeaningBatch['properNames'];
  entries: MeaningBatch['entries'];
};
const level = draft.level ?? 'HSK1';
const batch: MeaningBatch = {
  schemaVersion: 1,
  batchId: `${level.toLowerCase()}-vi-99`,
  lessons: [],
  dataSource: {
    code: `HSK30_VI_${level}_B99`,
    name: 'x',
    version: '1',
    license: 'x',
    attribution: 'x',
    notes: 'x',
  },
  review: {
    status: 'pending',
    reviewer: null,
    reviewedAt: null,
    contentSha256: null,
    notes: [],
  },
  properNames: draft.properNames ?? [],
  entries: draft.entries,
};
const issues = validateMeaningBatch(
  batch,
  loadMeaningLexicon(resolve(__dirname, '../..'), level),
);
const expected = new Set(draft.words.map((w) => `${w.hanzi} ${w.pinyin}`));
const got = new Set(draft.entries.map((e) => `${e.hanzi} ${e.pinyin}`));
for (const w of expected)
  if (!got.has(w)) issues.push({ code: 'entry_missing', path: '', message: w });
for (const w of got)
  if (!expected.has(w))
    issues.push({ code: 'entry_extra', path: '', message: w });
for (const issue of issues)
  console.log(`${issue.code} ${issue.path} ${issue.message}`);
console.log(`${issues.length} lỗi`);
process.exitCode = issues.length ? 1 : 0;

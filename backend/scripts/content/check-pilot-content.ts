import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  checkFilesLevel,
  loadLevelLexicon,
} from '../../src/modules/content-levels/level-vocabulary';
import {
  formatPilotIssues,
  loadPilotReferenceData,
  validatePilotLessonSet,
} from '../../src/modules/content-pilot/pilot-content.validator';

/**
 * Kiểm mọi `content/pilot/hsk1/lesson-NN.json` (chỉ đọc file, không cần DB),
 * cả luật Q356 "nội dung cấp N chỉ dùng từ ≤ N" (M2.9b). Nhãn vai ngữ pháp
 * trong `formula` (主语, 名词…) là siêu ngôn ngữ, không tính.
 */
const root = join(__dirname, '../..');
const dir = join(root, 'content/pilot/hsk1');
const sources = readdirSync(dir)
  .filter((name) => /^lesson-\d{2}\.json$/u.test(name))
  .sort()
  .map((fileName) => ({
    fileName,
    raw: JSON.parse(readFileSync(join(dir, fileName), 'utf8')) as unknown,
  }));
const issues = validatePilotLessonSet(sources, loadPilotReferenceData(root));
console.log(`${sources.length} bài, ${issues.length} lỗi`);
if (issues.length > 0) {
  console.log(formatPilotIssues(issues));
  process.exitCode = 1;
}
const levelIssues = checkFilesLevel(
  sources.map(({ fileName, raw }) => ({ path: fileName, value: raw })),
  'HSK1',
  loadLevelLexicon(root),
  { extraIgnoredKeys: ['formula'] },
);
console.log(`kiểm cấp HSK1: ${levelIssues.length} lỗi`);
for (const issue of levelIssues) {
  console.log(`  ${issue.code} ${issue.path} ${issue.message}`);
}
if (levelIssues.length > 0) process.exitCode = 1;

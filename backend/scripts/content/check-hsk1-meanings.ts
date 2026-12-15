import { resolve } from 'node:path';

import {
  checkMeaningBatches,
  meaningBatchContentSha256,
} from '../../src/modules/content-hsk1/meaning-batch';

/**
 * Kiểm mọi lô `content/hsk{1,2,3}/meanings/batch-*.json`, in hash nội dung cho người duyệt và độ phủ từng cấp.
 *   npm run content:check:meanings
 */
const report = checkMeaningBatches(resolve(__dirname, '../..'));
for (const { level, file, batch, issues } of report.batches) {
  const examples = batch.entries.reduce((n, e) => n + e.examples.length, 0);
  console.log(
    `${level}/${file}: ${batch.entries.length} từ, ${examples} câu ví dụ, review=${batch.review.status}, contentSha256=${meaningBatchContentSha256(batch)}, lỗi=${issues.length}`,
  );
}
for (const issue of report.issues) console.log(`  ${issue}`);
for (const [level, c] of Object.entries(report.coverage)) {
  console.log(
    `${level}: phủ ${c.covered}/${c.words} từ, trùng ${c.repeated.length}${c.missing.length > 0 ? `, thiếu ${c.missing.slice(0, 20).join('; ')}${c.missing.length > 20 ? '…' : ''}` : ''}`,
  );
}
process.exitCode = report.issues.length > 0 ? 1 : 0;

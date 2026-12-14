import {
  archivePlaceholderLessons,
  SEED_LEVEL_SLUGS,
} from '../../src/modules/content-release/placeholder-content';

/**
 * GĐ4-CLOSE M1.3: lưu trữ bài và topic tạm của `seed:learning` qua API CMS.
 *   npm run content:archive:placeholders -- --levels HSK1 [--dry-run]
 * Môi trường: `API_BASE_URL` (…/api/v1), `ADMIN_TOKEN`; không đọc `.env`.
 * `--levels` bắt buộc: PO duyệt theo từng cấp (docs/content/placeholder-archive-list.md).
 */
const index = process.argv.indexOf('--levels');
const levels = index === -1 ? [] : (process.argv[index + 1] ?? '').split(',');
const { API_BASE_URL: apiBaseUrl, ADMIN_TOKEN: adminToken } = process.env;
if (
  !apiBaseUrl ||
  !adminToken ||
  levels.length === 0 ||
  levels.some((level) => !(level in SEED_LEVEL_SLUGS))
) {
  console.error(
    `Cần API_BASE_URL, ADMIN_TOKEN và --levels <${Object.keys(SEED_LEVEL_SLUGS).join('|')}>[,…].`,
  );
  process.exit(2);
}

archivePlaceholderLessons(
  { apiBaseUrl, adminToken, logger: (line) => console.log(line) },
  { levels, dryRun: process.argv.includes('--dry-run') },
).then(
  (result) => console.log(JSON.stringify(result, null, 2)),
  (error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  },
);

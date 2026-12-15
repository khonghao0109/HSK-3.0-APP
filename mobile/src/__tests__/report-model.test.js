/** Q519: the category table is the backend's, and the words are the web's. JS: reads files, as r19-config. */
const fs = require('node:fs');
const path = require('node:path');

const { ApiError, NetworkError } = require('../auth/session');
const { CATEGORIES_BY_TARGET, CATEGORY_LABEL, MY_REPORTS, REPORT, reportError, reportWhen, STATUS_LABEL } = require('../reports/report-model');

const read = (file) => fs.readFileSync(path.join(__dirname, '../../..', file), 'utf8');

it('has the category table of the backend, without the question (no button in the app)', () => {
  const { question, ...table } = JSON.parse(read('backend/openapi.json')).paths['/api/v1/content-reports'].post['x-categories-by-target'];
  expect(question).toBeDefined();
  expect(CATEGORIES_BY_TARGET).toEqual(table);
});

it('says every sentence as the web does', () => {
  const web = read('frontend/src/features/content-report/report-values.ts');
  for (const words of [REPORT, MY_REPORTS, CATEGORY_LABEL, STATUS_LABEL]) {
    for (const text of Object.values(words)) expect(web).toContain(text);
  }
});

it('shows times in Viet Nam', () => {
  expect(reportWhen('2026-12-15T18:05:00.000Z')).toBe('16/12/2026 01:05');
  expect(reportWhen('x')).toBe('x');
});

it.each([
  [new NetworkError(), REPORT.failed],
  [new ApiError(429, 'CONTENT_REPORT_DAILY_LIMIT', null), REPORT.limit],
  [new ApiError(429, 'TOO_MANY_REQUESTS', null), REPORT.failed],
  [new ApiError(404, 'CONTENT_REPORT_TARGET_NOT_FOUND', null), REPORT.gone],
  [new ApiError(409, 'CONTENT_REPORT_APPEAL_EXPIRED', null), MY_REPORTS.expired],
  [new ApiError(409, 'CONTENT_REPORT_ALREADY_APPEALED', null), MY_REPORTS.alreadyAppealed],
  [new ApiError(401, 'UNAUTHORIZED', null), null],
])('explains %s', (error, text) => {
  expect(reportError(error)).toBe(text);
});

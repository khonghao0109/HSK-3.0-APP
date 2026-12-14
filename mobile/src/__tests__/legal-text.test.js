/**
 * M2.1f: the app carries the exact bytes of docs/legal, the ones `legal:register-version` hashes, and the same parser as
 * the web. All of them are in git, so CI has them. JS: reads files, as r19-config.
 */
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { CHAT } = require('../ai/ai-model');
const { LEGAL_TEXT } = require('../legal/legal-text.generated');
const { CAMERA_WHY } = require('../ocr/ocr-model');
const { REMINDER_COPY, REMINDER_DAYS } = require('../reminders/reminder-plan');

const root = path.join(__dirname, '../../..');
const read = (file) => fs.readFileSync(path.join(root, file));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

it.each(['terms', 'privacy'])('%s: same SHA-256 as the registered file', (type) => {
  expect(sha256(LEGAL_TEXT[type])).toBe(sha256(read(`docs/legal/${type}-v1.0.md`)));
});

it.each(['legal-markdown.ts', 'legal-text.generated.ts'])('%s is the file of the web', (file) => {
  expect(read(`mobile/src/legal/${file}`).toString()).toBe(read(`frontend/src/features/legal/${file}`).toString());
});

it('keeps the chat note (Q404) and the camera dialog sentence (Q441) word for word', () => {
  expect(LEGAL_TEXT.privacy).toContain(`\n- ${CHAT.note}\n`);
  expect(LEGAL_TEXT.privacy).toContain(`\n- ${CAMERA_WHY}\n`);
});

it('"Nhắc học": the sentence of Q487, the schedule and the switch of this app (M7.3)', () => {
  expect(LEGAL_TEXT.privacy).toContain('\n- Nhắc học được đặt lịch ngay trên máy bạn; Hán Lộ không gửi mã thiết bị lên máy chủ.');
  expect(LEGAL_TEXT.privacy).toContain(`đặt sẵn lịch cho ${REMINDER_DAYS} ngày tới`);
  expect(LEGAL_TEXT.privacy).toContain(`mục "${REMINDER_COPY.row}"`);
});

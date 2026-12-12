/**
 * Quyền riêng tư (M7.5b B2): the mobile notes are the web's, word for word (Q442-Q446). The web module is in git
 * (`frontend/`), so CI has it; it is read as text, its own imports are not run here. JS: reads files, as r19-config.
 */
const fs = require('node:fs');
const path = require('node:path');

const { CHAT } = require('../ai/ai-model');
const { CAMERA_WHY } = require('../ocr/ocr-model');
const notes = require('../privacy/privacy-notes');

const frontend = path.join(__dirname, '../../../frontend/src/features');
const web = fs.readFileSync(path.join(frontend, 'privacy/privacy-feature-notes.ts'), 'utf8');
const webAiValues = fs.readFileSync(path.join(frontend, 'learner-ai/ai-values.ts'), 'utf8');

function literal(source, pattern) {
  const found = pattern.exec(source)?.[1];
  if (found === undefined) throw new Error(`not in the web file: ${pattern}`);
  return found;
}
/** The strings of one `export const NAME = { title, items }` of the web file, in order; `AI_CHAT.note` resolved. */
function webNotes(name) {
  const start = web.indexOf(`export const ${name} = {`);
  if (start < 0) throw new Error(`no ${name} in the web file`);
  const block = web.slice(start, web.indexOf('\n};', start));
  const note = literal(webAiValues, /\n {2}note: '([^']+)',/);
  const tokens = /'([^']*)'|AI_CHAT\.note/g;
  const strings = [...block.matchAll(tokens)].map((match) => match[1] ?? note);
  // A form this reader does not know (template literal, another constant) must fail, not drop a sentence.
  const rest = block
    .replace(`export const ${name} = {`, '')
    .replace(tokens, '')
    .replace(/\/\/[^\n]*/g, '')
    .replace(/title:|items: \[|\]|,|\s/g, '');
  expect(rest).toBe('');
  return { title: strings[0], items: strings.slice(1) };
}

describe('the privacy notes are the web ones, word for word', () => {
  it('lead and block title', () => {
    expect(notes.PRIVACY_FEATURES_LEAD).toBe(literal(web, /PRIVACY_FEATURES_LEAD =\s+'([^']+)';/));
    expect(notes.PRIVACY_FEATURES_TITLE).toBe(literal(web, /PRIVACY_FEATURES_TITLE = '([^']+)';/));
  });

  it('"Trợ lý AI": 12 sentences, the sixth is Q404 (the chat note of mobile too)', () => {
    expect(webNotes('PRIVACY_AI_NOTES').items).toHaveLength(12);
    expect(notes.PRIVACY_AI_NOTES).toEqual(webNotes('PRIVACY_AI_NOTES'));
    expect(notes.PRIVACY_AI_NOTES.items[5]).toBe(CHAT.note);
  });

  it('"Tra từ bằng camera": the 6 sentences of Q446 and the handwriting one of Q466, the first is Q441', () => {
    expect(webNotes('PRIVACY_CAMERA_NOTES').items).toHaveLength(7);
    expect(notes.PRIVACY_CAMERA_NOTES).toEqual(webNotes('PRIVACY_CAMERA_NOTES'));
    expect(notes.PRIVACY_CAMERA_NOTES.items[0]).toBe(CAMERA_WHY);
  });

  it('"Nhắc học": the sentence of Q487 (M7.3)', () => {
    expect(webNotes('PRIVACY_REMINDER_NOTES').items).toEqual(['Nhắc học được đặt lịch ngay trên máy bạn; Hán Lộ không gửi mã thiết bị lên máy chủ.']);
    expect(notes.PRIVACY_REMINDER_NOTES).toEqual(webNotes('PRIVACY_REMINDER_NOTES'));
  });

  it('in the order of the web page: AI, camera (Q445), then the study reminder (M7.3)', () => {
    expect(notes.PRIVACY_FEATURE_NOTES.map((section) => section.title)).toEqual(['Trợ lý AI', 'Tra từ bằng camera', 'Nhắc học']);
  });
});

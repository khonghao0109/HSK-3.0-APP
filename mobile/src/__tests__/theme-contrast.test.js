/** Reads the sources, so plain JavaScript like the other tests that use node:fs. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { AUTH_MESSAGES } from '../auth/auth-messages';
import { CONSENT_MESSAGES } from '../consent/consent-model';
import { EXAM_HISTORY } from '../exam/exam-history-model';
import { EXAM_LIST } from '../exam/exam-list-model';
import { EXAM_ROOM } from '../exam/exam-model';
import { RIGHTS } from '../profile/profile-model';
import { color, m03, reviewHeat, semantic } from '../theme/tokens';
import { STATE_TEXT } from '../ui/screen-state';

function luminance(hex) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG 2.2 contrast ratio. */
function contrast(a, b) {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

describe('theme contrast (UI-UP 4a, Q93, Q428, Q429)', () => {
  it.each([
    ['MB-01 question bubble in the AI chat', color.paper, color.violet600],
    ['MB-04 small brand text on the canvas', semantic.textBrand, semantic.surfaceCanvas],
    ['brand text on the band', semantic.textBrand, semantic.surfaceBand],
    ['brand text on the tint of a chosen item', semantic.textBrand, semantic.surfaceFaint],
    ['muted text on the canvas', semantic.textMuted, semantic.surfaceCanvas],
    ['muted text on the band', semantic.textMuted, semantic.surfaceBand],
    ['muted text on the tint of a chosen item', semantic.textMuted, semantic.surfaceFaint],
    ['amber text on the canvas', color.amberText, semantic.surfaceCanvas],
    ['error text on the canvas', color.red700, semantic.surfaceCanvas],
    ['what failed, on a finished screen', color.alertErrorText, semantic.surfaceCanvas],
    ['MB-05 letter of a chosen option', color.paper, semantic.actionPrimary],
    ['MB-06 placeholder', semantic.textPlaceholder, color.paper],
    ['MB-11 violet text on its tint', color.violet700, color.violet100],
    ['MB-12 module 03 green text', m03.jade, color.paper],
    ['MB-29 darkest day of the review calendar', color.paper, reviewHeat[5]],
    ['small cinnabar text', color.cinnabar700, semantic.surfaceCanvas],
    ['MB-30 badge and destructive buttons', color.paper, color.red700],
    ['muted text on a neutral tile or chip', semantic.textMuted, color.slate200],
    ['error text on its tint', color.red800, color.red100],
  ])('%s: text reaches 4.5:1', (_name, text, background) => {
    expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([
    ['MB-07 input border', semantic.borderControl, color.paper],
    ['input border on the canvas', semantic.borderControl, semantic.surfaceCanvas],
    ['MB-07 switch track when off', semantic.trackOff, color.paper],
    ['MB-07 progress fill on its track', color.jade700, semantic.borderDefault],
    ['MB-07 clear button of the search box', m03.grayButton, color.paper],
    ['focus ring', semantic.focus, color.paper],
  ])('%s reaches 3:1', (_name, part, next) => {
    expect(contrast(part, next)).toBeGreaterThanOrEqual(3);
  });
});

/** Q549, Q551: the light side of the web's `--lp-*` (frontend learner-shell.css), copied here by hand. */
describe('one mint palette with the web', () => {
  it('uses the web colours', () => {
    expect(semantic).toMatchObject({
      surfaceCanvas: '#f7fcfa',
      surfaceCard: '#ffffff',
      surfaceBand: '#edf7f3',
      surfaceFaint: '#e3f2ec',
      textStrong: '#0b1c46',
      textBody: '#2a2f45',
      textMuted: '#51606a',
      textBrand: '#067a60',
      borderDefault: '#d5e8e0',
      borderStrong: '#cfe5dc',
      borderControl: '#6b7f79',
    });
  });

  it('leaves no warm grey or cream behind the old names', () => {
    const warm = ([, hex]) => /^#[0-9a-f]{6}$/i.test(hex) && parseInt(hex.slice(1, 3), 16) > parseInt(hex.slice(5, 7), 16);
    const old = Object.entries({ ...color, ...m03 }).filter(([name]) => /^(cream|sand|stone|line|sunken|grayButton)/.test(name));
    expect(old.length).toBeGreaterThan(9);
    expect(old.filter(warm)).toEqual([]);
  });
});

const src = join(__dirname, '..');
const sources = readdirSync(src, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file) && !file.startsWith('__tests__'))
  .map((file) => ({ file, text: readFileSync(join(src, file), 'utf8') }));
const found = (pattern, skip = /^$/) =>
  sources.flatMap(({ file, text }) =>
    skip.test(file) ? [] : text.split('\n').flatMap((line, at) => (pattern.test(line) ? [`${file}:${at + 1}`] : [])),
  );

describe('theme in the source (UI-UP 4a)', () => {
  it('MB-10, MB-11: reds and AI violets come from the tokens', () => {
    expect(
      found(
        /#(b3261e|9b2a22|c0392b|c73429|e0453a|e24d1f|6a55cf|7a63d6|8b78e0|efecfb|efebfd|5a43b8|5b4fc2|0a8460|a5281f|9a5b00|7a5105|b2b2b4|2a2f45)\b/i,
        /theme\/tokens|icon-paths/,
      ),
    ).toEqual([]);
  });

  it('MB-13: shadows come from `elevation`', () => {
    expect(found(/shadowColor|shadowOpacity|boxShadow: ?['"`](?!0 0 0 )/, /theme\/(tokens|theme)/)).toEqual([]);
  });

  it('MB-07: every switch uses the 3:1 off track', () => {
    expect(found(/trackColor=.*false: (?!semantic\.trackOff)|ios_backgroundColor=\{(?!semantic\.trackOff)/)).toEqual([]);
  });

  it('MB-14: no text under 11', () => {
    expect(found(/fontSize: ?(\d|10)(\.\d+)?( ?[,}])/)).toEqual([]);
  });

  it('Q423: durations come from `motion`', () => {
    expect(found(/\b(duration|delay): ?[1-9]|AccessibilityInfo\.isReduceMotionEnabled/, /theme\/tokens|use-reduced-motion/)).toEqual([]);
  });

  it('MB-34: every dialog follows "reduce motion"', () => {
    expect(found(/<Modal\b|animationType/, /ui\/fade-modal/)).toEqual([]);
  });

  it('Q551: every dialog rises in', () => {
    const dialogs = sources.filter(({ text }) => /<FadeModal\b/.test(text));
    expect(dialogs.length).toBeGreaterThan(7);
    expect(dialogs.filter(({ text }) => (text.match(/<FadeModal\b/g) ?? []).length > (text.match(/<Rise\b/g) ?? []).length).map(({ file }) => file)).toEqual([]);
  });

  it('Q435: no upper-case labels', () => {
    expect(found(/textTransform: ?'uppercase'/)).toEqual([]);
  });

  it('Q551: under a shared bar a screen has no navy strip and no status bar style of its own', () => {
    const under = sources.filter(({ text }) => /<(AppBar|DictionaryBar)\b/.test(text));
    expect(under.length).toBeGreaterThan(15);
    expect(under.filter(({ text }) => /<StatusBar\b|safe: \{[^}]*navy/.test(text)).map(({ file }) => file)).toEqual([]);
  });

  it('MB-28: an ellipsis is one character', () => {
    expect(found(/[A-Za-zÀ-ỹ]\.\.\.['"`<]/)).toEqual([]);
  });
});

describe('one set of load sentences (MB-26, MB-27, Q436)', () => {
  it('says the web sentences', () => {
    expect(STATE_TEXT.offline).toBe('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.');
    expect(STATE_TEXT.error).toBe('Không tải được nội dung. Vui lòng thử lại.');
  });

  it.each([
    ['sign-in', AUTH_MESSAGES.network],
    ['consent', CONSENT_MESSAGES.offline],
    ['profile and AI', RIGHTS.network],
    ['exam submit', EXAM_ROOM.submitOffline],
  ])('%s: no network', (_name, text) => {
    expect(text).toBe(STATE_TEXT.offline);
  });

  it.each([
    ['exports', RIGHTS.listFailed],
  ])('%s: a failed read', (_name, text) => {
    expect(text).toBe(STATE_TEXT.error);
  });

  it('exam lists keep their title; the sentence under it follows the failure', () => {
    expect(EXAM_LIST).not.toHaveProperty('errorText');
    expect(EXAM_HISTORY).not.toHaveProperty('errorText');
  });
});

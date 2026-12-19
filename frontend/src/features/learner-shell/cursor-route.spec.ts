import { expect, it } from 'vitest';

import { cursorOnRoute } from './cursor-route';

it.each([
  ['', true],
  ['/path', true],
  ['/lessons/7', true],
  ['/review', true],
  ['/review/mistakes', true],
  ['/exam', true],
  ['/exam/history', true],
  ['/videos', true],
  ['/profile', true],
  ['/lessons/7/practice', false],
  ['/lessons/7/complete', false],
  ['/lessons/7/vocabulary', false],
  ['/lessons/7/grammar', false],
  ['/review/session', false],
  ['/review/mistakes/session', false],
  ['/exam/12', false],
  ['/exam/attempts/7', false],
  ['/exam/attempts/7/result', false],
  ['/exam/attempts/7/review', false],
  ['/videos/3', false],
])('custom cursor on /learn%s: %s (Q545)', (path, on) => {
  expect(cursorOnRoute(`/learn${path}`)).toBe(on);
});

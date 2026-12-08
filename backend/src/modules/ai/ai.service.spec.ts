import { cutUtf16 } from './ai.service';

describe('cutUtf16 (title and preview of GET /ai/conversations)', () => {
  it('keeps a text that fits and cuts a longer one without an ellipsis', () => {
    expect(cutUtf16('xin chào', 80)).toBe('xin chào');
    expect(cutUtf16('abcdef', 4)).toBe('abcd');
  });

  it('never ends in half a surrogate pair', () => {
    expect(cutUtf16('ab😀', 3)).toBe('ab');
    expect(cutUtf16('ab😀', 4)).toBe('ab😀');
    expect(cutUtf16('😀😀', 3)).toBe('😀');
  });
});

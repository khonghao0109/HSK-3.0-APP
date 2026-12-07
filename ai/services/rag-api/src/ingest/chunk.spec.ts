import { chunkText } from './chunk';

const line = (letter: string, length: number) => letter.repeat(length);

describe('chunkText (M7.4b3)', () => {
  it('keeps a text within the limit as one chunk', () => {
    expect(chunkText('một\nhai', 7)).toEqual(['một\nhai']);
    expect(chunkText('一二三', 3)).toEqual(['一二三']);
  });

  it('splits a long text between lines, every chunk within the limit', () => {
    const lines = Array.from({ length: 12 }, (_, index) =>
      line(String.fromCharCode(97 + index), 20 + index),
    );
    const text = lines.join('\n');
    const chunks = chunkText(text, 80);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(80);
    // Only line breaks were removed: no line was cut and none was lost.
    expect(chunks.join('\n')).toBe(text);
    expect(chunkText(text, 80)).toEqual(chunks);
  });

  it('prefers a paragraph break to a later line break', () => {
    const text = `${line('a', 30)}\n\n${line('b', 10)}\n${line('c', 10)}\n${line('d', 30)}`;
    expect(chunkText(text, 60)).toEqual([
      line('a', 30),
      `${line('b', 10)}\n${line('c', 10)}\n${line('d', 30)}`,
    ]);
  });

  it('does not leave a tiny chunk for a break early in the window', () => {
    const text = `ab\n${line('c', 50)} ${line('d', 50)}`;
    expect(chunkText(text, 60)).toEqual([
      `ab\n${line('c', 50)}`,
      line('d', 50),
    ]);
  });

  it('cuts a line without any break at the limit', () => {
    expect(chunkText('一二三四五六七八九十', 4)).toEqual([
      '一二三四',
      '五六七八',
      '九十',
    ]);
  });

  it('never cuts inside a surrogate pair', () => {
    const text = '𠮷😀'.repeat(25);
    for (const limit of [2, 3, 5, 7, 8]) {
      const chunks = chunkText(text, limit);
      for (const chunk of chunks) {
        expect(chunk.length).toBeLessThanOrEqual(limit);
        expect(chunk).not.toMatch(/\p{Surrogate}/u);
      }
      expect(chunks.join('')).toBe(text);
    }
  });

  it.each([1, 0, -5, 2.5, Number.NaN])('refuses the limit %s', (limit) => {
    expect(() => chunkText('abc', limit)).toThrow(RangeError);
  });
});

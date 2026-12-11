import { parseHanziGraphics } from './hanzi-strokes';

// The stroke file itself is checked in hanzi-graphics-subset.spec.ts (M7.5a, Q465).
describe('parseHanziGraphics (Q357)', () => {
  it('rejects malformed rows', () => {
    const good = {
      character: '一',
      strokes: ['M 1 2 L 3 4 Z'],
      medians: [
        [
          [1, 2],
          [3, 4],
        ],
      ],
    };
    const line = (row: unknown) => JSON.stringify(row);
    expect(parseHanziGraphics(line(good))).toHaveLength(1);
    expect(() => parseHanziGraphics(`${line(good)}\n${line(good)}`)).toThrow(
      'trùng',
    );
    expect(() =>
      parseHanziGraphics(line({ ...good, character: '一二' })),
    ).toThrow('1 ký tự');
    expect(() => parseHanziGraphics(line({ ...good, medians: [] }))).toThrow(
      'medians',
    );
    expect(() =>
      parseHanziGraphics(line({ ...good, strokes: ['<script>'] })),
    ).toThrow('SVG path');
  });
});

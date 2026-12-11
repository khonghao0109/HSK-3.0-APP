import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import {
  buildGraphicsSubset,
  type GraphicsManifest,
  HSK_WORD_LISTS,
  hskCharacters,
  joinGraphicsParts,
  splitGraphicsSubset,
} from './hanzi-graphics-subset';
import { parseHanziGraphics } from './hanzi-strokes';

const root = join(__dirname, '../../..');
const raw = (name: string) =>
  readFileSync(join(root, 'scripts/dictionary/raw', name), 'utf8');
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const row = (character: string) =>
  JSON.stringify({
    character,
    strokes: ['M 1 2 L 3 4 Z'],
    medians: [
      [
        [1, 2],
        [3, 4],
      ],
    ],
  });

describe('Make Me a Hanzi subset builder (M7.5a, Q465)', () => {
  // A stand-in for graphics.txt: upstream order is not code point order.
  const graphics = ['我', '一', '好', '龘', '你'].map(row).join('\n') + '\n';

  it('keeps the listed characters only, each line unchanged, sorted by code point', () => {
    const out = buildGraphicsSubset(
      graphics,
      new Set(['好', '一', '我']),
      sha(graphics),
    );
    expect(out).toBe([row('一'), row('好'), row('我')].join('\n') + '\n');
  });

  it('refuses a graphics.txt whose sha256 is not the pinned one', () => {
    expect(() =>
      buildGraphicsSubset(graphics, new Set(['一']), sha('another file')),
    ).toThrow('sha256');
  });

  it('refuses when a listed character has no stroke data', () => {
    expect(() =>
      buildGraphicsSubset(graphics, new Set(['一', '鑫']), sha(graphics)),
    ).toThrow('鑫');
  });

  it('reads the Han characters of the word lists, nothing else', () => {
    const list = JSON.stringify([
      { hanzi: '你好', level: 1 },
      { hanzi: 'T恤', level: 1 },
      { hanzi: '一…一', level: 1 },
    ]);
    expect(hskCharacters([list])).toEqual(new Set(['你', '好', '恤', '一']));
  });
});

describe('stroke file parts (M7.5a Z2: the secret scan refuses text files over 2 MiB)', () => {
  const subset = ['一', '七', '万', '三', '上'].map(row).join('\n') + '\n';
  const split = () => splitGraphicsSubset(subset, 2);
  const reader =
    (parts: { file: string; text: string }[]) => (file: string) => {
      const part = parts.find((p) => p.file === file);
      if (!part) throw new Error(`ENOENT ${file}`);
      return part.text;
    };

  it('cuts the lines in order into parts of at most N lines, the same parts every time', () => {
    const { manifest, parts } = split();
    expect(parts.map((p) => p.file)).toEqual([
      'part-01.jsonl',
      'part-02.jsonl',
      'part-03.jsonl',
    ]);
    expect(parts.map((p) => p.text)).toEqual([
      [row('一'), row('七')].join('\n') + '\n',
      [row('万'), row('三')].join('\n') + '\n',
      row('上') + '\n',
    ]);
    expect(manifest).toEqual({
      lines: 5,
      sha256: sha(subset),
      parts: parts.map((p, i) => ({
        file: p.file,
        lines: [2, 2, 1][i],
        sha256: sha(p.text),
      })),
    });
    expect(split()).toEqual({ manifest, parts });
  });

  it('joins the parts back into the very same text', () => {
    const { manifest, parts } = split();
    expect(joinGraphicsParts(manifest, reader(parts))).toBe(subset);
  });

  it('refuses a part that was edited', () => {
    const { manifest, parts } = split();
    parts[1] = { ...parts[1], text: parts[1].text.replace('M 1 2', 'M 9 9') };
    expect(() => joinGraphicsParts(manifest, reader(parts))).toThrow(
      'part-02.jsonl',
    );
  });

  it('refuses when a part is missing', () => {
    const { manifest, parts } = split();
    expect(() =>
      joinGraphicsParts(manifest, reader(parts.slice(0, 2))),
    ).toThrow('thiếu phần part-03.jsonl');
  });

  it('reads only part files named in the manifest, never another path', () => {
    const { manifest, parts } = split();
    const bad: GraphicsManifest = {
      ...manifest,
      parts: [{ ...manifest.parts[0], file: '../graphics.txt' }],
    };
    expect(() => joinGraphicsParts(bad, reader(parts))).toThrow(
      '../graphics.txt',
    );
  });

  it('refuses parts whose join is not the recorded whole', () => {
    const { manifest, parts } = split();
    const swapped: GraphicsManifest = {
      ...manifest,
      parts: [manifest.parts[1], manifest.parts[0], manifest.parts[2]],
    };
    expect(() => joinGraphicsParts(swapped, reader(parts))).toThrow('sha256');
  });
});

describe('graphics-hsk1-9/ (Q465): the stroke file, in parts', () => {
  const dir = join(root, 'content/hanzi/makemeahanzi');
  const parts = join(dir, 'graphics-hsk1-9');
  const manifest = JSON.parse(
    readFileSync(join(parts, 'manifest.json'), 'utf8'),
  ) as GraphicsManifest;
  const text = joinGraphicsParts(manifest, (file) =>
    readFileSync(join(parts, file), 'utf8'),
  );
  const rows = parseHanziGraphics(text);

  it('holds only the manifest and the parts it lists, each under 1.75 MiB (the secret scan stops at 2 MiB)', () => {
    expect(readdirSync(parts).sort()).toEqual(
      ['manifest.json', ...manifest.parts.map((p) => p.file)].sort(),
    );
    for (const part of manifest.parts) {
      expect(statSync(join(parts, part.file)).size).toBeLessThan(
        1.75 * 1024 * 1024,
      );
      expect(part.lines).toBeLessThanOrEqual(600);
    }
    expect(manifest.lines).toBe(2970);
  });

  it('joins into the file of the HSK 3.0 levels 1-9 build, byte for byte', () => {
    expect(manifest.sha256).toBe(
      'be8eb754acae772bf9da47465bb03ed5eb5754d4394b4ccd338cfa0a51f47952',
    );
    expect(sha(text)).toBe(manifest.sha256);
  });

  it('matches the checksum recorded in SOURCE.md and keeps the license file', () => {
    expect(readFileSync(join(dir, 'SOURCE.md'), 'utf8')).toContain(sha(text));
    expect(readFileSync(join(dir, 'ARPHICPL.TXT'), 'utf8')).toContain(
      'ARPHIC PUBLIC LICENSE',
    );
  });

  it('covers exactly the 2970 characters of HSK 3.0 levels 1-9, in code point order', () => {
    const chars = hskCharacters(HSK_WORD_LISTS.map(raw));
    expect(chars.size).toBe(2970);
    const listed = rows.map((r) => r.character);
    expect(listed).toHaveLength(2970);
    expect(new Set(listed)).toEqual(chars);
    expect(listed).toEqual(
      [...listed].sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!),
    );
  });

  it('keeps known characters whole, HSK1 and beyond', () => {
    const strokes = (c: string) =>
      rows.find((r) => r.character === c)?.strokes.length;
    expect(strokes('一')).toBe(1);
    expect(strokes('我')).toBe(7);
    expect(strokes('疆')).toBe(19);
  });
});

import { createHash } from 'node:crypto';

/**
 * M7.5a (Q465): the stroke file is the lines of Make Me a Hanzi `graphics.txt`, unchanged, for every Han character
 * of the HSK 3.0 word lists, sorted by code point (Arphic Public License §2a, see SOURCE.md). `dictionary.txt` (LGPL)
 * is never used. It lives in parts under `content/hanzi/makemeahanzi/graphics-hsk1-9/` with a manifest (Z2): the
 * secret scan refuses text files over 2 MiB, and the whole is 7.9 MB.
 */

/** sha256 of `graphics.txt` at commit bddc96d41bef78427ed0e034e9f7e31d71fd1b92 of skishore/makemeahanzi. */
export const MAKEMEAHANZI_GRAPHICS_SHA256 =
  'a28c478b5178e98f67f510b2d52fde08a69dc664654ef43498253b9b764d46ee';

/** The HSK 3.0 word lists in `scripts/dictionary/raw/`, levels 1 to 9. */
export const HSK_WORD_LISTS = [
  'hsk1.json',
  'hsk2.json',
  'hsk3.json',
  'hsk4.json',
  'hsk5.json',
  'hsk6.json',
  'hsk7-9.json',
];

const HAN = /\p{Script=Han}/u;

/** The Han characters of the words (`hanzi` field) of the given word lists (JSON text each). */
export function hskCharacters(lists: string[]): Set<string> {
  const chars = new Set<string>();
  for (const list of lists) {
    for (const word of JSON.parse(list) as { hanzi: string }[]) {
      for (const c of word.hanzi) if (HAN.test(c)) chars.add(c);
    }
  }
  return chars;
}

/**
 * The lines of `graphics` for `chars`, byte for byte, sorted by code point, newline-terminated.
 * Throws when `graphics` is not the pinned file or a character has no line.
 */
export function buildGraphicsSubset(
  graphics: string,
  chars: Set<string>,
  expectedSha256 = MAKEMEAHANZI_GRAPHICS_SHA256,
): string {
  const digest = createHash('sha256').update(graphics).digest('hex');
  if (digest !== expectedSha256) {
    throw new Error(
      `graphics.txt sha256 ${digest} không phải bản đã ghim ${expectedSha256}`,
    );
  }
  const byChar = new Map<string, string>();
  for (const line of graphics.split('\n')) {
    if (line.trim() === '') continue;
    byChar.set((JSON.parse(line) as { character: string }).character, line);
  }
  const missing = [...chars].filter((c) => !byChar.has(c));
  if (missing.length > 0) {
    throw new Error(`graphics.txt thiếu nét của: ${missing.join('')}`);
  }
  const sorted = [...chars].sort(
    (a, b) => a.codePointAt(0)! - b.codePointAt(0)!,
  );
  return sorted.map((c) => byChar.get(c)!).join('\n') + '\n';
}

/** Lines per part: the largest of today's parts is 1.68 MiB, under the 1.75 MiB the data test allows. */
export const GRAPHICS_PART_LINES = 600;

export type GraphicsManifest = {
  /** Lines and sha256 of the whole, the parts joined in order. */
  lines: number;
  sha256: string;
  parts: { file: string; lines: number; sha256: string }[];
};

const PART_FILE = /^part-\d{2}\.jsonl$/;
const sha256 = (text: string) =>
  createHash('sha256').update(text).digest('hex');

/** The subset cut in order into parts of at most `maxLines` lines, with their manifest; the same input, the same parts. */
export function splitGraphicsSubset(
  subset: string,
  maxLines = GRAPHICS_PART_LINES,
): { manifest: GraphicsManifest; parts: { file: string; text: string }[] } {
  const lines = subset.split('\n').filter((line) => line !== '');
  const parts: { file: string; text: string }[] = [];
  for (let i = 0; i < lines.length; i += maxLines) {
    const file = `part-${String(parts.length + 1).padStart(2, '0')}.jsonl`;
    parts.push({ file, text: lines.slice(i, i + maxLines).join('\n') + '\n' });
  }
  return {
    manifest: {
      lines: lines.length,
      sha256: sha256(subset),
      parts: parts.map(({ file, text }) => ({
        file,
        lines: text.split('\n').length - 1,
        sha256: sha256(text),
      })),
    },
    parts,
  };
}

/**
 * The parts listed in `manifest`, read in its order with `read` and joined. Throws when a part is missing, is not a
 * `part-NN.jsonl` name, or does not match its sha256, and when the join does not match the whole's.
 */
export function joinGraphicsParts(
  manifest: GraphicsManifest,
  read: (file: string) => string,
): string {
  let whole = '';
  for (const part of manifest.parts) {
    if (!PART_FILE.test(part.file)) {
      throw new Error(`manifest nét chữ có tên phần lạ: ${part.file}`);
    }
    let text: string;
    try {
      text = read(part.file);
    } catch {
      throw new Error(`thiếu phần ${part.file} của dữ liệu nét chữ`);
    }
    const digest = sha256(text);
    if (digest !== part.sha256) {
      throw new Error(
        `phần ${part.file} có sha256 ${digest}, manifest ghi ${part.sha256}`,
      );
    }
    whole += text;
  }
  const digest = sha256(whole);
  if (digest !== manifest.sha256) {
    throw new Error(
      `các phần ghép lại có sha256 ${digest}, manifest ghi ${manifest.sha256}`,
    );
  }
  return whole;
}

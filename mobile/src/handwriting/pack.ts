/**
 * M7.5a (Q419, Q465): the stroke medians the handwriting matcher compares with, packed small enough to ship in the app.
 * Per character: its code point (3 bytes), its stroke count (1 byte), then for each stroke POINTS points resampled
 * along the median, each as x and y in steps of 4 units of the 1024 box (1 byte each), y turned to screen direction
 * (down). The bytes are kept as base64 text in a TS module (medians-pack.ts): read at once, no asset loading, and
 * the same text is checked against the backend stroke file in Jest. No imports: scripts/build-handwriting-pack.mjs
 * runs this file with Node directly.
 */

/** Points kept per stroke. Pha 0: enough to tell strokes apart, small enough for 2970 characters in 0.35 MB. */
export const POINTS = 6;

type XY = readonly [number, number];
type Row = { readonly character: string; readonly medians: readonly (readonly XY[])[] };
export type PackedCharacter = { hanzi: string; strokes: [number, number][][] };

/** `k` points spread evenly along the line by length, both ends kept. */
export function resample(line: readonly XY[], k = POINTS): [number, number][] {
  const lengths = [0];
  for (let i = 1; i < line.length; i++) {
    lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  }
  const total = lengths[lengths.length - 1];
  const out: [number, number][] = [];
  for (let j = 0; j < k; j++) {
    if (line.length === 1 || total === 0) {
      out.push([line[0][0], line[0][1]]);
      continue;
    }
    const at = (total * j) / (k - 1);
    let i = 1;
    while (i < line.length - 1 && lengths[i] < at) i++;
    const span = lengths[i] - lengths[i - 1] || 1;
    const t = Math.min(1, Math.max(0, (at - lengths[i - 1]) / span));
    out.push([line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]);
  }
  return out;
}

const step = (v: number) => Math.max(0, Math.min(255, Math.round(v / 4)));

export function packMedians(rows: readonly Row[]): string {
  const bytes: number[] = [];
  for (const row of rows) {
    const code = row.character.codePointAt(0) ?? 0;
    bytes.push((code >> 16) & 255, (code >> 8) & 255, code & 255, row.medians.length);
    for (const median of row.medians) {
      for (const [x, y] of resample(median)) bytes.push(step(x), step(1024 - y));
    }
  }
  return toBase64(bytes);
}

export function unpackMedians(pack: string): PackedCharacter[] {
  const bytes = fromBase64(pack);
  const out: PackedCharacter[] = [];
  let at = 0;
  while (at < bytes.length) {
    const hanzi = String.fromCodePoint((bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2]);
    const count = bytes[at + 3];
    at += 4;
    const strokes: [number, number][][] = [];
    for (let s = 0; s < count; s++) {
      const stroke: [number, number][] = [];
      for (let p = 0; p < POINTS; p++, at += 2) stroke.push([bytes[at] * 4, bytes[at + 1] * 4]);
      strokes.push(stroke);
    }
    out.push({ hanzi, strokes });
  }
  return out;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function toBase64(bytes: readonly number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += ALPHABET[(n >> 18) & 63] + ALPHABET[(n >> 12) & 63];
    out += i + 1 < bytes.length ? ALPHABET[(n >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? ALPHABET[n & 63] : '=';
  }
  return out;
}

function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let at = 0;
  for (const char of clean) {
    value = (value << 6) | ALPHABET.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at++] = (value >> bits) & 255;
    }
  }
  return out;
}

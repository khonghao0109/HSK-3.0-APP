/**
 * M7.5a (Q419): handwriting recognition on the phone, our own design (Pha 0 §4.3; the idea of comparing strokes with
 * medians, no third-party code). The strokes drawn never leave this module: no network, no storage.
 *
 * 1. Every drawing and every character is brought to the same 0..1 square (box of all its points, aspect kept).
 * 2. Coarse pass, order-free: each stroke's nearest stroke on the other side by start and end points, both ways,
 *    over the characters within ±2 strokes; the best KEEP go on (a missing or joined stroke shifts nothing).
 * 3. Fine pass: an in-order alignment (match, skip a stroke, one stroke drawn for two joined), and an order-free
 *    pairing at the lowest total cost (Q513) for strokes drawn out of order; the cheaper of the two, per stroke.
 */
import { MEDIANS_PACK } from './medians-pack';
import { type PackedCharacter, POINTS, resample, unpackMedians } from './pack';

type XY = readonly [number, number];

const TOLERANCE = 2; // strokes more or fewer than the character
const KEEP = 150; // characters the coarse pass hands on
const SKIP = 0.35; // a stroke with no counterpart
const MERGE = 0.05; // one stroke drawn for two
const REVERSED = 0.04; // a stroke drawn from its end
const ORDER_FEE = 0.03; // strokes paired out of order
const SIZE = POINTS * 2;
// Read once: in a vm context (Jest) every read of a global such as Math or Infinity goes through the global object's
// interceptor, which made the loops below about 35 times slower than in Node (Pha 2, measured with a CPU profile).
const { sqrt, min, max } = Math;
const NONE = Infinity;

type Shape = { n: number; s: Float64Array };
type Candidate = Shape & { hanzi: string; joined: Float64Array };

/** Flat strokes (x, y per point), squared to 0..1 by the box of all points. */
function normalize(strokes: readonly (readonly XY[])[]): Shape {
  let x0 = NONE;
  let y0 = NONE;
  let x1 = -NONE;
  let y1 = -NONE;
  for (const stroke of strokes) {
    for (const [x, y] of stroke) {
      x0 = min(x0, x);
      y0 = min(y0, y);
      x1 = max(x1, x);
      y1 = max(y1, y);
    }
  }
  const size = max(x1 - x0, y1 - y0) || 1;
  const ox = (size - (x1 - x0)) / 2;
  const oy = (size - (y1 - y0)) / 2;
  const s = new Float64Array(strokes.length * SIZE);
  strokes.forEach((stroke, i) => {
    resample(stroke).forEach(([x, y], p) => {
      s[i * SIZE + p * 2] = (x - x0 + ox) / size;
      s[i * SIZE + p * 2 + 1] = (y - y0 + oy) / size;
    });
  });
  return { n: strokes.length, s };
}

function candidate(character: PackedCharacter): Candidate {
  const shape = normalize(character.strokes);
  const joined = new Float64Array(max(0, shape.n - 1) * SIZE);
  for (let j = 0; j + 1 < shape.n; j++) {
    const line: XY[] = [];
    for (let p = 0; p < POINTS * 2; p++) {
      const k = j * SIZE + p * 2;
      line.push([shape.s[k], shape.s[k + 1]]);
    }
    resample(line).forEach(([x, y], p) => {
      joined[j * SIZE + p * 2] = x;
      joined[j * SIZE + p * 2 + 1] = y;
    });
  }
  return { ...shape, hanzi: character.hanzi, joined };
}

/** Mean distance of stroke a (in A) to stroke b (in B); `back` reads a from its end. */
function distance(A: Float64Array, a: number, B: Float64Array, b: number, back: boolean): number {
  let sum = 0;
  for (let p = 0; p < POINTS; p++) {
    const q = back ? POINTS - 1 - p : p;
    const dx = A[a * SIZE + q * 2] - B[b * SIZE + p * 2];
    const dy = A[a * SIZE + q * 2 + 1] - B[b * SIZE + p * 2 + 1];
    sum += sqrt(dx * dx + dy * dy);
  }
  return sum / POINTS;
}

function strokeCost(A: Float64Array, a: number, B: Float64Array, b: number): number {
  const forward = distance(A, a, B, b, false);
  return forward < 0.08 ? forward : min(forward, distance(A, a, B, b, true) + REVERSED);
}

function ends(A: Float64Array, a: number, B: Float64Array, b: number): number {
  const last = (POINTS - 1) * 2;
  const x0 = A[a * SIZE] - B[b * SIZE];
  const y0 = A[a * SIZE + 1] - B[b * SIZE + 1];
  const x1 = A[a * SIZE + last] - B[b * SIZE + last];
  const y1 = A[a * SIZE + last + 1] - B[b * SIZE + last + 1];
  return sqrt(x0 * x0 + y0 * y0) + sqrt(x1 * x1 + y1 * y1);
}

function nearest(A: Shape, B: Shape): number {
  let total = 0;
  for (let a = 0; a < A.n; a++) {
    let best = NONE;
    for (let b = 0; b < B.n; b++) best = min(best, ends(A.s, a, B.s, b));
    total += best;
  }
  return total / A.n;
}

/** Order-free coarse cost. */
function coarse(d: Shape, c: Candidate): number {
  return nearest(d, c) + nearest(c, d);
}

/** In-order alignment, then order-free pairing; the cheaper one, per stroke. */
function fine(d: Shape, c: Candidate): number {
  const n = d.n;
  const m = c.n;
  const width = m + 1;
  const D = new Float64Array((n + 1) * width).fill(NONE);
  D[0] = 0;
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const v = D[i * width + j];
      if (v === NONE) continue;
      if (i < n && j < m) D[(i + 1) * width + j + 1] = min(D[(i + 1) * width + j + 1], v + strokeCost(d.s, i, c.s, j));
      if (i < n && j + 1 < m) D[(i + 1) * width + j + 2] = min(D[(i + 1) * width + j + 2], v + strokeCost(d.s, i, c.joined, j) + MERGE);
      if (i < n) D[(i + 1) * width + j] = min(D[(i + 1) * width + j], v + SKIP);
      if (j < m) D[i * width + j + 1] = min(D[i * width + j + 1], v + SKIP);
    }
  }
  const ordered = D[n * width + m] / max(n, m);
  return min(ordered, orderFree(d, c));
}

// Hot loops use plain indices and typed arrays: Babel (Jest, the app bundle) turns tuple destructuring into a
// helper call per item, about 15 times slower than Node on the same code (Pha 2, measured).
function orderFree(d: Shape, c: Candidate): number {
  // Rows are the side with fewer strokes: each gets a partner, the strokes left over on the other side cost SKIP.
  const turned = d.n > c.n;
  const rows = turned ? c.n : d.n;
  const cols = turned ? d.n : c.n;
  const costs = new Float64Array(rows * cols);
  for (let i = 0; i < d.n; i++) {
    for (let j = 0; j < c.n; j++) costs[turned ? j * cols + i : i * cols + j] = strokeCost(d.s, i, c.s, j);
  }
  return (cheapestPairing(costs, rows, cols) + SKIP * (cols - rows)) / cols + ORDER_FEE;
}

/**
 * The lowest total when every row gets a column of its own (`costs` row by row, rows ≤ cols): the assignment problem,
 * solved by shortest augmenting paths with row and column prices (Kuhn-Munkres), O(rows² × cols).
 */
export function cheapestPairing(costs: Float64Array, rows: number, cols: number): number {
  // Index 0 is the row being placed, so rows and columns count from 1.
  const rowPrice = new Float64Array(rows + 1);
  const colPrice = new Float64Array(cols + 1);
  const rowOf = new Int32Array(cols + 1);
  const from = new Int32Array(cols + 1);
  const slack = new Float64Array(cols + 1);
  const done = new Uint8Array(cols + 1);
  for (let row = 1; row <= rows; row++) {
    rowOf[0] = row;
    let col = 0;
    slack.fill(NONE);
    done.fill(0);
    while (rowOf[col] !== 0) {
      done[col] = 1;
      const r = rowOf[col];
      let step = NONE;
      let next = 0;
      for (let j = 1; j <= cols; j++) {
        if (done[j]) continue;
        const over = costs[(r - 1) * cols + j - 1] - rowPrice[r] - colPrice[j];
        if (over < slack[j]) {
          slack[j] = over;
          from[j] = col;
        }
        if (slack[j] < step) {
          step = slack[j];
          next = j;
        }
      }
      for (let j = 0; j <= cols; j++) {
        if (done[j]) {
          rowPrice[rowOf[j]] += step;
          colPrice[j] -= step;
        } else slack[j] -= step;
      }
      col = next;
    }
    // Along the path found, each column takes the row of the one before.
    while (col !== 0) {
      rowOf[col] = rowOf[from[col]];
      col = from[col];
    }
  }
  let total = 0;
  for (let j = 1; j <= cols; j++) if (rowOf[j] !== 0) total += costs[(rowOf[j] - 1) * cols + j - 1];
  return total;
}

export type Recognizer = {
  /** The characters closest to the strokes drawn (screen space, any size), best first. */
  recognize(drawn: readonly (readonly XY[])[], top?: number): string[];
};

export function createRecognizer(characters: readonly PackedCharacter[]): Recognizer {
  const byCount = new Map<number, Candidate[]>();
  for (const character of characters) {
    const c = candidate(character);
    byCount.set(c.n, [...(byCount.get(c.n) ?? []), c]);
  }
  return {
    recognize(drawn, top = 5) {
      const strokes = drawn.filter((stroke) => stroke.length > 0);
      if (strokes.length === 0) return [];
      const d = normalize(strokes);
      const rough: { cost: number; c: Candidate }[] = [];
      for (let n = d.n - TOLERANCE; n <= d.n + TOLERANCE; n++) {
        const bucket = byCount.get(n) ?? [];
        for (let k = 0; k < bucket.length; k++) rough.push({ cost: coarse(d, bucket[k]), c: bucket[k] });
      }
      rough.sort((a, b) => a.cost - b.cost);
      const kept = rough.slice(0, KEEP).map((r) => ({ cost: fine(d, r.c), hanzi: r.c.hanzi }));
      kept.sort((a, b) => a.cost - b.cost);
      return kept.slice(0, top).map((r) => r.hanzi);
    },
  };
}

let shared: Recognizer | null = null;

/** The recognizer over the packed HSK 3.0 levels 1-9 characters, built on first use. */
export function handwritingRecognizer(): Recognizer {
  shared ??= createRecognizer(unpackMedians(MEDIANS_PACK));
  return shared;
}

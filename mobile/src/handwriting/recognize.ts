/**
 * M7.5a (Q419): handwriting recognition on the phone, our own design (Pha 0 §4.3; the idea of comparing strokes with
 * medians, no third-party code). The strokes drawn never leave this module: no network, no storage.
 *
 * 1. Every drawing and every character is brought to the same 0..1 square (box of all its points, aspect kept).
 * 2. Coarse pass, order-free: each stroke's nearest stroke on the other side by start and end points, both ways,
 *    over the characters within ±2 strokes; the best KEEP go on (a missing or joined stroke shifts nothing).
 * 3. Fine pass: an in-order alignment (match, skip a stroke, one stroke drawn for two joined), and an order-free
 *    pairing at the lowest total cost (Q513) for strokes drawn out of order; the cheaper of the two, per stroke.
 * Steps 2 and 3 also take two drawn strokes that meet for one bent stroke such as 𠃌 (Q562); the order-free ones take one
 * such pair, and only with more strokes drawn than the character has.
 */
import { MEDIANS_PACK } from './medians-pack';
import { type PackedCharacter, POINTS, resample, unpackMedians } from './pack';

type XY = readonly [number, number];

const TOLERANCE = 2; // strokes more or fewer than the character
const KEEP = 150; // characters the coarse pass hands on
const SKIP = 0.35; // a stroke with no counterpart
const MERGE = 0.05; // one stroke drawn for two
// Two strokes drawn for one bent stroke (Q562). Under MERGE: the pair must also meet and the printed stroke be bent, which
// already rules out most chance fits.
const SPLIT = 0.02;
const MEET = 0.12; // how far apart the end of one stroke and the start of another may be to be halves of one, in the square
// A printed stroke is bent when a point lies this far off the line between its ends, as a share of that line. Only those
// are lifted at the corner; taking any two strokes for one cost `sloppy` 4 points of top-1.
const BENT = 0.3;
const REVERSED = 0.04; // a stroke drawn from its end
// Strokes paired out of order. 0.03 put 干 before 币 when the 𠃌 of 币 was drawn before its left side (Q562).
const ORDER_FEE = 0.02;
const SIZE = POINTS * 2;
// Read once: in a vm context (Jest) every read of a global such as Math or Infinity goes through the global object's
// interceptor, which made the loops below about 35 times slower than in Node (Pha 2, measured with a CPU profile).
const { abs, sqrt, min, max } = Math;
const NONE = Infinity;

type Shape = { n: number; s: Float64Array };
/** `bent`: the strokes with a corner. */
type Candidate = Shape & { hanzi: string; joined: Float64Array; bent: number[] };
/** Two drawn strokes, `a` then `b`, that may be one printed stroke; its shape is the stroke of `paired` at the same place. */
type Pair = { a: number; b: number };
/** `next[i]`: the pair of stroke i and the one after it, -1 when they do not meet. */
type Drawing = Shape & { pairs: Pair[]; paired: Float64Array; next: Int32Array };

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

/** Strokes `a` and `b` of a shape as one line, written as stroke `at` of `out`. */
function join(shape: Shape, a: number, b: number, out: Float64Array, at: number): void {
  const line: XY[] = [];
  for (const stroke of [a, b]) {
    for (let p = 0; p < POINTS; p++) line.push([shape.s[stroke * SIZE + p * 2], shape.s[stroke * SIZE + p * 2 + 1]]);
  }
  resample(line).forEach(([x, y], p) => {
    out[at * SIZE + p * 2] = x;
    out[at * SIZE + p * 2 + 1] = y;
  });
}

function isBent({ s }: Shape, stroke: number): boolean {
  const at = stroke * SIZE;
  const last = at + SIZE - 2;
  const dx = s[last] - s[at];
  const dy = s[last + 1] - s[at + 1];
  const chord = dx * dx + dy * dy;
  let farthest = 0;
  for (let k = at; k < last; k += 2) farthest = max(farthest, abs(dx * (s[k + 1] - s[at + 1]) - dy * (s[k] - s[at])));
  return farthest > BENT * chord;
}

function candidate(character: PackedCharacter): Candidate {
  const shape = normalize(character.strokes);
  const joined = new Float64Array(max(0, shape.n - 1) * SIZE);
  for (let j = 0; j + 1 < shape.n; j++) join(shape, j, j + 1, joined, j);
  const bent: number[] = [];
  for (let j = 0; j < shape.n; j++) if (isBent(shape, j)) bent.push(j);
  return { ...shape, hanzi: character.hanzi, joined, bent };
}

function drawing(strokes: readonly (readonly XY[])[]): Drawing {
  const shape = normalize(strokes);
  const { n, s } = shape;
  const pairs: Pair[] = [];
  const next = new Int32Array(n).fill(-1);
  for (let a = 0; a < n; a++) {
    const end = a * SIZE + (POINTS - 1) * 2;
    for (let b = 0; b < n; b++) {
      const dx = s[end] - s[b * SIZE];
      const dy = s[end + 1] - s[b * SIZE + 1];
      if (a === b || sqrt(dx * dx + dy * dy) >= MEET) continue;
      if (b === a + 1) next[a] = pairs.length;
      pairs.push({ a, b });
    }
  }
  const paired = new Float64Array(pairs.length * SIZE);
  pairs.forEach(({ a, b }, at) => join(shape, a, b, paired, at));
  return { ...shape, pairs, paired, next };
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

/**
 * Order-free coarse cost: the mean distance of each stroke to its nearest on the other side, both ways. With more strokes
 * drawn than printed, also with one pair taken for a bent stroke (Q562), or 币 drawn in five strokes never got to `fine`.
 */
function coarse(d: Drawing, c: Candidate): number {
  const n = d.n;
  const m = c.n;
  const toPrinted = new Float64Array(n).fill(NONE);
  const toDrawn = new Float64Array(m).fill(NONE);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const cost = ends(d.s, i, c.s, j);
      toPrinted[i] = min(toPrinted[i], cost);
      toDrawn[j] = min(toDrawn[j], cost);
    }
  }
  let drawn = 0;
  let printed = 0;
  for (let i = 0; i < n; i++) drawn += toPrinted[i];
  for (let j = 0; j < m; j++) printed += toDrawn[j];
  let best = drawn / n + printed / m;
  if (n <= m) return best;
  for (let b = 0; b < c.bent.length; b++) {
    const j = c.bent[b];
    for (let k = 0; k < d.pairs.length; k++) {
      const pair = d.pairs[k];
      const cost = ends(d.paired, k, c.s, j);
      best = min(best, (drawn - toPrinted[pair.a] - toPrinted[pair.b] + cost) / (n - 1) + (printed - toDrawn[j] + min(toDrawn[j], cost)) / m);
    }
  }
  return best;
}

/** In-order alignment, then order-free pairing; the cheaper one, per stroke. A cost over `limit` need not be exact. */
function fine(d: Drawing, c: Candidate, limit: number): number {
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
      if (i < n && d.next[i] >= 0 && c.bent.includes(j)) D[(i + 2) * width + j + 1] = min(D[(i + 2) * width + j + 1], v + strokeCost(d.paired, d.next[i], c.s, j) + SPLIT);
      if (i < n) D[(i + 1) * width + j] = min(D[(i + 1) * width + j], v + SKIP);
      if (j < m) D[i * width + j + 1] = min(D[i * width + j + 1], v + SKIP);
    }
  }
  const ordered = D[n * width + m] / max(n, m);
  return min(ordered, orderFree(d, c, min(ordered, limit)));
}

// Hot loops use plain indices and typed arrays: Babel (Jest, the app bundle) turns tuple destructuring into a
// helper call per item, about 15 times slower than Node on the same code (Pha 2, measured).
function orderFree(d: Drawing, c: Candidate, limit: number): number {
  // Rows are the side with fewer strokes: each gets a partner, the strokes left over on the other side cost SKIP.
  const turned = d.n > c.n;
  const rows = turned ? c.n : d.n;
  const cols = turned ? d.n : c.n;
  const costs = new Float64Array(rows * cols);
  for (let i = 0; i < d.n; i++) {
    for (let j = 0; j < c.n; j++) costs[turned ? j * cols + i : i * cols + j] = strokeCost(d.s, i, c.s, j);
  }
  const apart = (cheapestPairing(costs, rows, cols) + SKIP * (cols - rows)) / cols;
  return (turned ? withOnePair(d, c, costs, min(apart, limit - ORDER_FEE)) : apart) + ORDER_FEE;
}

/**
 * The best pairing with one pair of drawn strokes taken for one bent printed stroke (Q562), per stroke, from the costs of
 * `orderFree` (a row per printed stroke, a column per drawn one). Only for more strokes drawn than printed: otherwise a
 * pair leaves one more to skip. Pairs that cannot come under `best` are passed over; it is returned when none does.
 * shortcut: one pair at a time; two bent strokes both split are left to the in-order pass. Upgrade if real samples show it.
 */
function withOnePair(d: Drawing, c: Candidate, costs: Float64Array, best: number): number {
  const skipped = SKIP * (d.n - 1 - c.n);
  let least = 0; // no pairing of the other strokes costs less than the nearest drawn stroke of each
  const nearestOf = new Float64Array(c.n);
  for (let j = 0; j < c.n; j++) {
    nearestOf[j] = NONE;
    for (let i = 0; i < d.n; i++) nearestOf[j] = min(nearestOf[j], costs[j * d.n + i]);
    least += nearestOf[j];
  }
  const rest = new Float64Array((c.n - 1) * (d.n - 2));
  for (let e = 0; e < c.bent.length; e++) {
    const j = c.bent[e];
    for (let k = 0; k < d.pairs.length; k++) {
      const { a, b } = d.pairs[k];
      const one = strokeCost(d.paired, k, c.s, j) + SPLIT + skipped;
      if ((one + least - nearestOf[j]) / (d.n - 1) >= best) continue;
      let at = 0;
      for (let row = 0; row < c.n; row++) {
        if (row === j) continue;
        for (let i = 0; i < d.n; i++) if (i !== a && i !== b) rest[at++] = costs[row * d.n + i];
      }
      best = min(best, (one + cheapestPairing(rest, c.n - 1, d.n - 2)) / (d.n - 1));
    }
  }
  return best;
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
      const d = drawing(strokes);
      const rough: { cost: number; c: Candidate }[] = [];
      for (let n = d.n - TOLERANCE; n <= d.n + TOLERANCE; n++) {
        const bucket = byCount.get(n) ?? [];
        for (let k = 0; k < bucket.length; k++) rough.push({ cost: coarse(d, bucket[k]), c: bucket[k] });
      }
      rough.sort((a, b) => a.cost - b.cost);
      const best: { cost: number; hanzi: string }[] = [];
      for (const { c } of rough.slice(0, KEEP)) {
        const limit = best.length < top ? NONE : best[top - 1].cost;
        const cost = fine(d, c, limit);
        if (cost >= limit) continue;
        best.push({ cost, hanzi: c.hanzi });
        best.sort((a, b) => a.cost - b.cost);
        best.length = min(best.length, top);
      }
      return best.map((r) => r.hanzi);
    },
  };
}

let shared: Recognizer | null = null;

/** The recognizer over the packed HSK 3.0 levels 1-9 characters, built on first use. */
export function handwritingRecognizer(): Recognizer {
  shared ??= createRecognizer(unpackMedians(MEDIANS_PACK));
  return shared;
}

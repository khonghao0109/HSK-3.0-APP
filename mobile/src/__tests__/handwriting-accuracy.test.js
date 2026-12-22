/**
 * @jest-environment node
 *
 * M7.5a (Q419, TL 11/12/2026): accuracy of the handwriting matcher on all 2970 characters, drawings made from their
 * own medians (src/handwriting/synthetic.ts), fixed seed. Thresholds: top-5 ≥ 98% clean, reverse, swap, join;
 * top-5 ≥ 95% drop; top-1 ≥ 97% clean. Step B1 (Q513, TL 16/12/2026), what the optimal pairing reaches, rounded down to
 * 0.5%: top-5 100% shuffle, ≥ 99.5% sloppy and sloppy-shuffle; top-1 ≥ 97% sloppy-shuffle, which the greedy pairing
 * before it does not reach. Q562, a bent stroke drawn as two: top-1 ≥ 98.5%, top-5
 * ≥ 99% split (90.40% and 96.90% on all characters before it), on every fourth character to keep npm test short, on all
 * of them with a report. Timing is reported only (HANDWRITING_REPORT=<file>, rewritten after each
 * case), never asserted. JS: writes the optional report file.
 */
const fs = require('node:fs');

const { handwritingRecognizer } = require('../handwriting/recognize');
const { DISTORTIONS, seeded, synthesize } = require('../handwriting/synthetic');

const { readStrokeRows } = require('../../scripts/stroke-source.cjs');

const rows = readStrokeRows();

const TOP5 = { clean: 0.98, reverse: 0.98, swap: 0.98, join: 0.98, drop: 0.95, shuffle: 1, sloppy: 0.995, 'sloppy-shuffle': 0.995, split: 0.99 };
const TOP1 = { clean: 0.97, 'sloppy-shuffle': 0.97, split: 0.985 };
// performance.now() is rounded to whole milliseconds here.
const now = () => Number(process.hrtime.bigint()) / 1e6;

describe('handwriting accuracy on HSK 3.0 levels 1-9 (2970 characters, every fourth for split)', () => {
  const recognizer = handwritingRecognizer();
  const results = {};

  it.each(DISTORTIONS)('%s', (kind) => {
    const random = seeded(20261211);
    let top1 = 0;
    let top5 = 0;
    const times = [];
    const measured = kind === 'split' && !process.env.HANDWRITING_REPORT ? rows.filter((_, i) => i % 4 === 0) : rows;
    for (const row of measured) {
      const drawing = synthesize(row.medians, kind, random);
      const start = now();
      const offered = recognizer.recognize(drawing);
      times.push(now() - start);
      if (offered[0] === row.character) top1++;
      if (offered.includes(row.character)) top5++;
    }
    times.sort((a, b) => a - b);
    results[kind] = {
      n: measured.length,
      top1: top1 / measured.length,
      top5: top5 / measured.length,
      meanms: times.reduce((sum, time) => sum + time, 0) / times.length,
      p50ms: times[Math.floor(times.length * 0.5)],
      p95ms: times[Math.floor(times.length * 0.95)],
    };
    if (process.env.HANDWRITING_REPORT) fs.writeFileSync(process.env.HANDWRITING_REPORT, JSON.stringify(results, null, 2));
    if (TOP1[kind]) expect(top1 / measured.length).toBeGreaterThanOrEqual(TOP1[kind]);
    expect(top5 / measured.length).toBeGreaterThanOrEqual(TOP5[kind]);
  }, 600_000);
});

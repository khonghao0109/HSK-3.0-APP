/**
 * @jest-environment node
 *
 * M7.5a (Q419, TL 11/12/2026): accuracy of the handwriting matcher on all 2970 characters, drawings made from their
 * own medians (src/handwriting/synthetic.ts), fixed seed. Thresholds: top-5 ≥ 98% clean, reverse, swap, join;
 * top-5 ≥ 95% drop; top-1 ≥ 97% clean. Timing is reported only (HANDWRITING_REPORT=<file>, rewritten after each
 * case), never asserted. JS: writes the optional report file.
 */
const fs = require('node:fs');

const { handwritingRecognizer } = require('../handwriting/recognize');
const { DISTORTIONS, seeded, synthesize } = require('../handwriting/synthetic');

const { readStrokeRows } = require('../../scripts/stroke-source.cjs');

const rows = readStrokeRows();

const TOP5 = { clean: 0.98, reverse: 0.98, swap: 0.98, join: 0.98, drop: 0.95 };
const TOP1_CLEAN = 0.97;

describe('handwriting accuracy on HSK 3.0 levels 1-9 (2970 characters)', () => {
  const recognizer = handwritingRecognizer();
  const results = {};

  it.each(DISTORTIONS)('%s', (kind) => {
    const random = seeded(20261211);
    let top1 = 0;
    let top5 = 0;
    const times = [];
    for (const row of rows) {
      const drawing = synthesize(row.medians, kind, random);
      const start = performance.now();
      const offered = recognizer.recognize(drawing);
      times.push(performance.now() - start);
      if (offered[0] === row.character) top1++;
      if (offered.includes(row.character)) top5++;
    }
    times.sort((a, b) => a - b);
    results[kind] = {
      n: rows.length,
      top1: top1 / rows.length,
      top5: top5 / rows.length,
      p50ms: times[Math.floor(times.length * 0.5)],
      p95ms: times[Math.floor(times.length * 0.95)],
    };
    if (process.env.HANDWRITING_REPORT) fs.writeFileSync(process.env.HANDWRITING_REPORT, JSON.stringify(results, null, 2));
    expect(top5 / rows.length).toBeGreaterThanOrEqual(TOP5[kind]);
    if (kind === 'clean') expect(top1 / rows.length).toBeGreaterThanOrEqual(TOP1_CLEAN);
  }, 600_000);
});

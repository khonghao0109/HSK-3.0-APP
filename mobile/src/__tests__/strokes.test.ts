import type { AuthSession } from '../auth/session';
import { loadWordStrokes, type StrokeCache } from '../learn/stroke-data';
import {
  matchStroke,
  medianLength,
  medianPath,
  type Point,
  resample,
  STROKE_TOLERANCE,
  toBoardPoint,
  toDataPoint,
} from '../learn/strokes';

jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test/api/v1' }));

// Expectations copied from the web specs (frontend/src/features/learner-lesson/{strokes,stroke-data}.spec.ts).
const horizontal: Point[] = [[100, 500], [500, 500], [900, 500]];
const vertical: Point[] = [[500, 800], [500, 100]];
const shift = (points: Point[], dy: number): Point[] => points.map(([x, y]) => [x, y + dy]);

describe('geometry', () => {
  it('builds path and length', () => {
    expect(medianPath([[0, 0], [3, 4], [3, 10]])).toBe('M 0 0 L 3 4 L 3 10');
    expect(medianLength([[0, 0], [3, 4], [3, 10]])).toBe(11);
  });

  it('resamples evenly by arc length', () => {
    expect(resample([[0, 0], [10, 0], [10, 10]], 5)).toEqual([[0, 0], [5, 0], [10, 0], [10, 5], [10, 10]]);
    expect(resample(horizontal)).toHaveLength(16);
  });

  it('board and data points are inverses', () => {
    expect(toDataPoint(100, 200)).toEqual([100, 700]);
    expect(toBoardPoint(toDataPoint(123, 456))).toEqual([123, 456]);
    expect(toDataPoint(...toBoardPoint([10, -50]))).toEqual([10, -50]);
  });
});

describe('matchStroke', () => {
  it('accepts a noisy stroke along the median', () => {
    const drawn: Point[] = [[110, 520], [300, 480], [500, 515], [700, 490], [890, 510]];
    expect(matchStroke(drawn, horizontal)).toEqual({ ok: true });
  });

  it('reports reversed strokes as direction', () => {
    expect(matchStroke([...horizontal].reverse(), horizontal)).toEqual({ ok: false, reason: 'direction' });
  });

  it('reports another stroke median as shape', () => {
    expect(matchStroke(vertical, horizontal)).toEqual({ ok: false, reason: 'shape' });
  });

  it('rejects taps and tiny strokes', () => {
    expect(matchStroke([[500, 500]], horizontal)).toEqual({ ok: false, reason: 'too-short' });
    expect(matchStroke([[500, 500], [530, 500]], horizontal)).toEqual({ ok: false, reason: 'too-short' });
  });

  it('accepts a short drawn dot against a short median', () => {
    expect(matchStroke([[405, 598], [438, 562]], [[400, 600], [440, 560]])).toEqual({ ok: true });
  });

  it('respects the mean distance boundary', () => {
    const limit = STROKE_TOLERANCE.meanDistance;
    expect(matchStroke(shift(horizontal, limit - 1), horizontal)).toEqual({ ok: true });
    expect(matchStroke(shift(horizontal, limit + 1), horizontal)).toEqual({ ok: false, reason: 'shape' });
  });
});

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const char = (hanzi: string) => ({ hanzi, strokeCount: 1, strokes: ['M 0 0 L 9 9 Z'], medians: [[[0, 0], [9, 9]]], sourceCode: 'MMAH' });
const missing = (hanzi: string) => ({ hanzi, strokeCount: null, strokes: null, medians: null, sourceCode: null });
const source = {
  code: 'MMAH',
  name: 'Make Me a Hanzi',
  version: 'v',
  license: 'Arphic Public License',
  attribution: 'Dữ liệu nét chữ: Make Me a Hanzi',
  referenceUrl: 'https://github.com/skishore/makemeahanzi',
};
const ok = (characters: unknown[], sources: unknown[] = [source]) =>
  new Response(JSON.stringify({ success: true, data: { characters, sources }, meta }), { status: 200 });
const api = (...answers: (Response | Error)[]) => {
  const request = jest.fn<Promise<Response>, Parameters<AuthSession['request']>>(async () => {
    const answer = answers.shift() ?? new Error('unexpected read');
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { request };
};
const load = (hanzi: string, ...answers: (Response | Error)[]) => loadWordStrokes(api(...answers), new Map(), hanzi);
const path = (hanzi: string) => `/dictionary/characters/strokes?hanzi=${encodeURIComponent(hanzi)}`;

describe('loadWordStrokes (G2d)', () => {
  it('keeps the word order, repeats included', async () => {
    const data = await load('你你们', ok([char('你'), char('们')]));
    expect(data?.characters.map((c) => c.hanzi)).toEqual(['你', '你', '们']);
    expect(data?.characters[0]).toEqual({ hanzi: '你', strokes: ['M 0 0 L 9 9 Z'], medians: [[[0, 0], [9, 9]]] });
    expect(data?.sources).toEqual([
      {
        code: 'MMAH',
        name: 'Make Me a Hanzi',
        license: 'Arphic Public License',
        attribution: 'Dữ liệu nét chữ: Make Me a Hanzi',
        referenceUrl: 'https://github.com/skishore/makemeahanzi',
      },
    ]);
  });

  it('is null when one character has no strokes', async () => {
    expect(await load('我们', ok([char('我'), missing('们')]))).toBeNull();
    expect(await load('我们', ok([char('我')]))).toBeNull();
  });

  it('is null for a malformed median or a stroke without its median', async () => {
    expect(await load('我', ok([{ ...char('我'), medians: [[[0, 'x']]] }]))).toBeNull();
    expect(await load('我', ok([{ ...char('我'), medians: [[[0, 0]]] }]))).toBeNull();
    expect(await load('我', ok([{ ...char('我'), strokes: ['M 0 0 Z', 'M 1 1 Z'] }]))).toBeNull();
  });

  it('drops a non-http link and falls back to the name without attribution', async () => {
    const data = await load('我', ok([char('我')], [{ ...source, license: null, attribution: null, referenceUrl: 'javascript:alert(1)' }]));
    expect(data?.sources).toEqual([{ code: 'MMAH', name: 'Make Me a Hanzi', license: null, attribution: 'Make Me a Hanzi', referenceUrl: null }]);
  });

  it('reads a word once per cache, failures included', async () => {
    const session = api(ok([char('我')]), new Response('{}', { status: 500 }));
    const cache: StrokeCache = new Map();
    expect(await loadWordStrokes(session, cache, '我')).not.toBeNull();
    expect(await loadWordStrokes(session, cache, '我')).not.toBeNull();
    expect(await loadWordStrokes(session, cache, '们')).toBeNull();
    expect(await loadWordStrokes(session, cache, '们')).toBeNull();
    expect(session.request.mock.calls.map((call) => call[0])).toEqual([path('我'), path('们')]);
  });

  it('never calls the network for text that is not 1 to 16 Han characters', async () => {
    const session = api();
    for (const text of ['', 'ok', '我ok', '我 们', '我'.repeat(17)])
      expect(await loadWordStrokes(session, new Map(), text)).toBeNull();
    expect(session.request).not.toHaveBeenCalled();
  });

  it('is null when the read throws', async () => {
    expect(await load('我', new Error('offline'))).toBeNull();
  });
});

/** Handwriting samples (Q512): the characters to write, the exported format, and the files on the phone. */
import { disk, fail } from '../../test-support/fake-files';
import { SAMPLE_CHARACTERS } from '../handwriting/sample-characters';
import { type HandwritingSample, makeSample, parseSamples, WRITER } from '../handwriting/sample-format';
import { allSamples, loadSamples, saveSample } from '../handwriting/sample-store';
import { MEDIANS_PACK } from '../handwriting/medians-pack';
import { unpackMedians } from '../handwriting/pack';

jest.mock('expo-file-system', () => jest.requireActual<typeof import('../../test-support/fake-files')>('../../test-support/fake-files'));

const drawn = [
  { points: [[10.04, 20], [30, 20.26]] as const, times: [5000, 5016.4] },
  { points: [[20, 5], [20, 60]] as const, times: [5400, 5450] },
];
const sample = (over: Partial<Parameters<typeof makeSample>[0]> = {}) =>
  makeSample({ hanzi: '十', writer: 'P1', mode: 'normal', platform: 'android', pad: { width: 358.4, height: 300 }, strokes: drawn, ...over });

beforeEach(() => {
  disk.clear();
  Object.assign(fail, { write: false, move: false, pick: false });
});

describe('SAMPLE_CHARACTERS', () => {
  it('is 150 different characters, each with its pinyin, all known to the matcher', () => {
    expect(SAMPLE_CHARACTERS).toHaveLength(150);
    expect(new Set(SAMPLE_CHARACTERS.map(({ hanzi }) => hanzi)).size).toBe(150);
    const known = new Set(unpackMedians(MEDIANS_PACK).map(({ hanzi }) => hanzi));
    for (const { hanzi, pinyin } of SAMPLE_CHARACTERS) {
      expect(known).toContain(hanzi);
      expect(pinyin).toMatch(/^[a-zāáǎàēéěèīíǐìōóǒòūúǔùüǚ]+$/);
    }
  });

  it('holds look-alikes and characters of 12 strokes or more', () => {
    const all = SAMPLE_CHARACTERS.map(({ hanzi }) => hanzi).join('');
    for (const group of ['人入八', '日目白自', '午牛千干', '己已', '请情晴睛清', '买卖头']) for (const c of group) expect(all).toContain(c);
    const strokes = new Map(unpackMedians(MEDIANS_PACK).map((c) => [c.hanzi, c.strokes.length]));
    expect(SAMPLE_CHARACTERS.filter(({ hanzi }) => (strokes.get(hanzi) ?? 0) >= 12).length).toBeGreaterThanOrEqual(25);
  });

  it('comes in the same mixed order for everyone', () => {
    expect(SAMPLE_CHARACTERS.slice(0, 12).map(({ hanzi }) => hanzi).join('')).toMatchInlineSnapshot(`"问短还跟睛完不已饿西了年"`);
  });
});

describe('the sample format', () => {
  it('holds the points with their time since the first touch, and nothing about the phone or the person', () => {
    expect(sample()).toEqual({
      schemaVersion: 1,
      hanzi: '十',
      writer: 'P1',
      mode: 'normal',
      platform: 'android',
      pad: { width: 358.4, height: 300 },
      strokes: [
        [[10, 20, 0], [30, 20.3, 16]],
        [[20, 5, 400], [20, 60, 450]],
      ],
    });
  });

  it('reads back what it wrote', () => {
    const samples = [sample(), sample({ mode: 'wrong-order', platform: 'ios' })];
    expect(parseSamples(JSON.stringify(samples))).toEqual(samples);
  });

  it.each<[string, object]>([
    ['another schema', { schemaVersion: 2 }],
    ['two characters', { hanzi: '十八' }],
    ['a name for the writer', { writer: 'Lan' }],
    ['an unknown mode', { mode: 'fast' }],
    ['an unknown platform', { platform: 'web' }],
    ['a pad without a size', { pad: { width: 0, height: 300 } }],
    ['no stroke', { strokes: [] }],
    ['an empty stroke', { strokes: [[]] }],
    ['a point without its time', { strokes: [[[1, 2]]] }],
    ['a point that is not a number', { strokes: [[[1, null, 0]]] }],
    ['time running back', { strokes: [[[1, 2, 0], [1, 3, 20]], [[1, 2, 10]]] }],
    ['a first touch that is not time 0', { strokes: [[[1, 2, 5]]] }],
    ['a field that is not in the schema', { deviceId: 'abc' }],
  ])('refuses %s', (_what, over) => {
    expect(() => parseSamples(JSON.stringify([{ ...sample(), ...over }]))).toThrow(/sample 1/);
  });

  it('refuses a file that is not a list of samples', () => {
    expect(() => parseSamples('{}')).toThrow();
    expect(() => parseSamples('[{"schemaVersion":1')).toThrow();
  });

  it.each(['P1', 'A12'])('takes %s as a writer', (code) => expect(code).toMatch(WRITER));
  it.each(['', 'P', '1', 'p1', 'P123', 'P0', 'P01', 'Lan', 'P1/..'])('does not take "%s" as a writer', (code) => expect(code).not.toMatch(WRITER));
});

describe('the files on the phone', () => {
  it('keeps every writer and mode apart, sample after sample', () => {
    saveSample(sample());
    saveSample(sample({ hanzi: '八' }));
    saveSample(sample({ mode: 'wrong-order' }));
    saveSample(sample({ writer: 'P2' }));
    expect(loadSamples('P1', 'normal').map((s) => s.hanzi)).toEqual(['十', '八']);
    expect(loadSamples('P1', 'wrong-order')).toHaveLength(1);
    expect(loadSamples('P3', 'normal')).toEqual([]);
    expect(allSamples()).toHaveLength(4);
    expect([...disk.keys()].sort()).toEqual(['P1-normal', 'P1-wrong-order', 'P2-normal'].map((name) => `file:///data/documents/handwriting-samples/${name}.json`));
  });

  it('writes a character again in place of the first try', () => {
    saveSample(sample());
    saveSample(sample({ strokes: drawn.slice(0, 1) }));
    expect(loadSamples('P1', 'normal').map((s) => s.strokes.length)).toEqual([1]);
  });

  it('keeps the samples already there when the new file is cut short', () => {
    saveSample(sample());
    fail.write = true;
    expect(() => saveSample(sample({ hanzi: '八' }))).toThrow();
    expect(loadSamples('P1', 'normal').map((s) => s.hanzi)).toEqual(['十']);
    // The half-written file is not taken for samples.
    expect(allSamples()).toHaveLength(1);
  });

  it('finds every sample again when the app stops between deleting the old file and naming the new one', () => {
    saveSample(sample());
    fail.move = true;
    expect(() => saveSample(sample({ hanzi: '八' }))).toThrow();
    fail.move = false;
    expect([...disk.keys()]).toEqual(['file:///data/documents/handwriting-samples/P1-normal.json.tmp']);
    expect(loadSamples('P1', 'normal').map((s) => s.hanzi)).toEqual(['十', '八']);
    expect(allSamples()).toHaveLength(2);
    saveSample(sample({ hanzi: '千' }));
    expect(loadSamples('P1', 'normal').map((s) => s.hanzi)).toEqual(['十', '八', '千']);
    expect(allSamples()).toHaveLength(3);
  });

  it('still has them when the save after that one is cut short too', () => {
    saveSample(sample());
    fail.move = true;
    expect(() => saveSample(sample({ hanzi: '八' }))).toThrow();
    Object.assign(fail, { move: false, write: true });
    expect(() => saveSample(sample({ hanzi: '千' }))).toThrow();
    expect(loadSamples('P1', 'normal').map((s) => s.hanzi)).toEqual(['十', '八']);
  });

  it('starts empty after a first save that was cut short', () => {
    fail.write = true;
    expect(() => saveSample(sample())).toThrow();
    expect(loadSamples('P1', 'normal')).toEqual([]);
    expect(allSamples()).toEqual([]);
  });

  it('refuses a sample that could not be read back, so one bad sample never spoils the file', () => {
    saveSample(sample());
    expect(() => saveSample(sample({ hanzi: '八', pad: { width: 0, height: 0 } }))).toThrow();
    expect(loadSamples('P1', 'normal').map((s) => s.hanzi)).toEqual(['十']);
  });

  it('does not write over a file it cannot read', () => {
    const uri = 'file:///data/documents/handwriting-samples/P1-normal.json';
    disk.set(uri, '[{"broken"');
    expect(() => saveSample(sample())).toThrow();
    expect(disk.get(uri)).toBe('[{"broken"');
  });

  it('is empty before the first sample', () => {
    expect(allSamples()).toEqual<HandwritingSample[]>([]);
  });
});

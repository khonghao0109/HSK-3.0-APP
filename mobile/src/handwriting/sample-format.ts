/**
 * The handwriting sample file (Q512): a JSON list of samples, each complete in itself, so files of several people can
 * be joined. Nothing in it tells who wrote (only the code the PO gave) or on which phone (only ios or android).
 * Nothing is imported at run time: Node also loads this file to check the exported samples (mobile/README.md).
 */
import type { Point } from '../learn/strokes';

const SCHEMA_VERSION = 1;
const MODES = ['normal', 'wrong-order'] as const;
const PLATFORMS = ['ios', 'android'] as const;
/** One letter and a number (P1, not P01): there is no room for a name, and it is safe in a file name. */
export const WRITER = /^[A-Z][1-9]\d?$/;

export type SampleMode = (typeof MODES)[number];
/** x and y from the top left of the pad, in pad units; ms since the first touch of the character. */
type TimedPoint = [x: number, y: number, t: number];
export type HandwritingSample = {
  schemaVersion: typeof SCHEMA_VERSION;
  hanzi: string;
  writer: string;
  mode: SampleMode;
  platform: (typeof PLATFORMS)[number];
  pad: { width: number; height: number };
  strokes: TimedPoint[][];
};
/** A stroke as the pad gives it: `times` has the time of each point, on the phone's own clock. */
export type DrawnStroke = { points: readonly Point[]; times: readonly number[] };

const tenth = (value: number) => Math.round(value * 10) / 10;

export function makeSample({ strokes, ...about }: Omit<HandwritingSample, 'schemaVersion' | 'strokes'> & { strokes: readonly DrawnStroke[] }): HandwritingSample {
  const start = strokes[0]?.times[0] ?? 0;
  return {
    schemaVersion: SCHEMA_VERSION,
    ...about,
    strokes: strokes.map(({ points, times }) => points.map(([x, y], i): TimedPoint => [tenth(x), tenth(y), Math.round(times[i] - start)])),
  };
}

const FIELDS = ['hanzi', 'mode', 'pad', 'platform', 'schemaVersion', 'strokes', 'writer'];
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isOneOf = <T>(list: readonly T[], value: unknown) => (list as readonly unknown[]).includes(value);

function isStrokes(value: unknown): boolean {
  if (!Array.isArray(value) || value.length === 0) return false;
  if (!value.every((stroke) => Array.isArray(stroke) && stroke.length > 0)) return false;
  const points = value.flat() as unknown[];
  if (!points.every((point) => Array.isArray(point) && point.length === 3 && point.every(isNumber))) return false;
  const times = (points as TimedPoint[]).map(([, , t]) => t);
  return times[0] === 0 && times.every((t, i) => i === 0 || t >= times[i - 1]);
}

function isSample(value: unknown): value is HandwritingSample {
  if (typeof value !== 'object' || value === null) return false;
  const sample = value as Record<string, unknown>;
  const pad = sample.pad as Record<string, unknown> | null | undefined;
  return (
    Object.keys(sample).sort().join() === FIELDS.join() &&
    sample.schemaVersion === SCHEMA_VERSION &&
    typeof sample.hanzi === 'string' &&
    /^\p{Script=Han}$/u.test(sample.hanzi) &&
    typeof sample.writer === 'string' &&
    WRITER.test(sample.writer) &&
    isOneOf(MODES, sample.mode) &&
    isOneOf(PLATFORMS, sample.platform) &&
    isNumber(pad?.width) &&
    pad.width > 0 &&
    isNumber(pad.height) &&
    pad.height > 0 &&
    isStrokes(sample.strokes)
  );
}

/** The samples of a file; throws, naming the first bad one, when anything is not in the format. */
export function parseSamples(json: string): HandwritingSample[] {
  const list: unknown = JSON.parse(json);
  if (!Array.isArray(list)) throw new Error('not a list of samples');
  return list.map((value: unknown, i) => {
    if (!isSample(value)) throw new Error(`sample ${i + 1} is not in the format`);
    return value;
  });
}

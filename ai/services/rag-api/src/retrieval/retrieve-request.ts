import { isSourceType, type SourceType } from '../source-types';

export type RetrieveRequest = {
  query: string;
  /** `null`: no filter. A list keeps only rows of these levels. */
  levels: string[] | null;
  types: SourceType[] | null;
  topK: number;
};

const ALLOWED_KEYS = new Set(['query', 'levels', 'types', 'topK']);
/** The exact level codes, lowest first; HSK 3.0 has one band for 7 to 9. */
export const LEVELS = [
  'HSK1',
  'HSK2',
  'HSK3',
  'HSK4',
  'HSK5',
  'HSK6',
  'HSK7_9',
];
export const MAX_QUERY_CHARS = 1000;
const MAX_TOP_K = 20;
export const DEFAULT_TOP_K = 5;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const isLevel = (value: unknown): value is string =>
  LEVELS.some((level) => level === value);
const isListOf = <T>(
  value: unknown,
  accept: (item: unknown) => item is T,
): value is T[] =>
  Array.isArray(value) && value.length > 0 && value.every(accept);

/**
 * Body of `POST /internal/v1/retrieve`, checked against an allowlist
 * (ADR-010 §3: nothing that identifies a person reaches rag-api). Returns
 * `null` for anything else; the caller answers without echoing the input.
 */
export function parseRetrieveBody(body: unknown): RetrieveRequest | null {
  if (!isRecord(body)) return null;
  if (!Object.keys(body).every((key) => ALLOWED_KEYS.has(key))) return null;

  const query = typeof body.query === 'string' ? body.query.trim() : '';
  if (query.length < 1 || query.length > MAX_QUERY_CHARS) return null;

  let levels: string[] | null = null;
  if (body.levels !== undefined) {
    if (!isListOf(body.levels, isLevel) || body.levels.length > LEVELS.length)
      return null;
    levels = body.levels;
  }
  let types: SourceType[] | null = null;
  if (body.types !== undefined) {
    if (
      !isListOf(body.types, isSourceType) ||
      new Set(body.types).size !== body.types.length
    )
      return null;
    types = body.types;
  }
  const topK = body.topK ?? DEFAULT_TOP_K;
  if (
    body.topK === null ||
    typeof topK !== 'number' ||
    !Number.isInteger(topK) ||
    topK < 1 ||
    topK > MAX_TOP_K
  )
    return null;
  return { query, levels, types, topK };
}

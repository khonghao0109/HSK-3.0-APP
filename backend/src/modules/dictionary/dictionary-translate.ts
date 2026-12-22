import { segmentForLevel } from '../content-levels/level-vocabulary';
import { classifyDictionaryQuery } from './dictionary-search-query';

/** Q569: what `GET /dictionary/translate` asks Google Dịch for. */
export type TranslateRequest = {
  query: string;
  sourceLang: 'auto';
  targetLang: 'zh-CN' | 'vi';
};

/**
 * Same rules as search (NFC, trim, 1–64 characters, the same alphabet):
 * a query search refuses is never sent out. Han → Vietnamese, else → Chinese.
 */
export function translateRequest(raw: unknown): TranslateRequest | null {
  const kind = classifyDictionaryQuery(raw).kind;
  if (kind === 'invalid' || typeof raw !== 'string') return null;
  return {
    query: raw.normalize('NFC').trim(),
    sourceLang: 'auto',
    targetLang: kind === 'hanzi' ? 'vi' : 'zh-CN',
  };
}

/**
 * Reads `translate_a/single?dt=t`: `[[[translated, original, …], …], _, detected]`.
 * Throws on any other shape; the body is untrusted.
 */
export function parseGoogleTranslation(body: unknown): {
  text: string;
  detected: string | null;
} {
  if (!Array.isArray(body) || !Array.isArray(body[0]) || body[0].length === 0)
    throw new Error('translation body has no segments');
  const text = (body[0] as unknown[])
    .map((segment) => {
      if (!Array.isArray(segment) || typeof segment[0] !== 'string')
        throw new Error('translation segment has no text');
      return segment[0];
    })
    .join('')
    .trim();
  if (text === '') throw new Error('translation is empty');
  const detected =
    typeof body[2] === 'string' && /^[a-zA-Z-]{2,12}$/.test(body[2])
      ? body[2]
      : null;
  return { text, detected };
}

export type TranslateWordEntry = {
  id: number;
  hanzi: string;
  /** Numbered (`pinyinTone`, e.g. "bi4 an1") when the word has it; clients add the tone marks. */
  pinyin: string;
  /** Lowest published Level `orderIndex`; null without one. */
  levelOrder: number | null;
};

export type TranslateWord = { id: number; hanzi: string; pinyin: string };

/** Longest dictionary word tried when segmenting a translation. */
const MAX_WORD_LENGTH = 8;
const HAN_RUN = /[\p{Script=Han}〇]+/gu;

/**
 * Segments the Han runs of `text` into public dictionary words with the same
 * `segmentForLevel` the video subtitles use (fewest unknown characters, then
 * fewest words). Pinyin is joined from those words; an unknown piece adds none.
 */
export async function segmentChinese(
  text: string,
  lookup: (candidates: readonly string[]) => Promise<TranslateWordEntry[]>,
): Promise<{ pinyin: string; words: TranslateWord[] }> {
  const runs = [...text.matchAll(HAN_RUN)].map((match) => match[0]);
  if (runs.length === 0) return { pinyin: '', words: [] };

  const candidates = new Set<string>();
  for (const run of runs) {
    const chars = [...run];
    for (let start = 0; start < chars.length; start += 1)
      for (
        let end = start + 1;
        end <= Math.min(chars.length, start + MAX_WORD_LENGTH);
        end += 1
      )
        candidates.add(chars.slice(start, end).join(''));
  }
  const best = new Map<string, TranslateWordEntry>();
  for (const entry of await lookup([...candidates])) {
    const kept = best.get(entry.hanzi);
    if (!kept || lowerLevelFirst(entry, kept) < 0) best.set(entry.hanzi, entry);
  }

  const known = new Set(best.keys());
  const empty = { levelOf: new Map(), maxLength: 1 };
  const pinyin: string[] = [];
  const words = new Map<number, TranslateWord>();
  for (const run of runs) {
    for (const piece of segmentForLevel(run, 'HSK7-9', empty, known)) {
      const entry = piece.allowed ? best.get(piece.text) : undefined;
      if (!entry) continue;
      pinyin.push(entry.pinyin);
      words.set(entry.id, {
        id: entry.id,
        hanzi: entry.hanzi,
        pinyin: entry.pinyin,
      });
    }
  }
  return { pinyin: pinyin.join(' '), words: [...words.values()] };
}

function lowerLevelFirst(a: TranslateWordEntry, b: TranslateWordEntry) {
  return (
    (a.levelOrder ?? Number.MAX_SAFE_INTEGER) -
      (b.levelOrder ?? Number.MAX_SAFE_INTEGER) || a.id - b.id
  );
}

/**
 * Bounded in-process cache with a TTL; the oldest entry goes first.
 * shortcut: lost on restart and not shared between replicas; move it to a
 * PostgreSQL table when the demo runs more than one backend replica.
 */
export class TranslationCache<T> {
  private readonly entries = new Map<string, { value: T; expiresAt: number }>();

  constructor(
    private readonly capacity: number,
    private readonly ttlMs: number,
  ) {}

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt > now) return entry.value;
    this.entries.delete(key);
    return undefined;
  }

  set(key: string, value: T, now = Date.now()): void {
    this.entries.delete(key);
    if (this.entries.size >= this.capacity) {
      const oldest = this.entries.keys().next();
      if (!oldest.done) this.entries.delete(oldest.value);
    }
    this.entries.set(key, { value, expiresAt: now + this.ttlMs });
  }
}

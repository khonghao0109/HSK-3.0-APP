import type { WordMeaningDraftItem, WordMeaningInput } from './word-meanings';

/**
 * Provider adapter of rag-api (ADR-010 §4). Callers know this interface only,
 * so the provider can change without touching the backend or the apps.
 */
export interface ChatProvider {
  /** Streams one answer. Aborting `signal` stops it with the signal's reason. */
  chat(input: ChatInput, signal: AbortSignal): AsyncIterable<ChatChunk>;
  embed(
    texts: readonly EmbedText[],
    kind: 'query' | 'document',
    signal: AbortSignal,
  ): Promise<number[][]>;
  /**
   * Drafts the subtitles of a public YouTube video (M3.8d, Q561), without the
   * lines outside the video; the backend checks the order and the rest.
   */
  draftVideoSubtitles(
    youtubeUrl: string,
    signal: AbortSignal,
  ): Promise<VideoSubtitleDraft>;
  /**
   * Drafts a Vietnamese meaning for each word (M1.2c, Q567); rows that do not
   * match a word sent are left out and counted.
   */
  draftWordMeanings(
    words: readonly WordMeaningInput[],
    signal: AbortSignal,
  ): Promise<WordMeaningDraft>;
}

export type WordMeaningDraft = {
  items: WordMeaningDraftItem[];
  /** Rows left out: unreadable, repeated, or for a word not sent. */
  dropped: number;
  /** Words sent without a row. */
  missing: number;
  attempts: number;
  inputTokens: number;
  outputTokens: number;
  fallback?: Fallback;
};

/**
 * What the last attempt ran on besides the main key and model (Q571): `key2`
 * to `key4` (the fallback keys in order), `model`, or both as `key2+model`.
 * Only the position of a key, never the key. Absent: the main key and model.
 */
export type Fallback = string;

export type VideoSubtitleDraftLine = {
  startMs: number;
  endMs: number;
  hanzi: string;
  pinyin: string | null;
  meaningVi: string | null;
};
export type VideoSubtitleDraft = {
  lines: VideoSubtitleDraftLine[];
  /** Partly the model's own word (video-segments.ts). */
  durationSeconds: number;
  /** Lines left out: they start outside the video or have no readable time. */
  droppedLines: number;
  /** Provider requests, the refused ones included. */
  attempts: number;
  inputTokens: number;
  outputTokens: number;
  fallback?: Fallback;
};

/**
 * A text to embed. A document can come with its title, which is embedded with
 * it (ADR-010 §2); a query has no title, so only its text counts.
 */
export type EmbedText = string | { title: string; text: string };

export type ChatInput = {
  system: string;
  turns: { role: 'user' | 'model'; text: string }[];
  maxOutputTokens: number;
};

export type ChatChunk =
  | { type: 'delta'; text: string }
  /**
   * Always last. `attempts` counts provider calls of this turn, for the project
   * counter (chat-spec §4, §6.2); ADR-010 §4 predates that field.
   */
  | {
      type: 'usage';
      inputTokens: number;
      outputTokens: number;
      attempts: number;
      fallback?: Fallback;
    };

export type ProviderErrorCode =
  | 'rate_limited' // per-minute or per-second limit; may carry retryAfterMs
  | 'quota_exhausted' // daily quota used up
  | 'blocked' // stopped by the provider's safety layer
  | 'timeout'
  | 'unavailable' // 5xx, network
  | 'misconfigured' // bad key, verification required, bad request
  /** Subtitle drafts only: private, missing, refused or too long a video. */
  | 'video_unsupported';

/**
 * The only error a provider throws, apart from the caller's own abort reason.
 * The message is a fixed string: upstream text can echo a key or a prompt.
 */
export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    readonly attempts: number,
    readonly retryAfterMs?: number,
    /** HTTP status and the provider's error name, for the log. */
    readonly upstream?: string,
    /** Absent when the call ended on the main key and model. */
    readonly fallback?: Fallback,
  ) {
    super(`provider error: ${code}`);
    this.name = 'ProviderError';
  }
}

export const CHAT_PROVIDER = Symbol('CHAT_PROVIDER');

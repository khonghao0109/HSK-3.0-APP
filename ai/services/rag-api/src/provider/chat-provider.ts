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
}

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
    };

export type ProviderErrorCode =
  | 'rate_limited' // per-minute or per-second limit; may carry retryAfterMs
  | 'quota_exhausted' // daily quota used up
  | 'blocked' // stopped by the provider's safety layer
  | 'timeout'
  | 'unavailable' // 5xx, network
  | 'misconfigured'; // bad key, verification required, bad request

/**
 * The only error a provider throws, apart from the caller's own abort reason.
 * The message is a fixed string: upstream text can echo a key or a prompt.
 */
export class ProviderError extends Error {
  constructor(
    readonly code: ProviderErrorCode,
    readonly attempts: number,
    readonly retryAfterMs?: number,
  ) {
    super(`provider error: ${code}`);
    this.name = 'ProviderError';
  }
}

export const CHAT_PROVIDER = Symbol('CHAT_PROVIDER');

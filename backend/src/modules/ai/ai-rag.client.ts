import { Inject, Injectable, Logger } from '@nestjs/common';

import { AI_CHAT_CONFIG, type AiChatConfig } from './ai-chat-config';
import type { RagRequest } from './ai-rag-payload';

/** ADR-010 §4. */
export const PROVIDER_ERROR_CODES = [
  'rate_limited',
  'quota_exhausted',
  'blocked',
  'timeout',
  'unavailable',
  'misconfigured',
] as const;
export type ProviderErrorCode = (typeof PROVIDER_ERROR_CODES)[number];

/** chat-spec §6.2. `result` and `error` end the stream. */
export type RagEvent =
  | { type: 'delta'; text: string }
  | {
      type: 'result';
      sourceKeys: string[];
      refused: boolean;
      actionIds: string[];
      attempts: number;
      usage: { inputTokens: number; outputTokens: number };
    }
  | {
      type: 'error';
      code: ProviderErrorCode;
      attempts: number;
      retryAfterMs?: number;
    };

/**
 * rag-api is another process: an undelimited line or an answer longer than
 * this (UTF-16 units; a real answer is at most 600 tokens) is a broken stream.
 */
const MAX_RAG_CHARS = 32_768;

/** A failure of the call itself: the one provider attempt is already counted. */
const failure = (code: ProviderErrorCode): RagEvent => ({
  type: 'error',
  code,
  attempts: 1,
});

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** `null` for anything that is not exactly a RagEvent. */
export function parseRagEvent(json: string): RagEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const event = value as Record<string, unknown>;
  if (event.type === 'delta')
    return typeof event.text === 'string'
      ? { type: 'delta', text: event.text }
      : null;
  if (event.type === 'result') {
    const usage = event.usage as Record<string, unknown> | null | undefined;
    return isStrings(event.sourceKeys) &&
      typeof event.refused === 'boolean' &&
      isStrings(event.actionIds) &&
      isCount(event.attempts) &&
      typeof usage === 'object' &&
      usage !== null &&
      isCount(usage.inputTokens) &&
      isCount(usage.outputTokens)
      ? {
          type: 'result',
          sourceKeys: event.sourceKeys,
          refused: event.refused,
          actionIds: event.actionIds,
          attempts: event.attempts,
          usage: {
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
          },
        }
      : null;
  }
  if (event.type === 'error') {
    const code = PROVIDER_ERROR_CODES.find((known) => known === event.code);
    if (code === undefined || !isCount(event.attempts)) return null;
    return {
      type: 'error',
      code,
      attempts: event.attempts,
      ...(isCount(event.retryAfterMs)
        ? { retryAfterMs: event.retryAfterMs }
        : {}),
    };
  }
  return null;
}

/**
 * The class of a failed call, for the log: a message could carry the URL or a
 * piece of the payload. `.name` is read off the value, `instanceof Error` does
 * not hold for errors of another realm.
 */
export const errorClass = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'name' in error
    ? String(error.name).replace(/[^A-Za-z]/gu, '')
    : typeof error;

/**
 * The only caller of `rag-api` `POST /internal/v1/chat`. It always ends with
 * a `result` or an `error` event, except when `signal` (the learner went
 * away) aborted the call: then it just ends.
 */
@Injectable()
export class AiRagClient {
  private readonly logger = new Logger(AiRagClient.name);

  constructor(@Inject(AI_CHAT_CONFIG) private readonly config: AiChatConfig) {}

  async *chat(
    payload: RagRequest,
    signal: AbortSignal,
  ): AsyncGenerator<RagEvent, void, undefined> {
    const { ragUrl, ragSecret, ragTimeoutMs } = this.config;
    // The gateway refuses before it reserves when these are missing. Never
    // `misconfigured`: that code is the adapter's and switches the chat off.
    if (ragUrl === undefined || ragSecret === undefined) {
      yield failure('unavailable');
      return;
    }
    const timeout = AbortSignal.timeout(ragTimeoutMs);
    try {
      const response = await fetch(new URL('/internal/v1/chat', ragUrl), {
        method: 'POST',
        headers: {
          accept: 'text/event-stream',
          'content-type': 'application/json',
          'x-internal-secret': ragSecret,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.any([signal, timeout]),
        // A redirect would send the secret and the payload somewhere else.
        redirect: 'error',
      });
      if (!response.ok || response.body === null) {
        await response.body?.cancel();
        // The backend's own secret is wrong: the operator's to fix, and no
        // reason to switch the chat off for good (chat-spec §5).
        if (response.status === 401 || response.status === 403)
          this.logger.error(
            `rag-api refused the shared secret (code=rag_secret_refused status=${String(response.status)})`,
          );
        yield failure('unavailable');
        return;
      }
      const decoder = new TextDecoder();
      let buffered = '';
      let answered = 0;
      for await (const chunk of response.body) {
        buffered += decoder.decode(chunk, { stream: true });
        const lines = buffered.split(/\r?\n/u);
        buffered = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const parsed = parseRagEvent(line.slice(5));
          if (parsed?.type === 'delta') answered += parsed.text.length;
          const event = answered > MAX_RAG_CHARS ? null : parsed;
          yield event ?? failure('unavailable');
          if (event === null || event.type !== 'delta') return;
        }
        if (buffered.length > MAX_RAG_CHARS) {
          yield failure('unavailable');
          return;
        }
      }
      yield failure('unavailable');
    } catch (error) {
      if (signal.aborted) return;
      if (timeout.aborted) {
        yield failure('timeout');
        return;
      }
      this.logger.error(
        `rag-api call failed (code=rag_call_failed error=${errorClass(error)})`,
      );
      yield failure('unavailable');
    }
  }
}

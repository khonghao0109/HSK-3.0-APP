import { setTimeout as delay } from 'node:timers/promises';

import type { ThinkingLevel } from '../config/env';
import {
  type ChatChunk,
  type ChatInput,
  type ChatProvider,
  type EmbedText,
  ProviderError,
  type ProviderErrorCode,
} from './chat-provider';

/**
 * Gemini adapter over REST with Node's `fetch` (ADR-008 §6: no SDK, no
 * framework). Shapes follow the official docs read on 2026-12-07:
 *   https://ai.google.dev/gemini-api/docs/interactions
 *   https://ai.google.dev/gemini-api/docs/streaming
 *   https://ai.google.dev/gemini-api/docs/safety-settings
 *   https://ai.google.dev/gemini-api/docs/api-errors
 *   https://ai.google.dev/gemini-api/docs/embeddings
 *   https://ai.google.dev/gemini-api/docs/thinking (read 2026-12-08)
 * The key travels in the `x-goog-api-key` header, never in a URL, and nothing
 * here logs. No test calls Google.
 */
export type GeminiProviderOptions = {
  apiKey: string;
  chatModel: string;
  /**
   * `generation_config.thinking_level`. Unset sends nothing: the documented
   * default of the intended model (gemini-3.5-flash-lite) is already
   * `minimal`, and `minimal` is not supported by every model.
   */
  thinkingLevel?: ThinkingLevel;
  embeddingModel: string;
  embeddingDimensions: number;
  baseUrl?: string;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  /** Wait between the two attempts; aborts with the signal. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<unknown>;
  firstTokenTimeoutMs?: number;
  totalTimeoutMs?: number;
};

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';
const MAX_ATTEMPTS = 2;
/** A rate limit that asks for more than this is reported, not waited out. */
const SHORT_RETRY_AFTER_MS = 2_000;
const RETRY_BASE_MS = 500;
const RETRY_JITTER_MS = 250;

/** Defaults are off for Gemini 2.5 and later, so every category is set. */
const SAFETY_SETTINGS = [
  'harassment',
  'hate_speech',
  'sexually_explicit',
  'dangerous_content',
  'jailbreak',
].map((type) => ({ type, threshold: 'block_medium_and_above' }));

const BLOCKED = new Set([
  'safety',
  'jailbreak',
  'recitation',
  'language',
  'prohibited_content',
  'spii',
  'blocklist',
  'content_blocked',
  'image_safety',
  'image_prohibited_content',
  'image_recitation',
  'image_other',
]);
/** Interactions codes (snake_case) and google.rpc statuses, lowercased. */
const BY_CODE: Record<string, ProviderErrorCode> = {
  rate_limit_exceeded: 'rate_limited',
  too_many_requests: 'rate_limited',
  resource_exhausted: 'rate_limited',
  quota_exceeded: 'quota_exhausted',
  deadline_exceeded: 'timeout',
  gateway_timeout: 'timeout',
  api_error: 'unavailable',
  internal: 'unavailable',
  service_unavailable: 'unavailable',
  unavailable: 'unavailable',
  aborted: 'unavailable',
  cancelled: 'unavailable',
  authentication: 'misconfigured',
  unauthenticated: 'misconfigured',
  permission_denied: 'misconfigured',
  payment_required: 'misconfigured',
  invalid_request: 'misconfigured',
  invalid_argument: 'misconfigured',
  failed_precondition: 'misconfigured',
  parameter_unknown: 'misconfigured',
  out_of_range: 'misconfigured',
  not_found: 'misconfigured',
  model_not_found: 'misconfigured',
  unimplemented: 'misconfigured',
  missing_thought_signature: 'misconfigured',
};

type Failure = { code: ProviderErrorCode; retryAfterMs?: number };
/** Thrown inside one attempt; `chat`/`embed` turn it into a ProviderError. */
class AttemptError extends Error {
  constructor(readonly failure: Failure) {
    super(failure.code);
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const str = (value: unknown): string =>
  typeof value === 'string' ? value : '';

function classify(status: number, error: unknown): ProviderErrorCode {
  const detail = isRecord(error) ? error : {};
  const name = (str(detail.code) || str(detail.status)).toLowerCase();
  if (BLOCKED.has(name)) return 'blocked';
  // generateContent-family endpoints (embeddings) answer RESOURCE_EXHAUSTED for
  // both limits; a per-day quota id is the only hint. Not documented: verify
  // with a real key (M7.4c6).
  if (name === 'resource_exhausted' && /PerDay/i.test(JSON.stringify(detail)))
    return 'quota_exhausted';
  const known = BY_CODE[name];
  if (known) return known;
  if (status === 429) return 'rate_limited';
  if (status === 504 || status === 408) return 'timeout';
  if (status >= 500) return 'unavailable';
  return status >= 400 ? 'misconfigured' : 'unavailable';
}

function retryAfterMs(response: Response): number | undefined {
  const header = response.headers.get('retry-after');
  if (!header) return undefined;
  // Either delta-seconds or an HTTP-date (RFC 9110 §10.2.3).
  const seconds = Number(header);
  const ms = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(header) - Date.now();
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
}

const isRetryable = ({ code, retryAfterMs: wait }: Failure): boolean =>
  // A long wait is reported to the caller with retryAfterMs, not slept through.
  (code === 'unavailable' || code === 'rate_limited') &&
  (wait ?? 0) <= SHORT_RETRY_AFTER_MS;

export class GeminiProvider implements ChatProvider {
  private readonly baseUrl: string;
  private readonly fetch: NonNullable<GeminiProviderOptions['fetch']>;
  private readonly sleep: NonNullable<GeminiProviderOptions['sleep']>;
  private readonly firstTokenTimeoutMs: number;
  private readonly totalTimeoutMs: number;

  constructor(private readonly options: GeminiProviderOptions) {
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.sleep =
      options.sleep ?? ((ms, signal) => delay(ms, undefined, { signal }));
    this.firstTokenTimeoutMs = options.firstTokenTimeoutMs ?? 10_000;
    this.totalTimeoutMs = options.totalTimeoutMs ?? 45_000;
  }

  async *chat(input: ChatInput, signal: AbortSignal): AsyncIterable<ChatChunk> {
    // One deadline for the whole turn, retries included.
    const deadline = AbortSignal.timeout(this.totalTimeoutMs);
    let emitted = false;
    for (let attempt = 1; ; attempt += 1) {
      try {
        for await (const text of this.streamOnce(input, signal, deadline)) {
          if (typeof text === 'string') {
            emitted = true;
            yield { type: 'delta', text };
          } else {
            yield { type: 'usage', ...text, attempts: attempt };
          }
        }
        return;
      } catch (error) {
        const failure = this.failureOf(error, signal);
        // A partial answer is already on the learner's screen: never restart it.
        if (emitted || attempt >= MAX_ATTEMPTS || !isRetryable(failure))
          throw new ProviderError(failure.code, attempt, failure.retryAfterMs);
        await this.backOff(failure, signal, deadline, attempt);
      }
    }
  }

  async embed(
    texts: readonly EmbedText[],
    kind: 'query' | 'document',
    signal: AbortSignal,
  ): Promise<number[][]> {
    const vectors: number[][] = [];
    // One request per text: the batch endpoint's shape for this model is not
    // documented clearly enough to rely on without a real key (M7.4b3).
    for (const text of texts)
      vectors.push(await this.embedOne(text, kind, signal));
    return vectors;
  }

  private async embedOne(
    input: EmbedText,
    kind: 'query' | 'document',
    signal: AbortSignal,
  ): Promise<number[]> {
    const { title, text } =
      typeof input === 'string' ? { title: 'none', text: input } : input;
    const deadline = AbortSignal.timeout(this.totalTimeoutMs);
    const { embeddingModel, embeddingDimensions } = this.options;
    for (let attempt = 1; ; attempt += 1) {
      try {
        const response = await this.post(
          `/v1beta/models/${embeddingModel}:embedContent`,
          {
            // gemini-embedding-2 takes the task in the text, not in task_type.
            content: {
              parts: [
                {
                  text:
                    kind === 'query'
                      ? `task: search result | query: ${text}`
                      : `title: ${title} | text: ${text}`,
                },
              ],
            },
            output_dimensionality: embeddingDimensions,
          },
          AbortSignal.any([signal, deadline]),
        );
        // A failed read is a network failure (retried), not a bad answer.
        const body: unknown = await response.json();
        const values =
          isRecord(body) && isRecord(body.embedding)
            ? body.embedding.values
            : null;
        // A vector of another size cannot go into vector(768).
        if (
          !Array.isArray(values) ||
          values.length !== embeddingDimensions ||
          !values.every((value) => Number.isFinite(value))
        )
          throw new AttemptError({ code: 'misconfigured' });
        return values as number[];
      } catch (error) {
        const failure = this.failureOf(error, signal);
        if (attempt >= MAX_ATTEMPTS || !isRetryable(failure))
          throw new ProviderError(failure.code, attempt, failure.retryAfterMs);
        await this.backOff(failure, signal, deadline, attempt);
      }
    }
  }

  /** Yields text deltas, then one usage object. */
  private async *streamOnce(
    input: ChatInput,
    signal: AbortSignal,
    deadline: AbortSignal,
  ): AsyncGenerator<string | { inputTokens: number; outputTokens: number }> {
    const firstToken = new AbortController();
    const timer = setTimeout(
      () => firstToken.abort(new DOMException('first token', 'TimeoutError')),
      this.firstTokenTimeoutMs,
    );
    const combined = AbortSignal.any([signal, deadline, firstToken.signal]);
    try {
      const response = await this.post(
        '/v1beta/interactions',
        {
          model: this.options.chatModel,
          system_instruction: input.system,
          input: [{ type: 'user_input', content: transcript(input.turns) }],
          generation_config: {
            // Documented to include thought tokens.
            max_output_tokens: input.maxOutputTokens,
            thinking_level: this.options.thinkingLevel,
          },
          safety_settings: SAFETY_SETTINGS,
          // Default is true (Google keeps the exchange); ADR-010 §2 forbids it.
          store: false,
          stream: true,
        },
        combined,
      );
      let usage: { inputTokens: number; outputTokens: number } | undefined;
      // Steps that are not the answer (thought, tool calls), by index.
      const skippedSteps = new Set<unknown>();
      let answered = false;
      for await (const event of sseEvents(response, combined)) {
        const type = event.event_type;
        if (type === 'error') {
          throw new AttemptError({
            code: classify(response.status, event.error),
          });
        }
        let text = '';
        if (type === 'step.start' && isRecord(event.step)) {
          if (event.step.type !== 'model_output') {
            skippedSteps.add(event.index);
            continue;
          }
          const parts = Array.isArray(event.step.content)
            ? event.step.content
            : [];
          text = parts
            .map((part) =>
              isRecord(part) && part.type === 'text' ? str(part.text) : '',
            )
            .join('');
        } else if (
          type === 'step.delta' &&
          isRecord(event.delta) &&
          event.delta.type === 'text' &&
          !skippedSteps.has(event.index)
        ) {
          text = str(event.delta.text);
        } else if (
          type === 'interaction.completed' &&
          isRecord(event.interaction)
        ) {
          // The event also closes failed and cancelled interactions.
          // `incomplete` (max_output_tokens reached) still has a usable answer.
          const status = event.interaction.status;
          if ((status !== 'completed' && status !== 'incomplete') || !answered)
            throw new AttemptError({ code: 'unavailable' });
          const counts = isRecord(event.interaction.usage)
            ? event.interaction.usage
            : {};
          const count = (name: string) => Number(counts[name]) || 0;
          usage = {
            inputTokens: count('total_input_tokens'),
            // Thought tokens are billed as output.
            outputTokens:
              count('total_output_tokens') + count('total_thought_tokens'),
          };
        }
        if (text) {
          answered = true;
          clearTimeout(timer);
          yield text;
        }
      }
      // The connection closed before the provider said the answer was complete.
      if (!usage) throw new AttemptError({ code: 'unavailable' });
      yield usage;
    } finally {
      clearTimeout(timer);
    }
  }

  private async post(
    path: string,
    body: object,
    signal: AbortSignal,
  ): Promise<Response> {
    const response = await this.fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': this.options.apiKey,
      },
      body: JSON.stringify(body),
      signal,
    });
    if (response.ok) return response;
    const payload: unknown = await response.json().catch(() => null);
    throw new AttemptError({
      code: classify(
        response.status,
        isRecord(payload) ? payload.error : undefined,
      ),
      retryAfterMs: retryAfterMs(response),
    });
  }

  /**
   * Turns whatever an attempt threw into a failure, or rethrows the caller's
   * own abort reason. Upstream messages are dropped: they may echo the key.
   */
  private failureOf(error: unknown, signal: AbortSignal): Failure {
    if (signal.aborted) throw signal.reason;
    if (error instanceof AttemptError) return error.failure;
    // Not `instanceof Error`: an abort reason is a DOMException, which can come
    // from another realm.
    const name = isRecord(error) ? str(error.name) : '';
    return { code: name === 'TimeoutError' ? 'timeout' : 'unavailable' };
  }

  private async backOff(
    failure: Failure,
    signal: AbortSignal,
    deadline: AbortSignal,
    attempt: number,
  ): Promise<void> {
    const wait = Math.max(
      failure.retryAfterMs ?? 0,
      RETRY_BASE_MS + Math.random() * RETRY_JITTER_MS,
    );
    try {
      await this.sleep(wait, AbortSignal.any([signal, deadline]));
    } catch {
      if (signal.aborted) throw signal.reason;
      throw new ProviderError('timeout', attempt);
    }
  }
}

/**
 * The whole conversation as one `user_input`. Sending earlier model answers as
 * `model_output` steps would also require their thought steps and signatures
 * ("must preserve and resend", text-generation docs), which the backend does
 * not keep: it stores text only (ADR-010 §2).
 */
function transcript(turns: ChatInput['turns']): string {
  const last = turns.at(-1);
  if (!last) return '';
  const earlier = turns.slice(0, -1);
  if (earlier.length === 0) return last.text;
  const lines = earlier.map(
    (turn) => `${turn.role === 'user' ? 'Người học' : 'Trợ lý'}: ${turn.text}`,
  );
  return `Hội thoại trước đó:\n${lines.join('\n')}\n\nTin nhắn mới của người học:\n${last.text}`;
}

/** Parses `data:` lines of a server-sent event stream until `[DONE]`. */
async function* sseEvents(
  response: Response,
  signal: AbortSignal,
): AsyncGenerator<Record<string, unknown>> {
  if (!response.body) throw new AttemptError({ code: 'unavailable' });
  const reader = response.body.getReader();
  // A body that is not tied to the request signal still has to stop reading.
  const stop = () => void reader.cancel().catch(() => undefined);
  signal.addEventListener('abort', stop, { once: true });
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw signal.reason;
      buffer += decoder.decode(value, { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = done ? '' : (blocks.pop() ?? '');
      for (const block of blocks) {
        const data = block
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
          .join('\n');
        if (!data) continue;
        if (data === '[DONE]') return;
        let event: unknown;
        try {
          event = JSON.parse(data);
        } catch {
          throw new AttemptError({ code: 'unavailable' });
        }
        if (isRecord(event)) yield event;
      }
      if (done) return;
    }
  } finally {
    signal.removeEventListener('abort', stop);
    // Returning early (caller stopped iterating) must release the connection.
    await reader.cancel().catch(() => undefined);
  }
}

import { setTimeout as delay } from 'node:timers/promises';

import type { ThinkingLevel, VideoResolution } from '../config/env';
import {
  type ChatChunk,
  type ChatInput,
  type ChatProvider,
  type EmbedText,
  type Fallback,
  ProviderError,
  type ProviderErrorCode,
  type VideoSubtitleDraft,
  type WordMeaningDraft,
} from './chat-provider';
import {
  joinSegments,
  parseSegment,
  type Segment,
  SEGMENT_SECONDS,
  VIDEO_PROMPT,
  VIDEO_SCHEMA,
} from './video-segments';
import {
  parseWordMeanings,
  WORD_MEANINGS_PROMPT,
  WORD_MEANINGS_SCHEMA,
  wordMeaningsData,
  type WordMeaningInput,
} from './word-meanings';

/**
 * Gemini adapter over REST with Node's `fetch` (ADR-008 §6: no SDK, no
 * framework). Shapes follow the official docs read on 2026-12-07:
 *   https://ai.google.dev/gemini-api/docs/interactions
 *   https://ai.google.dev/gemini-api/docs/streaming
 *   https://ai.google.dev/gemini-api/docs/safety-settings
 *   https://ai.google.dev/gemini-api/docs/api-errors
 *   https://ai.google.dev/gemini-api/docs/embeddings
 *   https://ai.google.dev/gemini-api/docs/thinking (read 2026-12-08)
 * Subtitle drafts (M3.8d), read 2026-12-22:
 *   https://ai.google.dev/gemini-api/docs/video-understanding (YouTube links:
 *     public videos only, preview, free tier up to 8 hours of video a day)
 *   https://ai.google.dev/gemini-api/docs/media-resolution (sound costs the
 *     same at every resolution; `low` and `medium` are equal for video)
 *   https://ai.google.dev/gemini-api/docs/structured-output
 * Fallback keys and model (Q571), read 2026-12-22:
 *   https://ai.google.dev/gemini-api/docs/api-errors (503 service_unavailable:
 *     "temporarily overloaded or down"; 429: per-minute limit or daily quota)
 *   https://ai.google.dev/gemini-api/docs/rate-limits ("applied per project,
 *     not per API key": a fallback key only helps from another project)
 * The key travels in the `x-goog-api-key` header, never in a URL, and nothing
 * here logs. No test calls Google.
 */
export type GeminiProviderOptions = {
  apiKey: string;
  /** Q571: tried in order after a rate limit or quota of the key before. */
  fallbackApiKeys?: readonly string[];
  chatModel: string;
  /** Q571: tried once after an overloaded model; never for embeddings. */
  fallbackModel?: string;
  /**
   * `generation_config.thinking_level`. Unset sends nothing: the documented
   * default of the intended model (gemini-3.5-flash-lite) is already
   * `minimal`, and `minimal` is not supported by every model.
   */
  thinkingLevel?: ThinkingLevel;
  /** Model of subtitle drafts; unset uses `chatModel`. */
  videoModel?: string;
  /** Set: drafts also send the frames, at this resolution. */
  videoResolution?: VideoResolution;
  embeddingModel: string;
  embeddingDimensions: number;
  baseUrl?: string;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  /** Wait between the two attempts; aborts with the signal. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<unknown>;
  firstTokenTimeoutMs?: number;
  totalTimeoutMs?: number;
  /** One whole subtitle draft, retry included. */
  videoTimeoutMs?: number;
  /** Clock of the rest of a limited key. */
  now?: () => number;
};

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com';
const MAX_ATTEMPTS = 2;
/** A rate limit that asks for more than this is reported, not waited out. */
const SHORT_RETRY_AFTER_MS = 2_000;
const RETRY_BASE_MS = 500;
const RETRY_JITTER_MS = 250;
/** How long a limited key goes last, unless Retry-After asks for longer (Q571). */
const KEY_REST_MS = 60_000;
/** Under the backend's 180 s for this call, so the provider's code gets back. */
const VIDEO_TIMEOUT_MS = 170_000;
/**
 * The output limit of gemini-3.5-flash-lite
 * (https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite).
 */
const VIDEO_MAX_OUTPUT_TOKENS = 65_536;
/** 20 minutes at once, so that such a video takes about as long as 5 minutes. */
const VIDEO_CONCURRENCY = 4;
/** One hour. It also ends the search for the end if Google ever answers a start_offset past it. */
const VIDEO_MAX_SEGMENTS = 12;
/** How long a request past the end of the video may hold up a finished draft. */
const VIDEO_END_CHECK_MS = 5_000;
/** The free tier limits requests per minute and a draft sends several. */
const VIDEO_RETRY_AFTER_MS = 30_000;
/**
 * Transcribing needs no reasoning, and models default to as much as `high`.
 * `low` is the least that every current text model accepts
 * (https://ai.google.dev/gemini-api/docs/thinking, read 2026-12-22).
 */
const VIDEO_THINKING_LEVEL: ThinkingLevel = 'low';
/** One meaning draft (M1.2c), retry included; 50 words answer in well under this. */
const MEANINGS_TIMEOUT_MS = 120_000;
/** One attempt, so that a timed-out first attempt leaves time for the retry. */
const MEANINGS_ATTEMPT_TIMEOUT_MS = 55_000;
/** About 30 tokens a word; room for 50 words and the thought tokens. */
const MEANINGS_MAX_OUTPUT_TOKENS = 8_192;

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
  overloaded: 'unavailable',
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

/**
 * The docs name no error for a private or missing video, so a draft reads
 * these as "the video" unless the text names our own setup (OUR_SETUP).
 * Unverified without a real call (M3.8d); the log carries the provider's
 * error name, so a wrong guess shows there.
 */
const VIDEO_REFUSED = new Set([
  'invalid_request',
  'invalid_argument',
  'not_found',
  'permission_denied',
]);
const OUR_SETUP =
  /api[_ ]?key|verification|models?\b|\bproject\b|has not been used|not supported|response_format|schema/i;

type Failure = {
  code: ProviderErrorCode;
  retryAfterMs?: number;
  /** The request was refused in a way a bad video would cause. */
  refused?: boolean;
  upstream?: string;
};
type StreamEnd = {
  inputTokens: number;
  outputTokens: number;
  incomplete: boolean;
};
/** The key and model one attempt runs on (Q571). */
type Route = {
  /** Positions in the keys (0 = main), in the order this call tries them. */
  order: number[];
  at: number;
  model: boolean;
};
/** What a route runs on besides the main key and model, for the log. */
function fallbackOf({ order, at, model }: Route): Fallback | undefined {
  const key = order[at];
  return (
    [key > 0 && `key${key + 1}`, model && 'model'].filter(Boolean).join('+') ||
    undefined
  );
}
const withFallback = (route: Route) => {
  const fallback = fallbackOf(route);
  return fallback ? { fallback } : {};
};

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
/** The provider's own error name, lowercased. */
const nameOf = (error: unknown): string =>
  isRecord(error) ? (str(error.code) || str(error.status)).toLowerCase() : '';

function classify(status: number, error: unknown): ProviderErrorCode {
  const detail = isRecord(error) ? error : {};
  const name = nameOf(error);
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

const failureFrom = (status: number, error: unknown): Failure => ({
  code: classify(status, error),
  // The name only: the message could quote the request.
  upstream: `${status}:${nameOf(error)
    .replace(/[^a-z_]/gu, '')
    .slice(0, 40)}`,
  refused:
    VIDEO_REFUSED.has(nameOf(error)) && !OUR_SETUP.test(JSON.stringify(error)),
});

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

const isRetryable = (
  { code, retryAfterMs: wait }: Failure,
  longestWaitMs = SHORT_RETRY_AFTER_MS,
): boolean =>
  // A long wait is reported to the caller with retryAfterMs, not slept through.
  (code === 'unavailable' || code === 'rate_limited') &&
  (wait ?? 0) <= longestWaitMs;

export class GeminiProvider implements ChatProvider {
  private readonly baseUrl: string;
  private readonly fetch: NonNullable<GeminiProviderOptions['fetch']>;
  private readonly sleep: NonNullable<GeminiProviderOptions['sleep']>;
  private readonly firstTokenTimeoutMs: number;
  private readonly totalTimeoutMs: number;
  private readonly videoTimeoutMs: number;
  private readonly keys: readonly string[];
  private readonly now: () => number;
  /**
   * shortcut: in-process memory, lost on restart and not shared between
   * replicas; move it to PostgreSQL if rag-api ever runs more than one.
   */
  private readonly restingUntil = new Map<number, number>();

  constructor(private readonly options: GeminiProviderOptions) {
    this.keys = [options.apiKey, ...(options.fallbackApiKeys ?? [])];
    this.now = options.now ?? Date.now;
    this.baseUrl = options.baseUrl ?? DEFAULT_BASE_URL;
    this.fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.sleep =
      options.sleep ?? ((ms, signal) => delay(ms, undefined, { signal }));
    this.firstTokenTimeoutMs = options.firstTokenTimeoutMs ?? 10_000;
    this.totalTimeoutMs = options.totalTimeoutMs ?? 45_000;
    this.videoTimeoutMs = options.videoTimeoutMs ?? VIDEO_TIMEOUT_MS;
  }

  async *chat(input: ChatInput, signal: AbortSignal): AsyncIterable<ChatChunk> {
    // One deadline for the whole turn, retries included.
    const deadline = AbortSignal.timeout(this.totalTimeoutMs);
    let emitted = false;
    let route = this.firstRoute();
    for (let attempt = 1; ; attempt += 1) {
      try {
        const stream = this.streamOnce(
          {
            system_instruction: input.system,
            input: [{ type: 'user_input', content: transcript(input.turns) }],
          },
          input.maxOutputTokens,
          AbortSignal.any([signal, deadline]),
          this.firstTokenTimeoutMs,
          route,
        );
        for await (const text of stream) {
          if (typeof text === 'string') {
            emitted = true;
            yield { type: 'delta', text };
          } else {
            const { inputTokens, outputTokens } = text;
            yield {
              type: 'usage',
              inputTokens,
              outputTokens,
              attempts: attempt,
              ...withFallback(route),
            };
          }
        }
        return;
      } catch (error) {
        const failure = this.failureOf(error, signal);
        // A partial answer is already on the learner's screen: never restart
        // it, and never join two models in one answer.
        const next = emitted ? null : this.switched(route, failure);
        if (next) {
          route = next;
          await this.backOff({ code: failure.code }, signal, deadline, attempt);
          continue;
        }
        if (emitted || attempt >= MAX_ATTEMPTS || !isRetryable(failure))
          throw new ProviderError(
            failure.code,
            attempt,
            failure.retryAfterMs,
            undefined,
            fallbackOf(route),
          );
        await this.backOff(failure, signal, deadline, attempt);
      }
    }
  }

  /**
   * The video in segments, a few at a time. The length of a YouTube video is
   * not known beforehand: a start_offset past its end is a 400 (video guide,
   * "Set clipping intervals"), so the first refused segment is the end. The
   * answers are read in video order: what happens to a request past the end
   * does not matter.
   */
  async draftVideoSubtitles(
    youtubeUrl: string,
    signal: AbortSignal,
  ): Promise<VideoSubtitleDraft> {
    const deadline = AbortSignal.timeout(this.videoTimeoutMs);
    const stop = new AbortController();
    const caller = AbortSignal.any([signal, stop.signal]);
    const usage = { attempts: 0, inputTokens: 0, outputTokens: 0 };
    const refuse = (upstream: string) =>
      new ProviderError(
        'video_unsupported',
        usage.attempts,
        undefined,
        upstream,
      );
    const segments: Segment[] = [];
    let lastAnswered = -1;
    const start = async (index: number) => {
      try {
        const segment = await this.draftSegment(
          youtubeUrl,
          index,
          caller,
          deadline,
          usage,
        );
        if (segment) lastAnswered = Math.max(lastAnswered, index);
        return { segment };
      } catch (error) {
        return { error };
      }
    };
    const started: ReturnType<typeof start>[] = [];
    try {
      for (let index = 0; ; index += 1) {
        // One segment past the limit tells whether the video goes on.
        while (
          started.length < index + VIDEO_CONCURRENCY &&
          started.length <= VIDEO_MAX_SEGMENTS
        )
          started.push(start(started.length));
        const outcome = await started[index];
        if ('error' in outcome) throw outcome.error;
        if (!outcome.segment) break;
        if (index === VIDEO_MAX_SEGMENTS) throw refuse('local:video_too_long');
        segments.push(outcome.segment);
      }
      // A later segment with an answer means that refusal was not the end; a
      // draft with a hole must not pass for a whole one.
      await Promise.race([
        Promise.all(started),
        this.sleep(VIDEO_END_CHECK_MS, caller),
      ]);
      if (lastAnswered >= segments.length)
        throw refuse('local:segment_refused');
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      throw error;
    } finally {
      stop.abort();
    }
    return { ...joinSegments(segments), ...usage };
  }

  /** One segment, retried once; null when it starts past the end of the video. */
  private async draftSegment(
    youtubeUrl: string,
    index: number,
    signal: AbortSignal,
    deadline: AbortSignal,
    usage: {
      attempts: number;
      inputTokens: number;
      outputTokens: number;
      fallback?: Fallback;
    },
  ): Promise<Segment | null> {
    const { videoModel, chatModel, videoResolution } = this.options;
    const start = index * SEGMENT_SECONDS;
    let route = this.firstRoute();
    for (let attempt = 1; ; attempt += 1) {
      try {
        usage.attempts += 1;
        let json = '';
        // Streamed, as the video guide advises for long videos; the first
        // text only comes after the whole segment was read.
        const stream = this.streamOnce(
          {
            model: videoModel ?? chatModel,
            input: [
              {
                type: 'video',
                uri: youtubeUrl,
                resolution: videoResolution,
                processing: {
                  type: 'static',
                  start_offset: `${start}s`,
                  end_offset: `${start + SEGMENT_SECONDS}s`,
                  content_layers: videoResolution
                    ? ['frames', 'audio']
                    : ['audio'],
                },
              },
              { type: 'text', text: VIDEO_PROMPT },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: VIDEO_SCHEMA,
            },
          },
          VIDEO_MAX_OUTPUT_TOKENS,
          AbortSignal.any([signal, deadline]),
          this.videoTimeoutMs,
          route,
          VIDEO_THINKING_LEVEL,
        );
        let cut = false;
        for await (const text of stream) {
          if (typeof text === 'string') {
            json += text;
            continue;
          }
          usage.inputTokens += text.inputTokens;
          usage.outputTokens += text.outputTokens;
          cut = text.incomplete;
        }
        // Cut at the output limit: more speech than one draft can hold.
        if (cut) throw new AttemptError({ code: 'video_unsupported' });
        const segment = parseSegment(json);
        if (!segment) throw new AttemptError({ code: 'unavailable' });
        // shortcut: the last segment that used a fallback names the draft's;
        // count each kind if segments ever need telling apart in the log.
        Object.assign(usage, withFallback(route));
        return segment;
      } catch (error) {
        const failure = this.failureOf(error, signal);
        if (
          index > 0 &&
          failure.refused &&
          /:invalid_(request|argument)$/u.test(failure.upstream ?? '')
        )
          return null;
        const video = failure.refused || failure.code === 'blocked';
        const next = video ? null : this.switched(route, failure);
        if (next) {
          route = next;
          await this.backOff({ code: failure.code }, signal, deadline, attempt);
          continue;
        }
        if (
          video ||
          attempt >= MAX_ATTEMPTS ||
          !isRetryable(failure, VIDEO_RETRY_AFTER_MS)
        )
          throw new ProviderError(
            video ? 'video_unsupported' : failure.code,
            usage.attempts,
            failure.retryAfterMs,
            failure.upstream,
            fallbackOf(route),
          );
        await this.backOff(failure, signal, deadline, usage.attempts);
      }
    }
  }

  /** One request for all the words, retried once like a subtitle segment. */
  async draftWordMeanings(
    words: readonly WordMeaningInput[],
    signal: AbortSignal,
  ): Promise<WordMeaningDraft> {
    const deadline = AbortSignal.timeout(MEANINGS_TIMEOUT_MS);
    const usage = { attempts: 0, inputTokens: 0, outputTokens: 0 };
    let route = this.firstRoute();
    for (;;) {
      try {
        usage.attempts += 1;
        let json = '';
        const stream = this.streamOnce(
          {
            system_instruction: WORD_MEANINGS_PROMPT,
            input: [{ type: 'text', text: wordMeaningsData(words) }],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: WORD_MEANINGS_SCHEMA,
            },
          },
          MEANINGS_MAX_OUTPUT_TOKENS,
          AbortSignal.any([
            signal,
            deadline,
            AbortSignal.timeout(MEANINGS_ATTEMPT_TIMEOUT_MS),
          ]),
          MEANINGS_ATTEMPT_TIMEOUT_MS,
          route,
          VIDEO_THINKING_LEVEL,
        );
        for await (const text of stream) {
          if (typeof text === 'string') {
            json += text;
            continue;
          }
          usage.inputTokens += text.inputTokens;
          usage.outputTokens += text.outputTokens;
        }
        // A cut answer is not valid JSON either.
        const parsed = parseWordMeanings(json, words);
        if (!parsed) throw new AttemptError({ code: 'unavailable' });
        return { ...parsed, ...usage, ...withFallback(route) };
      } catch (error) {
        const failure = this.failureOf(error, signal);
        const next = this.switched(route, failure);
        if (next) {
          route = next;
          await this.backOff(
            { code: failure.code },
            signal,
            deadline,
            usage.attempts,
          );
          continue;
        }
        if (
          usage.attempts >= MAX_ATTEMPTS ||
          !isRetryable(failure, VIDEO_RETRY_AFTER_MS)
        )
          throw new ProviderError(
            failure.code,
            usage.attempts,
            failure.retryAfterMs,
            failure.upstream,
            fallbackOf(route),
          );
        await this.backOff(failure, signal, deadline, usage.attempts);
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
    let route = this.firstRoute();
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
          this.keys[route.order[route.at]],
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
        // Keys only: vectors of another model do not match the stored ones.
        const next = this.switched(route, failure, false);
        if (next) {
          route = next;
          await this.backOff({ code: failure.code }, signal, deadline, attempt);
          continue;
        }
        if (attempt >= MAX_ATTEMPTS || !isRetryable(failure))
          throw new ProviderError(
            failure.code,
            attempt,
            failure.retryAfterMs,
            undefined,
            fallbackOf(route),
          );
        await this.backOff(failure, signal, deadline, attempt);
      }
    }
  }

  /** Yields text deltas, then one usage object. */
  private async *streamOnce(
    request: object,
    maxOutputTokens: number,
    signal: AbortSignal,
    firstTokenTimeoutMs: number,
    route: Route,
    thinkingLevel = this.options.thinkingLevel,
  ): AsyncGenerator<string | StreamEnd> {
    const firstToken = new AbortController();
    const timer = setTimeout(
      () => firstToken.abort(new DOMException('first token', 'TimeoutError')),
      firstTokenTimeoutMs,
    );
    const combined = AbortSignal.any([signal, firstToken.signal]);
    try {
      const response = await this.post(
        '/v1beta/interactions',
        {
          model: this.options.chatModel,
          ...request,
          ...(route.model && { model: this.options.fallbackModel }),
          generation_config: {
            // Documented to include thought tokens.
            max_output_tokens: maxOutputTokens,
            thinking_level: thinkingLevel,
          },
          safety_settings: SAFETY_SETTINGS,
          // Default is true (Google keeps the exchange); ADR-010 §2 forbids it.
          store: false,
          stream: true,
        },
        combined,
        this.keys[route.order[route.at]],
      );
      let usage: StreamEnd | undefined;
      // Steps that are not the answer (thought, tool calls), by index.
      const skippedSteps = new Set<unknown>();
      let answered = false;
      for await (const event of sseEvents(response, combined)) {
        const type = event.event_type;
        if (type === 'error') {
          throw new AttemptError(failureFrom(response.status, event.error));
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
            incomplete: status === 'incomplete',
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
    apiKey: string,
  ): Promise<Response> {
    const response = await this.fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal,
    });
    if (response.ok) return response;
    const payload: unknown = await response.json().catch(() => null);
    throw new AttemptError({
      ...failureFrom(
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

  /** Every key, those resting after a limit last (Q571). */
  private firstRoute(): Route {
    const now = this.now();
    const resting = (key: number) => (this.restingUntil.get(key) ?? 0) > now;
    const keys = this.keys.map((_key, index) => index);
    return {
      order: [...keys.filter((key) => !resting(key)), ...keys.filter(resting)],
      at: 0,
      model: false,
    };
  }

  /**
   * The route of the next attempt after `failure`, or null when it offers no
   * other key or model (Q571). A limit or quota moves to the next key; an
   * overloaded model to the fallback model, once. A bad key (`misconfigured`)
   * moves nowhere, so a configuration error is not hidden.
   */
  private switched(
    route: Route,
    failure: Failure,
    models = true,
  ): Route | null {
    if (failure.code === 'rate_limited' || failure.code === 'quota_exhausted') {
      this.restingUntil.set(
        route.order[route.at],
        this.now() + Math.max(KEY_REST_MS, failure.retryAfterMs ?? 0),
      );
      return route.at + 1 < route.order.length
        ? { ...route, at: route.at + 1 }
        : null;
    }
    return failure.code === 'unavailable' &&
      models &&
      this.options.fallbackModel &&
      !route.model
      ? { ...route, model: true }
      : null;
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

/**
 * Environment of rag-api (ADR-010 §7). Everything is validated at startup and
 * the service refuses to start on any problem. Errors name variables only;
 * values never reach a message, because several of them are secrets.
 */
import { isAbsolute } from 'node:path';

export type AppConfig = {
  sharedSecret: string;
  provider: 'gemini' | 'fake';
  geminiApiKey: string | null;
  /** Q571: tried in order after a rate limit or quota of the key before. */
  geminiApiKeyFallbacks?: string[];
  chatModel: string | null;
  /** Q571: tried once when the model is overloaded; never for embeddings. */
  fallbackModel?: string;
  /** Unset: nothing is sent and the model's documented default applies. */
  chatThinkingLevel?: ThinkingLevel;
  /** Subtitle drafts (M3.8e). Unset: the chat model. */
  videoModel?: string;
  /** Unset: drafts send only the sound of the video. */
  videoResolution?: VideoResolution;
  embeddingModel: string | null;
  embeddingDimensions: number;
  /** Fake provider only: a JSON file of scripted answers (fake.provider.ts). */
  fakeScriptFile?: string;
  databaseUrl: string;
  /** Retrieval drops results whose score (1 - cosine distance) is below this. */
  retrievalMinScore: number;
  host: string;
  port: number;
};

/** Injection token of the validated AppConfig. */
export const APP_CONFIG = Symbol('APP_CONFIG');

/** `rag_document.embedding` is `vector(768)` (migrations/0001). */
export const EMBEDDING_DIMENSIONS = 768;
const MIN_SECRET_LENGTH = 32;
/**
 * Provisional: not measured with the real embedding model yet. The value is
 * to be set from the evaluation run of M7.4c6.
 */
const DEFAULT_RETRIEVAL_MIN_SCORE = '0.5';
/**
 * `ThinkingLevel` of the Interactions API reference (read 2026-12-08). Which
 * levels a model accepts differs per model and is left to the provider.
 */
export const THINKING_LEVELS = [
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];
/**
 * `MediaResolution` values that differ for video, plus `medium` (read
 * 2026-12-22: https://ai.google.dev/gemini-api/docs/media-resolution).
 */
export const VIDEO_RESOLUTIONS = ['low', 'medium', 'high'] as const;
export type VideoResolution = (typeof VIDEO_RESOLUTIONS)[number];
/** Model ids go into a URL path, so nothing but id characters is accepted. */
const MODEL_ID = /^[a-z0-9][a-z0-9.-]{0,63}$/;
/** Visible ASCII without a comma: what an HTTP header carries, one list item. */
const HEADER_TOKEN = /^[\x21-\x2b\x2d-\x7e]{1,256}$/;
const MAX_FALLBACK_KEYS = 3;

export class ConfigError extends Error {
  constructor(readonly invalid: string[]) {
    super(`Invalid or missing environment variables: ${invalid.join(', ')}`);
    this.name = 'ConfigError';
  }
}

export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const invalid: string[] = [];
  const read = (
    name: string,
    accept: (value: string) => boolean = () => true,
  ): string => {
    const value = env[name]?.trim() ?? '';
    if (!value || !accept(value)) invalid.push(name);
    return value;
  };

  const sharedSecret = read(
    'AI_RAG_SHARED_SECRET',
    (value) => value.length >= MIN_SECRET_LENGTH,
  );
  // The fake provider answers without a model, so it needs an explicit
  // non-production NODE_ENV; unset or misspelled does not qualify.
  const provider = read(
    'AI_PROVIDER',
    (value) =>
      value === 'gemini' ||
      (value === 'fake' &&
        ['test', 'development'].includes(env.NODE_ENV?.trim() ?? '')),
  );
  const gemini = provider === 'gemini';
  const geminiApiKey = gemini ? read('GEMINI_API_KEY') : null;
  const chatModel = gemini
    ? read('AI_CHAT_MODEL', (value) => MODEL_ID.test(value))
    : null;
  // Optional, Gemini only: unset keeps the behaviour from before Q571.
  const fallbackList = gemini
    ? env.GEMINI_API_KEY_FALLBACK?.trim() || undefined
    : undefined;
  const geminiApiKeyFallbacks = fallbackList
    ?.split(',')
    .map((key) => key.trim());
  if (
    geminiApiKeyFallbacks &&
    (geminiApiKeyFallbacks.length > MAX_FALLBACK_KEYS ||
      !geminiApiKeyFallbacks.every((key) => HEADER_TOKEN.test(key)) ||
      new Set([geminiApiKey, ...geminiApiKeyFallbacks]).size !==
        geminiApiKeyFallbacks.length + 1)
  )
    invalid.push('GEMINI_API_KEY_FALLBACK');
  const fallbackModel = gemini
    ? env.AI_FALLBACK_MODEL?.trim() || undefined
    : undefined;
  if (fallbackModel && !MODEL_ID.test(fallbackModel))
    invalid.push('AI_FALLBACK_MODEL');
  const embeddingModel = gemini
    ? read('AI_EMBEDDING_MODEL', (value) => MODEL_ID.test(value))
    : null;
  read(
    'AI_EMBEDDING_DIMENSIONS',
    (value) => value === String(EMBEDDING_DIMENSIONS),
  );
  const databaseUrl = read('AI_DATABASE_URL', isPostgresUrl);
  const port = env.AI_RAG_PORT?.trim() || '3300';
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65_535)
    invalid.push('AI_RAG_PORT');

  const minScore =
    env.AI_RETRIEVAL_MIN_SCORE?.trim() || DEFAULT_RETRIEVAL_MIN_SCORE;
  // A plain decimal in [0, 1]; no exponent, sign or comma.
  if (!/^(0(\.\d{1,6})?|1(\.0{1,6})?)$/.test(minScore))
    invalid.push('AI_RETRIEVAL_MIN_SCORE');

  const thinkingLevel = env.AI_CHAT_THINKING_LEVEL?.trim() || undefined;
  const chatThinkingLevel = THINKING_LEVELS.find(
    (level) => level === thinkingLevel,
  );
  if (thinkingLevel && !chatThinkingLevel)
    invalid.push('AI_CHAT_THINKING_LEVEL');

  const videoModel = env.AI_VIDEO_MODEL?.trim() || undefined;
  if (videoModel && !MODEL_ID.test(videoModel)) invalid.push('AI_VIDEO_MODEL');
  const resolution = env.AI_VIDEO_RESOLUTION?.trim() || undefined;
  const videoResolution = VIDEO_RESOLUTIONS.find(
    (value) => value === resolution,
  );
  if (resolution && !videoResolution) invalid.push('AI_VIDEO_RESOLUTION');

  const fakeScriptFile = env.AI_FAKE_SCRIPT_FILE?.trim() || undefined;
  if (fakeScriptFile && (gemini || !isAbsolute(fakeScriptFile)))
    invalid.push('AI_FAKE_SCRIPT_FILE');

  if (invalid.length > 0) throw new ConfigError(invalid);
  return {
    sharedSecret,
    provider: gemini ? 'gemini' : 'fake',
    geminiApiKey,
    ...(geminiApiKeyFallbacks && { geminiApiKeyFallbacks }),
    chatModel,
    ...(fallbackModel && { fallbackModel }),
    ...(chatThinkingLevel && { chatThinkingLevel }),
    ...(videoModel && { videoModel }),
    ...(videoResolution && { videoResolution }),
    embeddingModel,
    embeddingDimensions: EMBEDDING_DIMENSIONS,
    ...(fakeScriptFile && { fakeScriptFile }),
    databaseUrl,
    retrievalMinScore: Number(minScore),
    // Internal service: loopback unless the deployment says otherwise.
    host: env.AI_RAG_HOST?.trim() || '127.0.0.1',
    port: Number(port),
  };
}

/** `rag_document.embedding_model` of the configured provider; the fake has no model. */
export const embeddingModelName = (config: AppConfig): string =>
  config.embeddingModel ?? 'fake';

/** For commands that only touch the database (migrations): no other secret needed. */
export function loadDatabaseUrl(
  env: Record<string, string | undefined>,
): string {
  const value = env.AI_DATABASE_URL?.trim() ?? '';
  if (!isPostgresUrl(value)) throw new ConfigError(['AI_DATABASE_URL']);
  return value;
}

function isPostgresUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'postgresql:' || url.protocol === 'postgres:') &&
      url.hostname.length > 0 &&
      url.pathname.length > 1
    );
  } catch {
    return false;
  }
}

/**
 * Environment of rag-api (ADR-010 §7). Everything is validated at startup and
 * the service refuses to start on any problem. Errors name variables only;
 * values never reach a message, because several of them are secrets.
 */
export type AppConfig = {
  sharedSecret: string;
  provider: 'gemini' | 'fake';
  geminiApiKey: string | null;
  chatModel: string | null;
  embeddingModel: string | null;
  embeddingDimensions: number;
  databaseUrl: string;
  host: string;
  port: number;
};

/** `rag_document.embedding` is `vector(768)` (migrations/0001). */
export const EMBEDDING_DIMENSIONS = 768;
const MIN_SECRET_LENGTH = 32;
/** Model ids go into a URL path, so nothing but id characters is accepted. */
const MODEL_ID = /^[a-z0-9][a-z0-9.-]{0,63}$/;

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

  if (invalid.length > 0) throw new ConfigError(invalid);
  return {
    sharedSecret,
    provider: gemini ? 'gemini' : 'fake',
    geminiApiKey,
    chatModel,
    embeddingModel,
    embeddingDimensions: EMBEDDING_DIMENSIONS,
    databaseUrl,
    // Internal service: loopback unless the deployment says otherwise.
    host: env.AI_RAG_HOST?.trim() || '127.0.0.1',
    port: Number(port),
  };
}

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

import { ConfigError, loadConfig, loadDatabaseUrl } from './env';

const SECRET = 'test-internal-secret-0123456789abcdef';
const KEY = 'test-gemini-key-not-real-0123456789';
const valid = {
  AI_RAG_SHARED_SECRET: SECRET,
  AI_PROVIDER: 'gemini',
  GEMINI_API_KEY: KEY,
  AI_CHAT_MODEL: 'gemini-3.5-flash-lite',
  AI_EMBEDDING_MODEL: 'gemini-embedding-2',
  AI_EMBEDDING_DIMENSIONS: '768',
  AI_DATABASE_URL: 'postgresql://rag:test-pw@127.0.0.1:5433/hsk_rag_test',
};

function failure(env: Record<string, string | undefined>): ConfigError {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error('expected loadConfig to throw');
}

describe('loadDatabaseUrl', () => {
  it('needs only AI_DATABASE_URL', () => {
    expect(loadDatabaseUrl({ AI_DATABASE_URL: valid.AI_DATABASE_URL })).toBe(
      valid.AI_DATABASE_URL,
    );
    expect(() => loadDatabaseUrl({ AI_DATABASE_URL: 'x' })).toThrow(
      ConfigError,
    );
  });
});

describe('loadConfig (ADR-010 §7)', () => {
  it('reads a complete Gemini configuration', () => {
    expect(loadConfig(valid)).toEqual({
      sharedSecret: SECRET,
      provider: 'gemini',
      geminiApiKey: KEY,
      chatModel: 'gemini-3.5-flash-lite',
      embeddingModel: 'gemini-embedding-2',
      embeddingDimensions: 768,
      databaseUrl: valid.AI_DATABASE_URL,
      retrievalMinScore: 0.5,
      host: '127.0.0.1',
      port: 3300,
    });
  });

  it.each([
    'AI_RAG_SHARED_SECRET',
    'AI_PROVIDER',
    'GEMINI_API_KEY',
    'AI_CHAT_MODEL',
    'AI_EMBEDDING_MODEL',
    'AI_EMBEDDING_DIMENSIONS',
    'AI_DATABASE_URL',
  ])('fails closed when %s is missing', (name) => {
    expect(failure({ ...valid, [name]: undefined }).invalid).toEqual([name]);
    expect(failure({ ...valid, [name]: '  ' }).invalid).toEqual([name]);
  });

  it.each([
    ['AI_RAG_SHARED_SECRET', 'too-short'],
    ['AI_PROVIDER', 'openai'],
    ['AI_CHAT_MODEL', 'models/../x?key='],
    ['AI_EMBEDDING_DIMENSIONS', '1536'],
    ['AI_EMBEDDING_DIMENSIONS', '768.5'],
    ['AI_DATABASE_URL', 'mysql://x/y'],
    ['AI_RAG_PORT', '70000'],
    ['AI_RETRIEVAL_MIN_SCORE', '1.5'],
    ['AI_RETRIEVAL_MIN_SCORE', '-0.1'],
    ['AI_RETRIEVAL_MIN_SCORE', '0,5'],
    ['AI_RETRIEVAL_MIN_SCORE', '5e-1'],
    ['AI_RETRIEVAL_MIN_SCORE', 'high'],
  ])('rejects %s=%s', (name, value) => {
    expect(failure({ ...valid, [name]: value }).invalid).toEqual([name]);
  });

  it.each([
    ['0', 0],
    ['1', 1],
    ['0.35', 0.35],
    [' 0.8 ', 0.8],
    ['  ', 0.5],
  ])('reads AI_RETRIEVAL_MIN_SCORE=%j as %s', (value, expected) => {
    expect(
      loadConfig({ ...valid, AI_RETRIEVAL_MIN_SCORE: value }).retrievalMinScore,
    ).toBe(expected);
  });

  it('names every bad variable and never prints a value', () => {
    const error = failure({
      ...valid,
      AI_RAG_SHARED_SECRET: 'short-secret-value',
      GEMINI_API_KEY: undefined,
      AI_DATABASE_URL: 'postgresql://rag:test-db-password-value@',
    });
    expect(error.invalid).toEqual([
      'AI_RAG_SHARED_SECRET',
      'GEMINI_API_KEY',
      'AI_DATABASE_URL',
    ]);
    const printed = `${error.message}\n${error.stack}\n${JSON.stringify(error)}`;
    expect(printed).not.toContain('short-secret-value');
    expect(printed).not.toContain('test-db-password-value');
  });

  it('lets the fake provider run without a Gemini key, outside production only', () => {
    const fake = {
      NODE_ENV: 'test',
      AI_RAG_SHARED_SECRET: SECRET,
      AI_PROVIDER: 'fake',
      AI_EMBEDDING_DIMENSIONS: '768',
      AI_DATABASE_URL: valid.AI_DATABASE_URL,
    };
    expect(loadConfig(fake)).toMatchObject({
      provider: 'fake',
      geminiApiKey: null,
    });
    expect(loadConfig({ ...fake, NODE_ENV: 'development' }).provider).toBe(
      'fake',
    );
    // Fail closed: an unset or misspelled NODE_ENV is not a development host.
    for (const NODE_ENV of ['production', 'prod', 'production ', undefined])
      expect(failure({ ...fake, NODE_ENV }).invalid).toEqual(['AI_PROVIDER']);
  });
});

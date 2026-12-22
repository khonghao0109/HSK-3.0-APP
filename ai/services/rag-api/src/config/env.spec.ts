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

  // Values of ThinkingLevel in the Interactions API reference (read 2026-12-08).
  it.each(['minimal', 'low', 'medium', 'high', 'xhigh'])(
    'reads AI_CHAT_THINKING_LEVEL=%s',
    (level) => {
      expect(
        loadConfig({ ...valid, AI_CHAT_THINKING_LEVEL: ` ${level} ` })
          .chatThinkingLevel,
      ).toBe(level);
    },
  );

  it('reads the model and the resolution of subtitle drafts, both optional', () => {
    expect(
      loadConfig({
        ...valid,
        AI_VIDEO_MODEL: ' gemini-helium ',
        AI_VIDEO_RESOLUTION: ' high ',
      }),
    ).toMatchObject({ videoModel: 'gemini-helium', videoResolution: 'high' });
    const unset = loadConfig({
      ...valid,
      AI_VIDEO_MODEL: '',
      AI_VIDEO_RESOLUTION: ' ',
    });
    expect(unset).not.toHaveProperty('videoModel');
    expect(unset).not.toHaveProperty('videoResolution');
  });

  it('rejects a bad video model or resolution by name only', () => {
    expect(
      failure({
        ...valid,
        AI_VIDEO_MODEL: '../other',
        AI_VIDEO_RESOLUTION: 'ultra_high',
      }).invalid,
    ).toEqual(['AI_VIDEO_MODEL', 'AI_VIDEO_RESOLUTION']);
  });

  it('reads one to three fallback keys and the fallback model of Q571, all optional', () => {
    const KEY2 = 'test-gemini-fallback-key2-not-real-98765';
    const KEY3 = 'test-gemini-fallback-key3-not-real-43210';
    expect(
      loadConfig({
        ...valid,
        GEMINI_API_KEY_FALLBACK: ` ${KEY2} , ${KEY3} `,
        AI_FALLBACK_MODEL: ' gemini-3.5-flash ',
      }),
    ).toMatchObject({
      geminiApiKeyFallbacks: [KEY2, KEY3],
      fallbackModel: 'gemini-3.5-flash',
    });
    expect(
      loadConfig({ ...valid, GEMINI_API_KEY_FALLBACK: KEY2 })
        .geminiApiKeyFallbacks,
    ).toEqual([KEY2]);
    const unset = loadConfig({
      ...valid,
      GEMINI_API_KEY_FALLBACK: '',
      AI_FALLBACK_MODEL: ' ',
    });
    expect(unset).not.toHaveProperty('geminiApiKeyFallbacks');
    expect(unset).not.toHaveProperty('fallbackModel');
  });

  it.each([
    ['a key a header cannot carry', 'test key with spaces'],
    ['a key with a control character', 'test-key-\u0007-bell'],
    ['an empty key in the list', 'test-gemini-fallback-key2-not-real,'],
    ['the main key again', KEY],
    [
      'the same key twice',
      'test-gemini-fallback-key2-not-real,test-gemini-fallback-key2-not-real',
    ],
    ['more than three keys', 'test-k-1,test-k-2,test-k-3,test-k-4'],
  ])('rejects %s in GEMINI_API_KEY_FALLBACK by name only', (_name, value) => {
    const error = failure({
      ...valid,
      GEMINI_API_KEY_FALLBACK: value,
      AI_FALLBACK_MODEL: '../other',
    });
    expect(error.invalid).toEqual([
      'GEMINI_API_KEY_FALLBACK',
      'AI_FALLBACK_MODEL',
    ]);
    const printed = `${error.message}\n${error.stack}\n${JSON.stringify(error)}`;
    for (const key of value.split(','))
      if (key) expect(printed.includes(key)).toBe(false);
  });

  it.each([undefined, '', '  '])(
    'has no thinking level when AI_CHAT_THINKING_LEVEL=%j',
    (value) => {
      expect(
        loadConfig({ ...valid, AI_CHAT_THINKING_LEVEL: value }),
      ).not.toHaveProperty('chatThinkingLevel');
    },
  );

  it.each(['none', 'off', 'LOW', '0', 'toString'])(
    'rejects AI_CHAT_THINKING_LEVEL=%s by name only',
    (value) => {
      const error = failure({ ...valid, AI_CHAT_THINKING_LEVEL: value });
      expect(error.invalid).toEqual(['AI_CHAT_THINKING_LEVEL']);
      expect(error.message).toBe(
        'Invalid or missing environment variables: AI_CHAT_THINKING_LEVEL',
      );
    },
  );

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

  it('takes AI_FAKE_SCRIPT_FILE as an absolute path, and only with the fake provider', () => {
    const fake = {
      NODE_ENV: 'test',
      AI_RAG_SHARED_SECRET: SECRET,
      AI_PROVIDER: 'fake',
      AI_EMBEDDING_DIMENSIONS: '768',
      AI_DATABASE_URL: valid.AI_DATABASE_URL,
    };
    const AI_FAKE_SCRIPT_FILE = '/tmp/script.json';
    expect(loadConfig({ ...fake, AI_FAKE_SCRIPT_FILE }).fakeScriptFile).toBe(
      AI_FAKE_SCRIPT_FILE,
    );
    expect(loadConfig(fake)).not.toHaveProperty('fakeScriptFile');
    for (const env of [
      { ...fake, AI_FAKE_SCRIPT_FILE: 'eval/script.json' },
      { ...valid, AI_FAKE_SCRIPT_FILE },
    ]) {
      const error = failure(env);
      expect(error.invalid).toEqual(['AI_FAKE_SCRIPT_FILE']);
      expect(error.message).not.toContain('script.json');
    }
  });
});

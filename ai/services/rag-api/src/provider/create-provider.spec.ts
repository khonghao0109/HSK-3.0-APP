import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { type AppConfig, loadConfig } from '../config/env';
import { createProvider } from './create-provider';

const base = {
  AI_RAG_SHARED_SECRET: 'test-internal-secret-0123456789abcdef',
  AI_EMBEDDING_DIMENSIONS: '768',
  AI_DATABASE_URL: 'postgresql://rag:test-pw@127.0.0.1:5433/hsk_rag_test',
};
const input = {
  system: 's',
  turns: [{ role: 'user' as const, text: 'bare' }],
  maxOutputTokens: 600,
};

async function textOf(config: AppConfig): Promise<string> {
  let text = '';
  for await (const chunk of createProvider(config).chat(
    input,
    new AbortController().signal,
  ))
    if (chunk.type === 'delta') text += chunk.text;
  return text;
}

describe('createProvider', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sends AI_CHAT_THINKING_LEVEL with the Gemini chat request', async () => {
    const completed = {
      event_type: 'interaction.completed',
      interaction: { status: 'completed', usage: {} },
    };
    const send = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(`data: ${JSON.stringify(completed)}\n\n`, {
        headers: { 'content-type': 'text/event-stream' },
      }),
    );
    await textOf(
      loadConfig({
        ...base,
        AI_PROVIDER: 'gemini',
        GEMINI_API_KEY: 'test-gemini-key-not-real-0123456789',
        AI_CHAT_MODEL: 'gemini-3.5-flash-lite',
        AI_EMBEDDING_MODEL: 'gemini-embedding-2',
        AI_CHAT_THINKING_LEVEL: 'low',
      }),
    ).catch(() => undefined);
    const body = JSON.parse(send.mock.calls[0][1]?.body as string) as {
      generation_config: unknown;
    };
    expect(body.generation_config).toEqual({
      max_output_tokens: 600,
      thinking_level: 'low',
    });
  });

  it('sends AI_VIDEO_MODEL and AI_VIDEO_RESOLUTION with a subtitle draft', async () => {
    const send = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(new Response('{}', { status: 401 })),
      );
    await createProvider(
      loadConfig({
        ...base,
        AI_PROVIDER: 'gemini',
        GEMINI_API_KEY: 'test-gemini-key-not-real-0123456789',
        AI_CHAT_MODEL: 'gemini-3.5-flash-lite',
        AI_EMBEDDING_MODEL: 'gemini-embedding-2',
        AI_VIDEO_MODEL: 'gemini-helium',
        AI_VIDEO_RESOLUTION: 'low',
      }),
    )
      .draftVideoSubtitles('url', new AbortController().signal)
      .catch(() => undefined);
    expect(JSON.parse(send.mock.calls[0][1]?.body as string)).toMatchObject({
      model: 'gemini-helium',
      input: [{ type: 'video', resolution: 'low' }, { type: 'text' }],
    });
  });

  it('passes the fallback keys of Q571 to the Gemini provider', async () => {
    const KEY2 = 'test-gemini-fallback-key2-not-real-98765';
    const KEY3 = 'test-gemini-fallback-key3-not-real-43210';
    const send = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        Promise.resolve(new Response('{}', { status: 429 })),
      );
    await textOf(
      loadConfig({
        ...base,
        AI_PROVIDER: 'gemini',
        GEMINI_API_KEY: 'test-gemini-key-not-real-0123456789',
        GEMINI_API_KEY_FALLBACK: `${KEY2},${KEY3}`,
        AI_CHAT_MODEL: 'gemini-3.5-flash-lite',
        AI_FALLBACK_MODEL: 'gemini-3.5-flash',
        AI_EMBEDDING_MODEL: 'gemini-embedding-2',
      }),
    ).catch(() => undefined);
    // Main key, key 2, key 3: each once.
    const keys = send.mock.calls.map(([, init]) =>
      new Headers(init?.headers).get('x-goog-api-key'),
    );
    expect(keys.length).toBe(3);
    expect(keys[1] === KEY2 && keys[2] === KEY3).toBe(true);
  });

  it('scripts the fake with the file AI_FAKE_SCRIPT_FILE names', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'fake-')), 'script.json');
    writeFileSync(
      file,
      JSON.stringify({ bare: { text: 'scripted', block: false } }),
    );
    expect(
      await textOf(
        loadConfig({
          ...base,
          NODE_ENV: 'test',
          AI_PROVIDER: 'fake',
          AI_FAKE_SCRIPT_FILE: file,
        }),
      ),
    ).toBe('scripted');
  });
});

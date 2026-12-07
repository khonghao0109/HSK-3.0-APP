import { ProviderError } from './chat-provider';
import { FakeProvider } from './fake.provider';

const input = {
  system: 's',
  turns: [{ role: 'user' as const, text: '你好' }],
  maxOutputTokens: 100,
};
const signal = new AbortController().signal;

async function collect(provider: FakeProvider) {
  const chunks = [];
  for await (const chunk of provider.chat(input, signal)) chunks.push(chunk);
  return chunks;
}

describe('FakeProvider', () => {
  it('streams a deterministic reply and ends with usage', async () => {
    const chunks = await collect(new FakeProvider());
    const text = chunks
      .flatMap((chunk) => (chunk.type === 'delta' ? [chunk.text] : []))
      .join('');
    expect(text).toBe('fake: 你好');
    expect(chunks.at(-1)).toEqual({
      type: 'usage',
      inputTokens: expect.any(Number),
      outputTokens: expect.any(Number),
      attempts: 1,
    });
    expect(await collect(new FakeProvider())).toEqual(chunks);
  });

  it('can be scripted to reply or to fail', async () => {
    const reply = await collect(new FakeProvider({ reply: 'một hai' }));
    expect(reply.slice(0, -1)).toEqual([
      { type: 'delta', text: 'một ' },
      { type: 'delta', text: 'hai' },
    ]);
    await expect(
      collect(new FakeProvider({ error: 'quota_exhausted' })),
    ).rejects.toMatchObject({ code: 'quota_exhausted', attempts: 1 });
    await expect(
      new FakeProvider({ error: 'timeout' }).embed(['a'], 'query', signal),
    ).rejects.toBeInstanceOf(ProviderError);
  });

  it('embeds to unit vectors of the configured size, stable per text and kind', async () => {
    const provider = new FakeProvider();
    const [a, b] = await provider.embed(['一', '二'], 'document', signal);
    const [again] = await provider.embed(['一'], 'document', signal);
    const [query] = await provider.embed(['一'], 'query', signal);
    expect(a).toHaveLength(768);
    expect(a).toEqual(again);
    expect(a).not.toEqual(b);
    expect(a).not.toEqual(query);
    expect(Math.hypot(...a)).toBeCloseTo(1, 6);
  });
});

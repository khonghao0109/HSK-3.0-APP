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

  it('embeds a titled text to a vector that depends on kind, title and text', async () => {
    const provider = new FakeProvider();
    const embed = async (
      title: string,
      text: string,
      kind: 'document' | 'query' = 'document',
    ) => (await provider.embed([{ title, text }], kind, signal))[0];
    const titled = await embed('数字', '一');
    expect(titled).toHaveLength(768);
    expect(Math.hypot(...titled)).toBeCloseTo(1, 6);
    expect(await embed('数字', '一')).toEqual(titled);
    expect(await embed('数', '一')).not.toEqual(titled);
    expect(await embed('数字', '二')).not.toEqual(titled);
    expect(await embed('数字', '一', 'query')).not.toEqual(titled);
    // Neither the bare text nor a title glued to the text is the same input.
    const [bare, glued] = await provider.embed(
      ['一', '数字\n一'],
      'document',
      signal,
    );
    expect(bare).not.toEqual(titled);
    expect(glued).not.toEqual(titled);
    // A query has no title (chat-provider.ts): the object and the string agree.
    expect(await embed('数字', '一', 'query')).toEqual(
      (await provider.embed(['一'], 'query', signal))[0],
    );
    // Where the title ends is part of the input.
    expect(await embed('a\nb', 'c')).not.toEqual(await embed('a', 'b\nc'));
  });

  it('counts embed calls and can fail after a scripted number of them', async () => {
    const provider = new FakeProvider({
      embedFailure: { afterCalls: 2, code: 'rate_limited' },
    });
    expect(provider.embedCalls).toBe(0);
    await provider.embed(['a', 'b'], 'document', signal);
    await provider.embed(['c'], 'document', signal);
    expect(provider.embedCalls).toBe(2);
    for (let attempt = 0; attempt < 2; attempt += 1)
      await expect(
        provider.embed(['d'], 'document', signal),
      ).rejects.toMatchObject({ name: 'ProviderError', code: 'rate_limited' });
    // Failed calls are not counted: the counter says how many were answered.
    expect(provider.embedCalls).toBe(2);
  });
});

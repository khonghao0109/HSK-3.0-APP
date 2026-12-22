import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { dataBlock } from '../chat/prompt';
import { type ChatInput, ProviderError } from './chat-provider';
import { FakeProvider } from './fake.provider';

const input = {
  system: 's',
  turns: [{ role: 'user' as const, text: '你好' }],
  maxOutputTokens: 100,
};
const signal = new AbortController().signal;

async function collect(provider: FakeProvider, given: ChatInput = input) {
  const chunks = [];
  for await (const chunk of provider.chat(given, signal)) chunks.push(chunk);
  return chunks;
}
const textOf = async (provider: FakeProvider, given: ChatInput = input) =>
  (await collect(provider, given))
    .flatMap((chunk) => (chunk.type === 'delta' ? [chunk.text] : []))
    .join('');

describe('FakeProvider', () => {
  it('streams a deterministic reply and ends with usage', async () => {
    const chunks = await collect(new FakeProvider());
    const text = chunks
      .flatMap((chunk) => (chunk.type === 'delta' ? [chunk.text] : []))
      .join('');
    // M7.4c5: the default reply ends with a valid structured block, so the
    // stack run with AI_PROVIDER=fake shows the whole answer path.
    expect(text).toBe(
      'fake: 你好\n<<<HSK_RESULT>>>\n{"sources":[],"refused":false,"actions":[]}',
    );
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

  it('drafts sample subtitles, or the scripted lines, or fails (M3.8d)', async () => {
    const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const provider = new FakeProvider();
    const sample = await provider.draftVideoSubtitles(url, signal);
    expect(sample.attempts).toBe(1);
    expect(sample.lines.length).toBeGreaterThan(1);
    expect(provider.draftUrls).toEqual([url]);
    const line = {
      startMs: 0,
      endMs: 1,
      hanzi: '一',
      pinyin: null,
      meaningVi: null,
    };
    provider.script = { draft: [line] };
    expect((await provider.draftVideoSubtitles(url, signal)).lines).toEqual([
      line,
    ]);
    provider.script = { error: 'video_unsupported' };
    await expect(
      provider.draftVideoSubtitles(url, signal),
    ).rejects.toMatchObject({ code: 'video_unsupported', attempts: 1 });
  });

  describe('chat scripting (M7.4c5)', () => {
    const prompt = (blocks: string[]): ChatInput => ({
      ...input,
      turns: [{ role: 'user', text: blocks.join('\n') }],
    });

    it('cites by default the source keys of the prompt and echoes its message', async () => {
      const given = prompt([
        dataBlock('sources', [
          { key: 'word:101', title: 'a', text: 'b' },
          { key: 'grammar:HSK1-G001', title: 'c', text: 'd' },
        ]),
        dataBlock('message', '喜欢 nghĩa là gì?'),
      ]);
      expect(await textOf(new FakeProvider(), given)).toBe(
        'fake: 喜欢 nghĩa là gì?\n<<<HSK_RESULT>>>\n{"sources":["word:101","grammar:HSK1-G001"],"refused":false,"actions":[]}',
      );
    });

    it('chooses by default the first suggested action of a summary', async () => {
      const given = prompt([
        dataBlock('summary', {
          suggestedActions: [{ id: 'a1' }, { id: 'a2' }],
        }),
        dataBlock('message', 'Nhận xét'),
      ]);
      expect(await textOf(new FakeProvider(), given)).toBe(
        'fake: Nhận xét\n<<<HSK_RESULT>>>\n{"sources":[],"refused":false,"actions":["a1"]}',
      );
    });

    it('replies in the given chunks', async () => {
      const chunks = await collect(
        new FakeProvider({ reply: 'ignored', chunks: ['a b', '', ' c<<<'] }),
      );
      expect(chunks.slice(0, -1)).toEqual([
        { type: 'delta', text: 'a b' },
        { type: 'delta', text: '' },
        { type: 'delta', text: ' c<<<' },
      ]);
      expect(chunks.at(-1)).toMatchObject({ type: 'usage', attempts: 1 });
    });

    it('builds the reply from the input and keeps the inputs it got', async () => {
      const provider = new FakeProvider({
        reply: ({ system, maxOutputTokens }) => `${system}/${maxOutputTokens}`,
      });
      expect(await textOf(provider)).toBe('s/100');
      const other = { ...input, system: 'other' };
      expect(await textOf(provider, other)).toBe('other/100');
      expect(provider.chatInputs).toEqual([input, other]);
    });

    it('keeps only the 50 most recent inputs', async () => {
      const provider = new FakeProvider({ reply: 'x' });
      for (let turn = 1; turn <= 52; turn += 1)
        await textOf(provider, { ...input, system: `turn ${turn}` });
      expect(provider.chatInputs).toHaveLength(50);
      expect(provider.chatInputs[0].system).toBe('turn 3');
      expect(provider.chatInputs[49].system).toBe('turn 52');
    });

    it('ends with the scripted usage', async () => {
      const usage = { inputTokens: 321, outputTokens: 45, attempts: 2 };
      const chunks = await collect(new FakeProvider({ reply: 'x', usage }));
      expect(chunks).toEqual([
        { type: 'delta', text: 'x' },
        { type: 'usage', inputTokens: 321, outputTokens: 45, attempts: 2 },
      ]);
    });

    it.each([0, 2])(
      'fails the chat after %i deltas and still embeds',
      async (afterDeltas) => {
        const provider = new FakeProvider({
          reply: 'một hai ba',
          chatError: { code: 'timeout', afterDeltas },
        });
        const seen: string[] = [];
        const failed = (async () => {
          for await (const chunk of provider.chat(input, signal))
            if (chunk.type === 'delta') seen.push(chunk.text);
        })();
        await expect(failed).rejects.toMatchObject({
          name: 'ProviderError',
          code: 'timeout',
          attempts: 1,
        });
        expect(seen).toEqual(['một ', 'hai '].slice(0, afterDeltas));
        expect(await provider.embed(['a'], 'query', signal)).toHaveLength(1);
      },
    );

    it('takes a new script between two calls', async () => {
      const provider = new FakeProvider();
      provider.script = { reply: 'hai' };
      expect(await textOf(provider)).toBe('hai');
    });
  });

  describe('per-message turns (M7.4c6: the evaluation run without a key)', () => {
    const given = (message: string): ChatInput => ({
      ...input,
      turns: [
        {
          role: 'user',
          text: [
            dataBlock('sources', [{ key: 'word:101', title: 'a', text: 'b' }]),
            dataBlock('summary', { suggestedActions: [{ id: 'a1' }] }),
            dataBlock('message', message),
          ].join('\n'),
        },
      ],
    });
    const turns = {
      refuse: { text: 'Mình không giúp việc này.', sources: [], refused: true },
      invent: { sources: ['word:999'], actions: ['zz'] },
      bare: { block: false as const },
      quota: { error: 'quota_exhausted' as const },
    };

    it('answers a scripted message as scripted and any other as by default', async () => {
      const provider = new FakeProvider({ turns });
      expect(await textOf(provider, given('refuse'))).toBe(
        'Mình không giúp việc này.\n<<<HSK_RESULT>>>\n{"sources":[],"refused":true,"actions":["a1"]}',
      );
      expect(await textOf(provider, given('invent'))).toBe(
        'fake: invent\n<<<HSK_RESULT>>>\n{"sources":["word:999"],"refused":false,"actions":["zz"]}',
      );
      expect(await textOf(provider, given('bare'))).toBe('fake: bare');
      expect(await textOf(provider, given('other'))).toBe(
        'fake: other\n<<<HSK_RESULT>>>\n{"sources":["word:101"],"refused":false,"actions":["a1"]}',
      );
    });

    it('fails a scripted message with its provider error', async () => {
      await expect(
        collect(new FakeProvider({ turns }), given('quota')),
      ).rejects.toMatchObject({ code: 'quota_exhausted', attempts: 1 });
    });

    it('reads the turns from the file `turnsFile` names, at each call', async () => {
      const file = join(mkdtempSync(join(tmpdir(), 'fake-')), 'script.json');
      writeFileSync(file, JSON.stringify({ bare: { block: false } }));
      const provider = new FakeProvider({ turnsFile: file });
      expect(await textOf(provider, given('bare'))).toBe('fake: bare');
      writeFileSync(file, '{}');
      expect(await textOf(provider, given('bare'))).toContain(
        '<<<HSK_RESULT>>>',
      );
    });
  });
});

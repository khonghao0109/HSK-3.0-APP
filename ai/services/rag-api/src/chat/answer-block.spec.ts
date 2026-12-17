import {
  AnswerSplitter,
  answerBlockFacts,
  parseAnswerBlock,
  RESULT_SENTINEL,
} from './answer-block';

/** Feeds the chunks and returns what would be sent as deltas, and the block. */
function run(chunks: string[]) {
  const splitter = new AnswerSplitter();
  const deltas = chunks.map((chunk) => splitter.push(chunk));
  deltas.push(splitter.end());
  return { deltas, text: deltas.join(''), block: splitter.block };
}

const BLOCK = '{"sources":["word:101"],"refused":false,"actions":[]}';
const REPLY = `喜欢 nghĩa là thích.\n\n<<<HSK_RESULT>>>\n${BLOCK}`;

describe('AnswerSplitter (chat-spec §6.2)', () => {
  it('uses the sentinel the prompt names', () => {
    expect(RESULT_SENTINEL).toBe('<<<HSK_RESULT>>>');
  });

  it('keeps the block and the whitespace before the sentinel out of the text', () => {
    expect(run([REPLY])).toEqual({
      deltas: ['喜欢 nghĩa là thích.', ''],
      text: '喜欢 nghĩa là thích.',
      block: `\n${BLOCK}`,
    });
  });

  it('gives the same text and block wherever the reply is cut in two', () => {
    for (let at = 0; at <= REPLY.length; at += 1) {
      const { text, block } = run([REPLY.slice(0, at), REPLY.slice(at)]);
      expect([at, text, block]).toEqual([
        at,
        '喜欢 nghĩa là thích.',
        `\n${BLOCK}`,
      ]);
    }
  });

  it('gives the same text and block character by character, never part of the sentinel', () => {
    const { deltas, text, block } = run([...REPLY]);
    expect(text).toBe('喜欢 nghĩa là thích.');
    expect(block).toBe(`\n${BLOCK}`);
    for (const delta of deltas) expect(delta).not.toMatch(/[<{]/);
  });

  it('emits text that only looked like the start of the sentinel once that is known', () => {
    const splitter = new AnswerSplitter();
    expect(splitter.push('a <<<HSK')).toBe('a');
    expect(splitter.push('_RES')).toBe('');
    expect(splitter.push('ULT! b')).toBe(' <<<HSK_RESULT! b');
    expect(splitter.push(' <!')).toBe(' <!');
    expect(splitter.end()).toBe('');
    expect(splitter.block).toBeNull();
  });

  it('drops a started sentinel when the stream ends inside it', () => {
    expect(run(['Xin chào.\n', '<<<HSK_RES']).text).toBe('Xin chào.');
    for (let length = 1; length < RESULT_SENTINEL.length; length += 1) {
      const cut = `Xin chào.\n\n${RESULT_SENTINEL.slice(0, length)}`;
      expect([length, run([cut]).text]).toEqual([length, 'Xin chào.']);
      expect([length, run([...cut]).text]).toEqual([length, 'Xin chào.']);
    }
  });

  it.each(['<<<<HSC_RESULT>>>>', '<<HSK_RESULT>>', '<<<HSK_RESULT>'])(
    'takes the misspelled sentinel %s for the sentinel, however it is cut',
    (sentinel) => {
      const reply = REPLY.replace(RESULT_SENTINEL, sentinel);
      for (let at = 0; at <= reply.length; at += 1)
        expect([at, run([reply.slice(0, at), reply.slice(at)])]).toEqual([
          at,
          expect.objectContaining({
            text: '喜欢 nghĩa là thích.',
            block: `\n${BLOCK}`,
          }),
        ]);
      const { deltas } = run([...reply]);
      expect(deltas.join('')).toBe('喜欢 nghĩa là thích.');
    },
  );

  it('emits whole a text whose end is no start of the sentinel', () => {
    expect(run(['a <<<HSK_RESULT!']).text).toBe('a <<<HSK_RESULT!');
    expect(run(['1 < 2 > 0']).text).toBe('1 < 2 > 0');
    expect(run(['kết thúc >>>']).text).toBe('kết thúc >>>');
  });

  it('loses a "<" that really ends the answer (known limit)', () => {
    expect(run(['1 <']).text).toBe('1');
  });

  describe('a code fence the model opens before the sentinel', () => {
    it.each(['```', '```json', '  ```json  '])(
      'is not part of the text, wherever the reply is cut: %j',
      (fence) => {
        const reply = `Xin chào.\n${fence}\n${RESULT_SENTINEL}\n${BLOCK}\n\`\`\``;
        for (let at = 0; at <= reply.length; at += 1) {
          const { text, block } = run([reply.slice(0, at), reply.slice(at)]);
          expect([at, text, block]).toEqual([
            at,
            'Xin chào.',
            `\n${BLOCK}\n\`\`\``,
          ]);
        }
        expect(run([...reply]).text).toBe('Xin chào.');
      },
    );

    it('is not part of the text when the reply is nothing else', () => {
      const reply = `\`\`\`json\n${RESULT_SENTINEL}\n${BLOCK}`;
      for (let at = 0; at <= reply.length; at += 1)
        expect([at, run([reply.slice(0, at), reply.slice(at)]).text]).toEqual([
          at,
          '',
        ]);
    });

    it('leaves a closed code example alone, earlier in the answer or right before the sentinel', () => {
      const example = 'Ví dụ:\n```\n你好\n```';
      for (const text of [`${example}\nHết.`, example, `${example}\n\`a\``]) {
        const reply = `${text}\n\n${RESULT_SENTINEL}\n${BLOCK}`;
        for (let at = 0; at <= reply.length; at += 1)
          expect([at, run([reply.slice(0, at), reply.slice(at)]).text]).toEqual(
            [at, text],
          );
      }
    });

    it('strips only the fence that opens, after a closed example', () => {
      const reply = `\`\`\`\n你好\n\`\`\`\nHết.\n\`\`\`json\n${RESULT_SENTINEL}\n${BLOCK}`;
      expect(run([...reply]).text).toBe('```\n你好\n```\nHết.');
    });

    it('emits a fence at the end of an answer that has no sentinel', () => {
      expect(run([...'Ví dụ:\n```\n你好\n```\n']).text).toBe(
        'Ví dụ:\n```\n你好\n```',
      );
      expect(run(['`你好` và `', 'ni', ' hao`']).text).toBe(
        '`你好` và `ni hao`',
      );
    });
  });

  it('holds back trailing whitespace until more text or the end comes', () => {
    const splitter = new AnswerSplitter();
    expect(splitter.push('một \n')).toBe('một');
    expect(splitter.push('hai\n')).toBe(' \nhai');
    expect(splitter.end()).toBe('');
    expect(splitter.block).toBeNull();
  });
});

describe('parseAnswerBlock', () => {
  const offered = {
    sources: ['word:101', 'grammar:HSK1-G001'],
    actions: ['a1', 'a2'],
  };

  it('keeps offered keys and ids only, without duplicates, in the given order', () => {
    expect(
      parseAnswerBlock(
        '\n{"sources":["grammar:HSK1-G001","word:999","word:101","word:101"],"refused":true,"actions":["a2","zz","a2","a1"]}\n',
        offered,
      ),
    ).toEqual({
      sourceKeys: ['grammar:HSK1-G001', 'word:101'],
      refused: true,
      actionIds: ['a2', 'a1'],
    });
  });

  it('reads a block the model wrapped in a code fence', () => {
    expect(
      parseAnswerBlock(
        '```json\n{"sources":[],"refused":false,"actions":["a1"]}\n```',
        offered,
      ),
    ).toEqual({ sourceKeys: [], refused: false, actionIds: ['a1'] });
  });

  it.each([
    ['a missing block', null],
    ['an empty block', ''],
    ['broken JSON', '{"sources":["word:101"],"refused":false,"actions":['],
    ['a list', '["word:101"]'],
    ['a missing key', '{"sources":["word:101"],"refused":false}'],
    [
      'an unknown key',
      '{"sources":["word:101"],"refused":false,"actions":[],"links":[]}',
    ],
    [
      'a key that is not a string',
      '{"sources":[101],"refused":false,"actions":[]}',
    ],
    [
      'refused that is not a boolean',
      '{"sources":["word:101"],"refused":"no","actions":[]}',
    ],
    [
      'actions that is not a list',
      '{"sources":["word:101"],"refused":false,"actions":"a1"}',
    ],
  ])('answers no source, no action, not refused for %s', (_name, block) => {
    expect(parseAnswerBlock(block, offered)).toEqual({
      sourceKeys: [],
      refused: false,
      actionIds: [],
    });
  });

  // M7.4c6: content-free facts for the evaluation runner (per-turn log line).
  it.each([
    [
      'a valid block that names keys nobody offered',
      '{"sources":["word:999","word:101","lesson:5"],"refused":false,"actions":["zz","a1"]}',
      { block: 'valid', droppedSources: 2, droppedActions: 1 },
    ],
    [
      'a valid block of offered keys only',
      '{"sources":["word:101"],"refused":false,"actions":[]}',
      { block: 'valid', droppedSources: 0, droppedActions: 0 },
    ],
    [
      'a broken block',
      '{"sources":["word:999"],"refused":false',
      { block: 'invalid', droppedSources: 0, droppedActions: 0 },
    ],
    [
      'an answer without a block',
      null,
      { block: 'missing', droppedSources: 0, droppedActions: 0 },
    ],
  ])('reports the facts of %s', (_name, block, facts) => {
    expect(answerBlockFacts(block, offered)).toEqual(facts);
  });
});

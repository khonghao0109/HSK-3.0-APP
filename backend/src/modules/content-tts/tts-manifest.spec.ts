import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  approvalErrors,
  encodeMp3,
  fileNameFor,
  itemInputSha256,
  type KokoroEngine,
  kokoroProvider,
  loadKokoro,
  manifestContentSha256,
  runTts,
  type TtsItem,
  type TtsManifest,
  type TtsProvider,
  validateManifest,
} from './tts-manifest';

const FEMALE = 3;
const MALE = 58;

function manifest(): TtsManifest {
  const m: TtsManifest = {
    schemaVersion: 1,
    manifestId: 'hsk1-slice-01',
    provider: 'kokoro',
    language: 'zh-CN',
    dataSource: {
      code: 'HSK30_TTS_KOKORO_SLICE01',
      name: 'Audio TTS Kokoro lát cắt 01',
      version: '1',
      license: 'Apache-2.0 (Kokoro v1.1-zh)',
      attribution: 'Âm thanh được tạo bằng giọng đọc tổng hợp (Kokoro).',
    },
    review: {
      status: 'pending',
      reviewer: null,
      reviewedAt: null,
      contentSha256: null,
    },
    items: [
      {
        sourceKey: 'hsk1:l01:w01',
        voice: FEMALE,
        text: '我',
        pinyinTone: 'wo3',
      },
      {
        sourceKey: 'hsk1:l01:dialogue',
        turns: [
          { voice: MALE, text: '你好！', pinyinTone: 'ni2 hao3' },
          { voice: FEMALE, text: '银行', pinyinTone: 'yin2hang2' },
        ],
        breakMs: 400,
      },
    ],
  };
  return m;
}

function approved(): TtsManifest {
  const m = manifest();
  m.review = {
    status: 'approved',
    reviewer: 'Người duyệt',
    reviewedAt: '2026-11-18',
    contentSha256: manifestContentSha256(m),
  };
  return m;
}

function withItem(item: object): unknown {
  return { ...manifest(), items: [item] };
}

function fakeProvider(): TtsProvider & { calls: string[] } {
  const calls: string[] = [];
  return {
    name: 'fake',
    calls,
    synthesize(item) {
      calls.push(item.sourceKey);
      return Promise.resolve(Buffer.from(`ID3${item.sourceKey}`));
    },
  };
}

const now = () => new Date('2026-11-18T08:00:00Z');

describe('TTS manifest (Q508)', () => {
  it('accepts the Kokoro manifest and names files after the source key', () => {
    expect(validateManifest(manifest())).toEqual([]);
    expect(fileNameFor('hsk1:l01:w01')).toBe('hsk1_l01_w01.mp3');
  });

  it('rejects malformed items and the Azure provider', () => {
    const item = { sourceKey: 'ok', voice: FEMALE, text: '我' };
    expect(
      validateManifest({
        ...manifest(),
        provider: 'azure',
        items: [
          { sourceKey: 'A B', voice: 'zh-CN-XiaoxiaoNeural', text: '' },
          { ...item, pinyinTone: 'wo3', turns: [] },
          { ...item, sourceKey: 'en', voice: 0, pinyinTone: 'wo3' },
          { sourceKey: 'none', turns: [] },
          { ...item, sourceKey: 'r', pinyinTone: 'wo3', repeat: { times: 1 } },
        ],
      }),
    ).toEqual(
      expect.arrayContaining([
        'provider phải là kokoro',
        'items[0].sourceKey không hợp lệ',
        'items[0].voice phải là speaker id tiếng Trung của Kokoro (3–102)',
        'items[1]: dùng đúng một trong (voice + text) hoặc turns',
        'items[2].voice phải là speaker id tiếng Trung của Kokoro (3–102)',
        'items[3].turns rỗng',
        'items[4].repeat phải có times 2–3 và pauseMs 0–10000',
      ]),
    );
  });

  it.each([
    ['了', '今天下雨了。', 'jin1tian1 xia4 yu3', '"了" thiếu cách đọc'],
    ['长', '长', undefined, 'thiếu pinyinTone'],
    ['行', '银行', 'yin2', '"行" thiếu cách đọc'],
    ['还', '还是', '', 'thiếu pinyinTone'],
  ])(
    'blocks the polyphone %s without a forced reading',
    (_char, text, pinyinTone, message) => {
      const item = { sourceKey: 'ok', voice: FEMALE, text, pinyinTone };
      expect(validateManifest(withItem(item))).toEqual([
        `items[0].pinyinTone: ${message}`,
      ]);
      const turns = [{ voice: FEMALE, text, pinyinTone }];
      expect(validateManifest(withItem({ sourceKey: 'ok', turns }))).toEqual([
        `items[0].turns[0].pinyinTone: ${message}`,
      ]);
    },
  );

  it('changes the input hash with the reading, the voice and the repetition', () => {
    const item: TtsItem = {
      sourceKey: 'a',
      voice: FEMALE,
      text: '行',
      pinyinTone: 'xing2',
    };
    const hashes = [
      item,
      { ...item, pinyinTone: 'hang2' },
      { ...item, voice: MALE },
      { ...item, repeat: { times: 2, pauseMs: 1000 } },
    ].map(itemInputSha256);
    expect(new Set(hashes).size).toBe(4);
    expect(itemInputSha256({ ...item, sourceKey: 'b' })).toBe(hashes[0]);
  });

  it('refuses unapproved or changed manifests and never calls the provider', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tts-'));
    const provider = fakeProvider();
    const options = {
      outputDir: dir,
      checksumsPath: join(dir, 'checksums.json'),
      dryRun: false,
      now,
    };
    await expect(runTts(manifest(), provider, options)).rejects.toThrow(
      'review.status chưa approved',
    );
    const changed = approved();
    (changed.items[0] as { pinyinTone: string }).pinyinTone = 'wo2';
    expect(approvalErrors(changed)).toEqual([
      'review.contentSha256 không khớp nội dung (nội dung đổi sau khi duyệt)',
    ]);
    await expect(runTts(changed, provider, options)).rejects.toThrow(
      'không khớp',
    );
    expect(provider.calls).toHaveLength(0);
    const preview = await runTts(manifest(), provider, {
      ...options,
      dryRun: true,
    });
    expect(preview.planned).toHaveLength(2);
    expect(preview.approvalErrors).toContain('review.status chưa approved');
    expect(provider.calls).toHaveLength(0);
  });

  it('generates once, records checksums, skips on rerun and regenerates a tampered file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tts-'));
    const checksumsPath = join(dir, 'checksums.json');
    const provider = fakeProvider();
    const options = { outputDir: dir, checksumsPath, dryRun: false, now };

    const dry = await runTts(approved(), provider, {
      ...options,
      dryRun: true,
    });
    expect(dry.planned).toHaveLength(2);
    expect(provider.calls).toHaveLength(0);

    const first = await runTts(approved(), provider, options);
    expect(first.generated).toEqual(['hsk1:l01:w01', 'hsk1:l01:dialogue']);
    const checksums = JSON.parse(readFileSync(checksumsPath, 'utf8'));
    expect(checksums['hsk1:l01:w01']).toMatchObject({
      file: 'hsk1_l01_w01.mp3',
      provider: 'fake',
      voices: [FEMALE],
      generatedAt: '2026-11-18',
    });
    expect(checksums['hsk1:l01:dialogue'].voices).toEqual([MALE, FEMALE]);

    const second = await runTts(approved(), provider, options);
    expect(second.skipped).toHaveLength(2);
    expect(provider.calls).toHaveLength(2);

    writeFileSync(join(dir, 'hsk1_l01_w01.mp3'), 'tampered');
    const third = await runTts(approved(), provider, options);
    expect(third.generated).toEqual(['hsk1:l01:w01']);
  });

  it('--draft generates from an unapproved manifest, but never from an invalid one', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tts-'));
    const provider = fakeProvider();
    const options = {
      outputDir: dir,
      checksumsPath: join(dir, 'checksums.json'),
      dryRun: false,
      draft: true,
      now,
    };
    const result = await runTts(manifest(), provider, options);
    expect(result.generated).toHaveLength(2);
    expect(result.approvalErrors).toContain('review.status chưa approved');
    const invalid = withItem({ sourceKey: 'ok', voice: FEMALE, text: '长' });
    await expect(
      runTts(invalid as TtsManifest, provider, options),
    ).rejects.toThrow('thiếu pinyinTone');
    expect(provider.calls).toHaveLength(2);

    // Model có nhiễu: sau khi duyệt phải giữ đúng file đã nghe, không sinh bản khác.
    const heard = readFileSync(join(dir, 'hsk1_l01_w01.mp3'));
    const after = await runTts(approved(), provider, {
      ...options,
      draft: false,
    });
    expect(after.skipped).toHaveLength(2);
    expect(readFileSync(join(dir, 'hsk1_l01_w01.mp3'))).toEqual(heard);
  });
});

describe('kokoroProvider (Q508)', () => {
  /** 10 samples a second: one sample per token, valued as the speaker. */
  function fakeEngine(): KokoroEngine & { heard: string[] } {
    const heard: string[] = [];
    return {
      sampleRate: 10,
      heard,
      generate(tokens, speaker) {
        heard.push(`${speaker}:${tokens.join('')}`);
        return Promise.resolve(new Float32Array(2).fill(speaker));
      },
    };
  }

  it('reads each turn as forced, with pauses between turns and repetitions', async () => {
    const engine = fakeEngine();
    let pcm: number[] = [];
    const provider = kokoroProvider(engine, (samples, rate) => {
      pcm = [...samples];
      return Promise.resolve(Buffer.from(`mp3@${rate}`));
    });
    const audio = await provider.synthesize({
      sourceKey: 'd',
      turns: [
        {
          voice: MALE,
          text: '你在做什么？',
          pinyinTone: 'ni3 zai4 zuo4 shen2me5',
        },
        {
          voice: FEMALE,
          text: '我在写汉字。',
          pinyinTone: 'wo3 zai4 xie3 han4zi4',
        },
      ],
      breakMs: 100,
      repeat: { times: 2, pauseMs: 300 },
    });
    expect(audio.toString()).toBe('mp3@10');
    expect(engine.heard).toEqual([
      '58:ㄋㄧ3/ㄗㄞ4/ㄗ我4/ㄕㄣ2ㄇㄜ5?',
      '3:我3/ㄗㄞ4/ㄒㄝ3/ㄏㄢ4ㄗㄭ4.',
    ]);
    const once = [58, 58, 0, 3, 3];
    expect(pcm).toEqual([...once, 0, 0, 0, ...once]);
  });

  describe('a short text, read inside a sentence and cut out', () => {
    const RATE = 1000;
    const word: TtsItem = {
      sourceKey: 'w',
      voice: FEMALE,
      text: '我',
      pinyinTone: 'wo3',
    };
    /** `sound` ms at a level, then a pause of `quiet` ms with a faint hiss. */
    const speech = (...runs: [level: number, sound: number, quiet: number][]) =>
      new Float32Array(
        runs.flatMap(([level, sound, quiet]) => [
          ...Array.from({ length: sound }, () => level),
          ...Array.from({ length: quiet }, () => 0.001),
        ]),
      );
    function setup(...takes: Float32Array[]) {
      const heard: string[] = [];
      const speeds: number[] = [];
      let pcm: Float32Array = new Float32Array();
      const provider = kokoroProvider(
        {
          sampleRate: RATE,
          generate(tokens, _speaker, speed) {
            heard.push(tokens.join(''));
            speeds.push(speed);
            return Promise.resolve(takes[heard.length - 1]);
          },
        },
        (samples) => {
          pcm = samples;
          return Promise.resolve(Buffer.from('mp3'));
        },
      );
      return { provider, heard, speeds, pcm: () => pcm };
    }

    it('keeps only the part between the two pauses', async () => {
      const take = speech([0.5, 600, 200], [0.4, 300, 200], [0.5, 900, 300]);
      const { provider, heard, speeds, pcm } = setup(take);
      await provider.synthesize(word);
      expect(heard).toHaveLength(1);
      expect(heard[0]).toContain(': 我3. ');
      expect(speeds).toEqual([0.8]);
      const loud = pcm().filter((v) => v > 0.01);
      expect(loud).toHaveLength(300);
      expect(new Set(loud)).toEqual(new Set(new Float32Array([0.4])));
    });

    it.each([
      ['the pauses are missing', speech([0.5, 2000, 300])],
      [
        'the cut is too long',
        speech([0.5, 600, 200], [0.5, 1500, 200], [0.5, 900, 300]),
      ],
    ])('tries the next carrier when %s', async (_name, take) => {
      const { provider, heard, pcm } = setup(
        take,
        speech([0.5, 600, 200], [0.4, 250, 200], [0.5, 900, 300]),
      );
      await provider.synthesize(word);
      expect(new Set(heard).size).toBe(2);
      expect(pcm().filter((v) => v > 0.01)).toHaveLength(250);
    });

    it('does not take a piece of the carrier when it pauses inside', async () => {
      const { provider, heard, pcm } = setup(
        speech(
          [0.5, 600, 200],
          [0.4, 300, 200],
          [0.3, 400, 200],
          [0.3, 900, 300],
        ),
        speech([0.5, 600, 200], [0.4, 300, 200], [0.5, 900, 300]),
      );
      await provider.synthesize(word);
      expect(heard).toHaveLength(2);
      expect(new Set(pcm().filter((v) => v > 0.01))).toEqual(
        new Set(new Float32Array([0.4])),
      );
    });

    it('reads a short text with a comma whole, so nothing is lost at the pause', async () => {
      const { provider, heard } = setup(
        speech([0.5, 300, 200], [0.5, 600, 300]),
      );
      const text = '好，再见！';
      await provider.synthesize({
        ...word,
        text,
        pinyinTone: 'hao3 zai4jian4',
      });
      expect(heard).toEqual(['ㄏㄠ3, ㄗㄞ4ㄐ言4!']);
    });

    it('fails rather than keeping a bad cut', async () => {
      const bad = speech([0.5, 2000, 300]);
      const { provider } = setup(bad, bad);
      await expect(provider.synthesize(word)).rejects.toThrow('không cắt được');
    });

    it('reads a longer text as it is', async () => {
      const { provider, heard, speeds } = setup(speech([0.5, 2000, 300]));
      const text = '我是中国人。';
      const pinyinTone = 'wo3 shi4 zhong1guo2ren2';
      await provider.synthesize({ ...word, text, pinyinTone });
      expect(heard).toEqual(['我3/ㄕ十4/ㄓ中1ㄍ我2ㄖㄣ2.']);
      expect(speeds).toEqual([1]);
    });
  });

  it('refuses a silent or empty result', async () => {
    const provider = kokoroProvider(
      { sampleRate: 10, generate: () => Promise.resolve(new Float32Array(5)) },
      () => Promise.resolve(Buffer.from('x')),
    );
    await expect(provider.synthesize(manifest().items[0])).rejects.toThrow(
      'audio câm',
    );
  });

  it('refuses a model directory that is not the pinned model', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kokoro-'));
    await expect(loadKokoro(dir)).rejects.toThrow('model.onnx');
    writeFileSync(join(dir, 'model.onnx'), 'other');
    await expect(loadKokoro(dir)).rejects.toThrow('không đúng bản đã ghim');
  });

  it('reports a missing ffmpeg', async () => {
    await expect(
      encodeMp3(new Float32Array(10), 24000, '/nonexistent/ffmpeg'),
    ).rejects.toThrow('ffmpeg');
  });
});

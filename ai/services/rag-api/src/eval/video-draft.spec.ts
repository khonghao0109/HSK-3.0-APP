import type { VideoSubtitleDraft } from '../provider/chat-provider';
import { FakeProvider } from '../provider/fake.provider';
import { draftFigures, runVideoDraftEval, sampleLines } from './video-draft';

const line = (start: number, end: number, hanzi: string) => ({
  startMs: start * 1000,
  endMs: end * 1000,
  hanzi,
  pinyin: 'p',
  meaningVi: 'n',
});
const draft = (lines: VideoSubtitleDraft['lines']): VideoSubtitleDraft => ({
  lines,
  durationSeconds: 60,
  droppedLines: 1,
  attempts: 4,
  inputTokens: 100,
  outputTokens: 50,
});

describe('draftFigures', () => {
  it('measures the lines, counting Chinese characters only', () => {
    expect(
      draftFigures(
        draft([
          line(0, 2, '零食'),
          line(2, 5.5, '我想去中国旅游。'),
          line(10, 12, 'OK，好的吧'),
          line(12, 20, '今天天气很好'),
        ]),
      ),
    ).toEqual({
      durationSeconds: 60,
      lines: 4,
      droppedLines: 1,
      medianHanziPerLine: 4.5,
      shareOneWordLines: 0.25,
      coverageSeconds: 15.5,
      lastEndSeconds: 20,
      attempts: 4,
      inputTokens: 100,
      outputTokens: 50,
    });
  });

  it('measures an empty draft as zeros', () => {
    expect(draftFigures(draft([]))).toMatchObject({
      lines: 0,
      medianHanziPerLine: 0,
      shareOneWordLines: 0,
      coverageSeconds: 0,
      lastEndSeconds: 0,
    });
  });
});

describe('sampleLines', () => {
  const numbered = (count: number) =>
    Array.from({ length: count }, (_, i) => line(i, i + 1, String(i)));

  it('shows the first 8, the middle 4 and the last 4', () => {
    expect(sampleLines(numbered(100)).map((each) => each.hanzi)).toEqual(
      [0, 1, 2, 3, 4, 5, 6, 7, 48, 49, 50, 51, 96, 97, 98, 99].map(String),
    );
  });

  it('never shows a line twice', () => {
    expect(sampleLines(numbered(10))).toEqual(numbered(10));
  });
});

describe('runVideoDraftEval', () => {
  const run = async (args: string[], provider = new FakeProvider()) => {
    const out: string[] = [];
    const code = await runVideoDraftEval(args, provider, (text) =>
      out.push(text),
    );
    return { code, out, provider };
  };

  it('prints one JSON line and the sample for each video', async () => {
    const { code, out, provider } = await run([
      'https://youtu.be/MbHCh-yL5Y0',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5',
    ]);
    expect(code).toBe(0);
    expect(provider.draftUrls).toEqual([
      'https://www.youtube.com/watch?v=MbHCh-yL5Y0',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    ]);
    expect(out).toHaveLength(6);
    expect(JSON.parse(out[0])).toMatchObject({
      url: 'https://youtu.be/MbHCh-yL5Y0',
      lines: 2,
      elapsedMs: expect.any(Number) as number,
    });
    expect(out[1]).toBe('1-3 你好！ | nǐ hǎo! | Xin chào!');
  });

  it('reports a failed video by its code and goes on', async () => {
    const provider = new FakeProvider({ error: 'rate_limited' });
    const { code, out } = await run(
      ['https://youtu.be/MbHCh-yL5Y0', 'https://youtu.be/dQw4w9WgXcQ'],
      provider,
    );
    expect(code).toBe(1);
    expect(out.map((text) => JSON.parse(text) as unknown)).toEqual([
      expect.objectContaining({ error: 'rate_limited', attempts: 1 }),
      expect.objectContaining({ error: 'rate_limited' }),
    ]);
  });

  it.each([[[]], [['https://example.com/watch?v=dQw4w9WgXcQ']]])(
    'refuses %j without a call',
    async (args) => {
      const { code, provider } = await run(args);
      expect(code).toBe(2);
      expect(provider.draftUrls).toEqual([]);
    },
  );
});

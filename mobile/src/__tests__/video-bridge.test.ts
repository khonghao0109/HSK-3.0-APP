/** The WebView edge of the video player (M3.8b C4, Q472): page, messages, navigations, the YouTube link, the line at a time. */
import {
  centerScrollTop,
  lineAt,
  recentlyScrolled,
  parsePlayerMessage,
  PLAYER_ORIGIN,
  playerCommand,
  playerHtml,
  sentenceWords,
  splitLineTimed,
  tokenStateAt,
  youtubeLink,
} from '../video/player-bridge';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { ios: { bundleIdentifier: 'vn.hanlo.app' }, android: { package: 'vn.hanlo.app' } } } }));

const ID = 'dQw4w9WgXcQ';

describe('the player page', () => {
  it('is identified by the app ID (RMF): origin and baseUrl are https://vn.hanlo.app', () => {
    expect(PLAYER_ORIGIN).toBe('https://vn.hanlo.app');
  });

  it('loads the IFrame API and plays on youtube-nocookie with the agreed playerVars', () => {
    const html = playerHtml(ID)!;
    expect(html).toContain("api.src = 'https://www.youtube.com/iframe_api'");
    expect(html).toContain('"host":"https://www.youtube-nocookie.com"');
    expect(html).toContain(`"videoId":"${ID}"`);
    expect(html).toContain('"origin":"https://vn.hanlo.app"');
    expect(html).toContain("playsinline: 1, rel: 0, controls: 1, cc_load_policy: 0, iv_load_policy: 3, hl: 'vi', origin: V.origin");
  });

  it("turns YouTube's own captions off once the player is ready (the app shows its lines)", () => {
    // 'ready' goes first, so a throwing unloadModule cannot hide a working player.
    expect(playerHtml(ID)!).toMatch(
      /onReady: function \(\) \{ send\(\{ type: 'ready'[^\n]*try \{ player\.unloadModule && player\.unloadModule\('captions'\); \} catch/,
    );
  });

  it('turns them off again whenever the player (re)loads a module (onApiChange), as YouTube may load captions after ready', () => {
    // Only while getOptions() lists captions, so the unload (itself an API change) does not loop.
    expect(playerHtml(ID)!).toMatch(
      /onApiChange: function \(\) \{ try \{ if \(player\.getOptions\(\)\.indexOf\('captions'\) >= 0\) player\.unloadModule\('captions'\); \} catch/,
    );
  });

  it('says the IFrame API did not load (offline, blocked) as an error the player shows', () => {
    const html = playerHtml(ID)!;
    expect(html).toContain("api.onerror = function () { send({ type: 'error', code: -1 }); };");
    expect(parsePlayerMessage('{"type":"error","code":-1}')).toEqual({ type: 'error', code: -1 });
  });

  it.each(['', 'short', 'dQw4w9WgXcQx', 'dQw4w9WgXc"', '</script><b>', 'dQw4w9WgX c'])('is not built for the id %j', (id) => {
    expect(playerHtml(id)).toBeNull();
  });
});

describe('messages from the page', () => {
  it.each([
    ['{"type":"ready","rates":[0.25,0.5,0.75,1,1.25,1.5,2]}', { type: 'ready', rates: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2] }],
    ['{"type":"state","playing":true}', { type: 'state', playing: true }],
    ['{"type":"time","ms":1500}', { type: 'time', ms: 1500 }],
    ['{"type":"rate","rate":0.75}', { type: 'rate', rate: 0.75 }],
    ['{"type":"error","code":150}', { type: 'error', code: 150 }],
  ])('%s is read', (data, expected) => {
    expect(parsePlayerMessage(data)).toEqual(expected);
  });

  it.each([
    'not json',
    'null',
    '[]',
    '"time"',
    '{"type":"navigate","url":"https://evil.example"}',
    '{"type":"time","ms":"1500"}',
    '{"type":"time","ms":-1}',
    '{"type":"time","ms":1.5}',
    '{"type":"time"}',
    '{"type":"time","ms":1,"extra":true}',
    '{"type":"error","code":150,"url":"https://evil.example"}',
    '{"type":"state","playing":"yes"}',
    '{"type":"ready","rates":[0]}',
    `{"type":"time","ms":1,"pad":"${'x'.repeat(3000)}"}`,
  ])('%s is dropped', (data) => {
    expect(parsePlayerMessage(data)).toBeNull();
  });
});

describe('commands to the page', () => {
  it('carry JSON numbers only', () => {
    expect(playerCommand('seek', 1500)).toBe('window.hsk && window.hsk.seek(1500); true;');
    expect(playerCommand('rate', 0.75)).toBe('window.hsk && window.hsk.rate(0.75); true;');
    expect(playerCommand('play')).toBe('window.hsk && window.hsk.play(0); true;');
    expect(playerCommand('seek', Number.NaN)).toBe('true;');
    expect(playerCommand('seek', Number.POSITIVE_INFINITY)).toBe('true;');
  });
});

describe('"Mở trên YouTube"', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`],
    [`https://youtube.com/watch?v=${ID}`],
    [`https://youtu.be/${ID}`],
  ])('opens %s as the watch page', (url) => {
    expect(youtubeLink(url)).toBe(`https://www.youtube.com/watch?v=${ID}`);
  });

  it.each([
    `http://www.youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com.evil.example/watch?v=${ID}`,
    `https://evil.example/watch?v=${ID}`,
    `https://user@www.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com:8443/watch?v=${ID}`,
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ%22',
    `https://www.youtube.com/embed/${ID}`,
    'https://youtu.be/',
    `youtube://watch?v=${ID}`,
    'not a url',
  ])('refuses %s', (url) => {
    expect(youtubeLink(url)).toBeNull();
  });
});

describe('the line at a time', () => {
  const lines = [
    { startMs: 1000, endMs: 2000 },
    { startMs: 3000, endMs: 4000 },
    { startMs: 4000, endMs: 6000 },
  ];
  it.each([
    [0, -1],
    [999, -1],
    [1000, 0],
    [1999, 0],
    [2500, 0], // the gap keeps the previous line (Q473)
    [3000, 1],
    [4000, 2],
    [9000, 2],
  ])('at %i ms is line %i', (ms, index) => {
    expect(lineAt(lines, ms)).toBe(index);
  });
  it('is -1 without lines', () => expect(lineAt([], 500)).toBe(-1));
});

describe('splitLineTimed (Q572 karaoke)', () => {
  const timed = (hanzi: string, startMs: number, endMs: number) => ({ startMs, endMs, hanzi });
  const spans = (tokens: ReturnType<typeof splitLineTimed>) => tokens.map((token) => [token.text, token.startMs, token.endMs, token.isWord]);

  it('takes the longest word of the video: 好朋友 wins over 好', () => {
    expect(spans(splitLineTimed(timed('我有好朋友。', 0, 5000), ['好', '好朋友', '朋友']))).toEqual([
      ['我', 0, 1000, true],
      ['有', 1000, 2000, true],
      ['好朋友', 2000, 5000, true],
      ['。', 5000, 5000, false],
    ]);
  });

  it('gives punctuation and spaces no time, and splits unmatched hanzi one by one', () => {
    expect(spans(splitLineTimed(timed('你好， 再见', 1000, 5000), []))).toEqual([
      ['你', 1000, 2000, true],
      ['好', 2000, 3000, true],
      ['， ', 3000, 3000, false],
      ['再', 3000, 4000, true],
      ['见', 4000, 5000, true],
    ]);
  });

  it('counts a run of digits or Latin letters as one hanzi', () => {
    expect(spans(splitLineTimed(timed('学会2500个wifi', 0, 6000), []))).toEqual([
      ['学', 0, 1200, true],
      ['会', 1200, 2400, true],
      ['2500', 2400, 3600, true],
      ['个', 3600, 4800, true],
      ['wifi', 4800, 6000, true],
    ]);
  });

  it('gives every token no time when the line ends at or before its start', () => {
    const tokens = splitLineTimed(timed('你好', 3000, 2000), ['你好']);
    expect(spans(tokens)).toEqual([['你好', 3000, 3000, true]]);
    expect(tokenStateAt(tokens[0], timed('你好', 3000, 2000), 3000)).toBeUndefined();
  });

  it('marks the token being read, those read and those to come, and nothing outside the line', () => {
    const line = timed('你好，再见', 1000, 5000);
    const tokens = splitLineTimed(line, ['再见']);
    const states = (ms: number) => tokens.map((token) => tokenStateAt(token, line, ms));
    expect(states(2500)).toEqual(['past', 'now', 'next', 'next']);
    expect(states(3000)).toEqual(['past', 'past', 'past', 'now']);
    expect(states(999)).toEqual([undefined, undefined, undefined, undefined]);
    expect(states(5000)).toEqual([undefined, undefined, undefined, undefined]);
  });
});

describe('sentenceWords (Q573)', () => {
  const word = (hanzi: string) => ({ hanzi, levelCode: null });
  const words = [word('好'), word('好朋友'), word('朋友'), word('我')];

  it('lists the words of the line in order, longest match first, each once', () => {
    expect(sentenceWords({ startMs: 0, endMs: 4000, hanzi: '我有好朋友，好朋友。' }, words).map((entry) => entry.hanzi)).toEqual(['我', '好朋友']);
  });

  it('is empty for a line with no word of the video', () => {
    expect(sentenceWords({ startMs: 0, endMs: 1000, hanzi: '谢谢！' }, words)).toEqual([]);
  });
});

describe('lines box scroll (Q574)', () => {
  const box = { itemHeight: 40, viewHeight: 300, contentHeight: 2000 };

  it('puts the line in the middle of the box, clamped to the top and the bottom', () => {
    expect(centerScrollTop({ ...box, itemTop: 500 })).toBe(370);
    expect(centerScrollTop({ ...box, itemTop: 40 })).toBe(0);
    expect(centerScrollTop({ ...box, itemTop: 1960 })).toBe(1700);
    expect(centerScrollTop({ ...box, itemTop: 100, contentHeight: 200 })).toBe(0);
  });

  it('holds off for 4 seconds after the learner scrolled the box', () => {
    expect(recentlyScrolled(-Infinity, 10_000)).toBe(false);
    expect(recentlyScrolled(10_000, 13_999)).toBe(true);
    expect(recentlyScrolled(10_000, 14_000)).toBe(false);
  });
});

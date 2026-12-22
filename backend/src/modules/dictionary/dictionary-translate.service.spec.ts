import { HttpException, Logger } from '@nestjs/common';

import { DictionaryTranslateService } from './dictionary-translate.service';

function googleBody(text: string, detected = 'en') {
  return [[[text, 'source', null, null, 10]], null, detected];
}

function service(rows: Array<Record<string, unknown>> = []) {
  const prisma = { $queryRaw: jest.fn().mockResolvedValue(rows) };
  return { translate: new DictionaryTranslateService(prisma as never), prisma };
}

async function errorOf(promise: Promise<unknown>): Promise<HttpException> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof HttpException) return error;
    throw error;
  }
  throw new Error('expected an HttpException');
}

describe('DictionaryTranslateService (Q569)', () => {
  let fetchMock: jest.SpiedFunction<typeof fetch>;
  let warn: jest.SpiedFunction<Logger['warn']>;

  beforeEach(() => {
    fetchMock = jest.spyOn(globalThis, 'fetch');
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const answer = (body: unknown, status = 200) =>
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status }),
    );
  const calledUrl = (index = 0): URL => {
    const input = fetchMock.mock.calls[index][0];
    if (!(input instanceof URL)) throw new Error('fetch got no URL object');
    return input;
  };

  it('asks for Simplified Chinese for a Latin query, with pinyin and words from the dictionary', async () => {
    answer(googleBody('币安'));
    const { translate } = service([
      { id: 1, hanzi: '币', pinyin: 'bì', levelOrder: 6 },
      { id: 2, hanzi: '安', pinyin: 'ān', levelOrder: 4 },
    ]);

    await expect(translate.translate('Binance')).resolves.toEqual({
      source: 'Binance',
      target: '币安',
      sourceLang: 'en',
      targetLang: 'zh-CN',
      pinyin: 'bì ān',
      words: [
        { id: 1, hanzi: '币', pinyin: 'bì' },
        { id: 2, hanzi: '安', pinyin: 'ān' },
      ],
    });
    const url = calledUrl();
    expect(url.origin + url.pathname).toBe(
      'https://translate.googleapis.com/translate_a/single',
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client: 'gtx',
      sl: 'auto',
      tl: 'zh-CN',
      dt: 't',
      q: 'Binance',
    });
  });

  it('asks for Vietnamese for a Han query and gives no pinyin', async () => {
    answer(googleBody('Binance', 'zh-CN'));
    const { translate } = service([
      { id: 1, hanzi: '币', pinyin: 'bì', levelOrder: 6 },
    ]);

    const result = await translate.translate('币安');
    expect(calledUrl().searchParams.get('tl')).toBe('vi');
    expect(result).toEqual({
      source: '币安',
      target: 'Binance',
      sourceLang: 'zh-CN',
      targetLang: 'vi',
      pinyin: null,
      words: [{ id: 1, hanzi: '币', pinyin: 'bì' }],
    });
  });

  it('sends only the query: no credentials, no identifying header, no redirects, a 3 s timeout', async () => {
    answer(googleBody('你好'));
    await service().translate.translate('xin chào');

    const init = fetchMock.mock.calls[0][1] ?? {};
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.redirect).toBe('error');
    expect(init.credentials ?? 'omit').toBe('omit');
    expect(init.headers).toBeUndefined();
    expect(init.body).toBeUndefined();
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers a cached query without calling Google again', async () => {
    answer(googleBody('你好'));
    const { translate } = service();
    const first = await translate.translate('hello');
    const second = await translate.translate('  hello ');
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reads the dictionary words again on a cache hit', async () => {
    answer(googleBody('币'));
    const { translate, prisma } = service([
      { id: 1, hanzi: '币', pinyin: 'bì', levelOrder: 6 },
    ]);
    await translate.translate('coin');
    prisma.$queryRaw.mockResolvedValueOnce([]);
    await expect(translate.translate('coin')).resolves.toMatchObject({
      target: '币',
      pinyin: '',
      words: [],
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses an invalid query with 400 before calling Google', async () => {
    const error = await errorOf(service().translate.translate('<script>'));
    expect(error.getStatus()).toBe(400);
    expect(error.getResponse()).toMatchObject({
      code: 'DICTIONARY_TRANSLATE_QUERY_INVALID',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['an upstream 429', () => answer({}, 429)],
    ['an upstream 500', () => answer({}, 500)],
    ['a body of the wrong shape', () => answer({ sentences: [] })],
    [
      'a body that is not JSON',
      () => fetchMock.mockResolvedValueOnce(new Response('<html>')),
    ],
    [
      'a network failure',
      () => fetchMock.mockRejectedValueOnce(new TypeError('fetch failed')),
    ],
    [
      'a timeout',
      () =>
        fetchMock.mockRejectedValueOnce(
          new DOMException('The operation timed out.', 'TimeoutError'),
        ),
    ],
  ])(
    'turns %s into 503 DICTIONARY_TRANSLATE_UNAVAILABLE, logged without the query',
    async (_name, arrange) => {
      arrange();
      const { translate } = service();

      const error = await errorOf(translate.translate('secretquery'));
      expect(error.getStatus()).toBe(503);
      expect(error.getResponse()).toMatchObject({
        code: 'DICTIONARY_TRANSLATE_UNAVAILABLE',
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).not.toContain('secretquery');
    },
  );

  it('does not cache a failure', async () => {
    answer({}, 500);
    answer(googleBody('你好'));
    const { translate } = service();
    await expect(translate.translate('hello')).rejects.toBeInstanceOf(
      HttpException,
    );
    await expect(translate.translate('hello')).resolves.toMatchObject({
      target: '你好',
    });
  });
});

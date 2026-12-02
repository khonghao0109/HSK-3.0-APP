import type { PrismaClient } from '@prisma/client';

import { ApiClient, PilotImportError } from './import-pilot-content';

// M2.13h: the content importers wait out 429 and send the same request again.
describe('ApiClient (M2.13h)', () => {
  const ok = () =>
    new Response(JSON.stringify({ success: true, data: { id: 1 } }), {
      status: 200,
    });
  const status = (code: number, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify({ success: false }), { status: code, headers });

  function client(responses: Response[]) {
    const fetchImpl = jest.fn(() => {
      const next = responses.shift();
      return next
        ? Promise.resolve(next)
        : Promise.reject(new Error('no response left'));
    });
    const sleep = jest.fn<Promise<void>, [number]>(() => Promise.resolve());
    const lines: string[] = [];
    const api = new ApiClient(
      {
        apiBaseUrl: 'http://api/v1',
        adminToken: 't',
        prisma: {} as PrismaClient,
        fetchImpl,
        sleep,
      },
      (line) => lines.push(line),
    );
    return { api, fetchImpl, sleep, lines };
  }

  it('waits Retry-After seconds on 429, then sends the same request again', async () => {
    const { api, fetchImpl, sleep, lines } = client([
      status(429, { 'retry-after': '2' }),
      ok(),
    ]);
    await expect(api.post('/admin/x', { a: 1 })).resolves.toEqual({ id: 1 });
    expect(sleep).toHaveBeenCalledWith(2000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(calls[1]).toEqual(calls[0]);
    expect(lines).toContain('POST /admin/x → 429, chờ 2s');
  });

  it('waits 15 s when Retry-After is missing or invalid', async () => {
    const { api, sleep } = client([
      status(429),
      status(429, { 'retry-after': 'soon' }),
      ok(),
    ]);
    await api.get('/admin/x');
    expect(sleep.mock.calls).toEqual([[15000], [15000]]);
  });

  it('throws after 20 answers of 429', async () => {
    const { api, fetchImpl, sleep } = client(
      Array.from({ length: 20 }, () => status(429, { 'retry-after': '1' })),
    );
    const error: unknown = await api.get('/admin/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PilotImportError);
    expect(error).toMatchObject({ httpStatus: 429 });
    expect(fetchImpl).toHaveBeenCalledTimes(20);
    expect(sleep).toHaveBeenCalledTimes(19);
  });

  it.each([400, 403, 409, 500, 503])('does not resend on %i', async (code) => {
    const { api, fetchImpl, sleep } = client([status(code), ok()]);
    await expect(api.get('/admin/x')).rejects.toBeInstanceOf(PilotImportError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('getAll reads every page of a list longer than the 100-row limit', async () => {
    const page = (n: number, from: number) =>
      new Response(
        JSON.stringify({
          success: true,
          data: Array.from({ length: n }, (_, i) => ({ id: from + i })),
        }),
        { status: 200 },
      );
    const { api, fetchImpl } = client([page(100, 1), page(50, 101)]);
    const rows = await api.getAll('/admin/cms/exercises?lessonId=7');
    expect(rows).toHaveLength(150);
    expect(
      (fetchImpl.mock.calls as unknown as [string][]).map(([url]) => url),
    ).toEqual([
      'http://api/v1/admin/cms/exercises?lessonId=7&page=1&limit=100',
      'http://api/v1/admin/cms/exercises?lessonId=7&page=2&limit=100',
    ]);
  });
});

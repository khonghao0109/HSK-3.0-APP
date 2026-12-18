import type { INestApplication } from '@nestjs/common';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';

import { createApp } from './app';
import { loadConfig } from './config/env';
import { PG_POOL, poolOptions } from './database/pg-pool';

const SECRET = 'test-internal-secret-0123456789abcdef';
const config = loadConfig({
  NODE_ENV: 'test',
  AI_RAG_SHARED_SECRET: SECRET,
  AI_PROVIDER: 'fake',
  AI_EMBEDDING_DIMENSIONS: '768',
  AI_DATABASE_URL: 'postgresql://rag:test-pw@127.0.0.1:5433/hsk_rag_test',
});

describe('rag-api HTTP boundary (M7.4b1)', () => {
  let app: INestApplication;
  let base: string;
  let logged: string;

  beforeAll(async () => {
    logged = '';
    const write = (chunk: unknown) => {
      logged += String(chunk);
      return true;
    };
    jest.spyOn(process.stdout, 'write').mockImplementation(write);
    jest.spyOn(process.stderr, 'write').mockImplementation(write);
    app = await createApp(config);
    await app.listen(0, '127.0.0.1');
    const server = app.getHttpServer() as Server;
    const { port } = server.address() as AddressInfo;
    base = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app.close();
    jest.restoreAllMocks();
  });

  const call = (
    path: string,
    init: { method?: string; secret?: string; body?: unknown } = {},
  ) =>
    fetch(`${base}${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(init.secret === undefined
          ? {}
          : { 'x-internal-secret': init.secret }),
        ...(init.body === undefined
          ? {}
          : { 'content-type': 'application/json' }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });

  it('answers GET /health without the secret', async () => {
    const response = await call('/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it.each([
    ['GET', '/internal/v1/chat'],
    ['POST', '/internal/v1/chat'],
    ['POST', '/health'],
    ['GET', '/health/extra'],
    ['GET', '/'],
    ['GET', '/anything/else'],
  ])('refuses %s %s without the secret', async (method, path) => {
    const response = await call(path, { method });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: { code: 'INTERNAL_SECRET_REQUIRED' },
    });
  });

  it('answers 401 before reading a body it cannot trust', async () => {
    for (const body of ['{bad', JSON.stringify({ x: 'a'.repeat(200_000) })]) {
      const response = await fetch(`${base}/internal/v1/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });
      expect(response.status).toBe(401);
    }
    expect((await fetch(`${base}/%ff`)).status).toBe(401);
  });

  it('answers liveness without parsing a body or a query', async () => {
    const response = await new Promise<{ status?: number; body: string }>(
      (resolve, reject) => {
        const outgoing = request(
          `${base}/health?name=x`,
          { method: 'GET', headers: { 'content-type': 'application/json' } },
          (incoming) => {
            let body = '';
            incoming.on('data', (chunk: Buffer) => (body += chunk.toString()));
            incoming.on('end', () =>
              resolve({ status: incoming.statusCode, body }),
            );
          },
        );
        outgoing.on('error', reject);
        // fetch refuses a body on GET; an attacker's client would not.
        outgoing.end('{bad');
      },
    );
    expect(response).toEqual({ status: 200, body: '{"status":"ok"}' });
  });

  it.each(['?userId=7', '?email[]=a@b.c', '?x=1'])(
    'refuses a query string on an internal route (%s)',
    async (query) => {
      const response = await call(`/internal/v1/chat${query}`, {
        secret: SECRET,
      });
      expect(response.status).toBe(400);
    },
  );

  it.each([
    ['a wrong secret of the same length', SECRET.replace(/.$/, 'X')],
    ['a prefix of the secret', SECRET.slice(0, -1)],
    ['the secret plus a suffix', `${SECRET}x`],
    ['an empty secret', ''],
  ])('refuses %s', async (_name, secret) => {
    expect((await call('/internal/v1/chat', { secret })).status).toBe(401);
  });

  it('lets a request with the secret through to routing', async () => {
    // Only POST is routed there (M7.4c5), so routing answers a GET with 404.
    expect((await call('/internal/v1/chat', { secret: SECRET })).status).toBe(
      404,
    );
  });

  it.each([
    [{ userId: 7 }],
    [{ message: 'x', email: 'a@example.com' }],
    [{ history: [{ role: 'user', text: 'x', name: 'An' }] }],
    [{ summary: { nested: { deeper: { token: 't' } } } }],
    [{ UserID: 7 }],
    [{ user_id: 7 }],
  ])('rejects a body that carries identity %j', async (body) => {
    const response = await call('/internal/v1/chat', { secret: SECRET, body });
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { code: 'IDENTITY_FIELD_NOT_ALLOWED' },
    });
  });

  it('accepts a body without identity keys', async () => {
    const response = await call('/internal/v1/chat', {
      secret: SECRET,
      // A valid turn since the route exists (M7.4c5); roleplay above HSK1 asks no database.
      body: {
        turnId: 't1',
        mode: 'roleplay',
        level: 'HSK2',
        message: 'tokenize this username',
        history: [],
      },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('"type":"result"');
  });

  it.each([
    ['broken JSON', '{"message": test-broken-json-value', 400],
    [
      'a body over the parser limit',
      JSON.stringify({ x: 'a'.repeat(200_000) }),
      413,
    ],
  ])(
    'answers %s with a fixed error that quotes nothing',
    async (_name, body, status) => {
      const response = await fetch(`${base}/internal/v1/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-secret': SECRET,
        },
        body,
      });
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({
        error: { code: 'REQUEST_VALIDATION_FAILED' },
      });
    },
  );

  it('answers a database failure with a fixed 503 and logs only its code', async () => {
    const DETAILS = [
      'test-db-host.internal',
      'test-db-user',
      'db.internal',
      'test-pw',
      'postgresql://',
    ];
    const failure = Object.assign(
      new Error(
        'connect ECONNREFUSED test-db-host.internal:5432 as "test-db-user" (postgresql://rag:test-pw@db.internal:5432/x)',
      ),
      { code: 'ECONNREFUSED', address: 'test-db-host.internal', port: 5432 },
    );
    const query = jest
      .spyOn(app.get<Pool>(PG_POOL), 'query')
      // Thrown inside the async retrieval, so the route sees a rejection.
      .mockImplementation(() => {
        throw failure;
      });
    const before = logged.length;
    let response: Response;
    try {
      response = await call('/internal/v1/retrieve', {
        secret: SECRET,
        body: { query: '你好' },
      });
      expect(query).toHaveBeenCalledTimes(1);
    } finally {
      query.mockRestore();
    }
    const text = await response.text();
    const output = logged.slice(before);
    for (const detail of DETAILS) {
      expect(text).not.toContain(detail);
      expect(output).not.toContain(detail);
    }
    // One line: a fixed label and the code, no message and no stack.
    expect(output.trimEnd().split('\n')).toEqual([
      expect.stringContaining('Retrieval failed (ECONNREFUSED, Error)'),
    ]);
    expect(response.status).toBe(503);
    expect(JSON.parse(text)).toEqual({
      error: { code: 'RETRIEVAL_UNAVAILABLE' },
    });
  });

  it('gives the pool a connection timeout and a statement timeout', () => {
    expect(poolOptions(config)).toEqual({
      connectionString: config.databaseUrl,
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
      query_timeout: 12_000,
    });
    expect(app.get<Pool>(PG_POOL).options).toMatchObject({
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
      query_timeout: 12_000,
    });
  });

  it('opens no database connection to start or to refuse a request', () => {
    expect(app.get<Pool>(PG_POOL).totalCount).toBe(0);
  });

  it('never writes the secret to the process output', () => {
    expect(logged).not.toContain(SECRET);
  });
});

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { startProxy } from './proxy';

describe('the recording proxy in front of rag-api', () => {
  let upstream: Server;
  let seen: { url?: string; secret?: string | string[]; body: string }[];

  beforeAll(async () => {
    seen = [];
    upstream = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      request.on('end', () => {
        seen.push({
          url: request.url,
          secret: request.headers['x-internal-secret'],
          body,
        });
        if (request.url === '/missing') {
          response.writeHead(401, { 'content-type': 'application/json' });
          response.end('{"error":{"code":"INTERNAL_SECRET_REQUIRED"}}');
          return;
        }
        response.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
        });
        response.write('data: {"type":"delta","text":"你"}\n\n');
        response.end('data: {"type":"result"}\n\n');
      });
    });
    await new Promise<void>((resolve) =>
      upstream.listen(0, '127.0.0.1', resolve),
    );
  });
  afterAll(() => new Promise((resolve) => upstream.close(resolve)));

  it('passes a call on unchanged, returns the answer unchanged and records both', async () => {
    const { port } = upstream.address() as AddressInfo;
    const proxy = await startProxy(`http://127.0.0.1:${String(port)}`);
    try {
      const body = '{"turnId":"t1","message":"[email] 你好"}';
      const response = await fetch(`${proxy.url}/internal/v1/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-secret': 'test-secret',
        },
        body,
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe(
        'text/event-stream; charset=utf-8',
      );
      const text = await response.text();
      expect(text).toBe(
        'data: {"type":"delta","text":"你"}\n\ndata: {"type":"result"}\n\n',
      );
      expect(seen).toEqual([
        { url: '/internal/v1/chat', secret: 'test-secret', body },
      ]);
      expect(proxy.exchanges).toEqual([
        { path: '/internal/v1/chat', body, response: text },
      ]);

      const refused = await fetch(`${proxy.url}/missing`, {
        method: 'POST',
        body: '{}',
      });
      expect(refused.status).toBe(401);
      expect(await refused.json()).toEqual({
        error: { code: 'INTERNAL_SECRET_REQUIRED' },
      });
    } finally {
      await proxy.close();
    }
  });

  it('listens on the loopback interface only', async () => {
    const proxy = await startProxy('http://127.0.0.1:9');
    try {
      expect(proxy.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    } finally {
      await proxy.close();
    }
  });
});

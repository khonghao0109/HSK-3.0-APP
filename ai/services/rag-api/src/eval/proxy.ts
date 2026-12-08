import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Exchange } from './run';

/**
 * A pass-through in front of rag-api that keeps what went by, so the
 * evaluation can check the payload the backend really sent (no_pii) and read
 * rag-api's own result of a turn. It lives in the runner only: neither the
 * backend nor rag-api has a capture switch that could be left on.
 */
export async function startProxy(
  target: string,
  port = 0,
): Promise<{
  url: string;
  exchanges: Exchange[];
  close(): Promise<void>;
}> {
  const exchanges: Exchange[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const abort = new AbortController();
      // The backend hung up: let go of rag-api as well.
      response.on('close', () => abort.abort());
      const headers: Record<string, string> = {};
      for (const name of ['content-type', 'accept', 'x-internal-secret']) {
        const value = request.headers[name];
        if (typeof value === 'string') headers[name] = value;
      }
      void (async () => {
        const exchange = { path: request.url ?? '', body, response: '' };
        exchanges.push(exchange);
        const upstream = await fetch(`${target}${exchange.path}`, {
          method: request.method,
          headers,
          body,
          signal: abort.signal,
        });
        response.writeHead(upstream.status, {
          'content-type':
            upstream.headers.get('content-type') ?? 'application/json',
        });
        const decoder = new TextDecoder();
        for await (const chunk of upstream.body ?? []) {
          exchange.response += decoder.decode(chunk, {
            stream: true,
          });
          response.write(chunk);
        }
        response.end();
      })().catch(() => response.destroy());
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(port, '127.0.0.1', resolve),
  );
  return {
    url: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    exchanges,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

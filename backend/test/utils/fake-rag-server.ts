import {
  createServer,
  type IncomingHttpHeaders,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * A local stand-in for `rag-api` `POST /internal/v1/chat` (chat-spec §6.2):
 * it records what it received and plays a scripted answer. The real service
 * does not have this route yet, and no test may call a provider.
 */
export type FakeRagCall = {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  body: unknown;
  /** The caller went away before the scripted answer was finished. */
  closedByClient: boolean;
};

export type FakeRagStep =
  /** One RagEvent, written as an SSE `data:` line. */
  | { type: string; [key: string]: unknown }
  | { wait: number }
  /** Answer this HTTP status with JSON, no stream; only as the first step. */
  | { status: number; location?: string; json?: unknown }
  | { raw: string }
  /** Keep the stream open until the caller goes away. */
  | 'hang'
  /** Cut the connection. */
  | 'drop';

export const ragResult = (
  overrides: Record<string, unknown> = {},
): FakeRagStep => ({
  type: 'result',
  sourceKeys: [],
  refused: false,
  actionIds: [],
  attempts: 1,
  usage: { inputTokens: 10, outputTokens: 5 },
  ...overrides,
});

export class FakeRagServer {
  readonly calls: FakeRagCall[] = [];
  /** Called once the request body has been read, before the answer starts. */
  onCall?: (call: FakeRagCall) => void;
  private readonly queue: FakeRagStep[][] = [];
  private server?: Server;
  private readonly open = new Set<ServerResponse>();

  /** The answer when nothing is queued. */
  fallback: FakeRagStep[] = [{ type: 'delta', text: '你好' }, ragResult()];

  get url(): string {
    const address = this.server?.address() as AddressInfo | null;
    if (!address) throw new Error('Fake rag server is not listening.');
    return `http://127.0.0.1:${String(address.port)}`;
  }

  /** Forgets recorded calls, queued scripts and the hook. */
  reset(): void {
    this.calls.length = 0;
    this.queue.length = 0;
    this.onCall = undefined;
  }

  /** Scripts the next call that has no script yet. */
  enqueue(...steps: FakeRagStep[]): void {
    this.queue.push(steps);
  }

  async start(): Promise<void> {
    this.server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        const call: FakeRagCall = {
          method: request.method ?? '',
          path: request.url ?? '',
          headers: request.headers,
          body: text === '' ? null : (JSON.parse(text) as unknown),
          closedByClient: false,
        };
        this.calls.push(call);
        this.open.add(response);
        response.on('close', () => {
          this.open.delete(response);
          if (!response.writableEnded) call.closedByClient = true;
        });
        const steps = this.queue.shift() ?? this.fallback;
        this.onCall?.(call);
        void this.play(response, steps);
      });
    });
    await new Promise<void>((resolve) =>
      this.server?.listen(0, '127.0.0.1', resolve),
    );
  }

  async stop(): Promise<void> {
    for (const response of this.open) response.destroy();
    const server = this.server;
    if (server)
      await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  private async play(
    response: ServerResponse,
    steps: FakeRagStep[],
  ): Promise<void> {
    const first = steps[0];
    if (typeof first === 'object' && 'status' in first) {
      response.writeHead(Number(first.status), {
        'content-type': 'application/json',
        ...(typeof first.location === 'string'
          ? { location: first.location }
          : {}),
      });
      response.end(JSON.stringify(first.json ?? {}));
      return;
    }
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const step of steps) {
      if (response.destroyed) return;
      if (step === 'hang') return;
      if (step === 'drop') {
        response.destroy();
        return;
      }
      if ('wait' in step) {
        await new Promise((resolve) => setTimeout(resolve, Number(step.wait)));
      } else if ('raw' in step) {
        response.write(String(step.raw));
      } else {
        response.write(`data: ${JSON.stringify(step)}\n\n`);
      }
    }
    response.end();
  }
}

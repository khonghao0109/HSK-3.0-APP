import { once } from 'node:events';
import { request as httpRequest, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import express, { type Request, type Response } from 'express';

import type { AiChatService } from './ai-chat.service';
import { AiChatController } from './ai.controller';
import type { AiService } from './ai.service';

describe('AiChatController POST /ai/chat', () => {
  let server: Server;
  /** What the route does with the request once it has arrived. */
  let handle: (request: Request, response: Response) => Promise<void>;
  let handled: Promise<void>;

  const controller = (chat: AiChatService['chat']) =>
    new AiChatController({} as AiService, { chat } as AiChatService);
  const call = (
    chat: AiChatService['chat'],
    request: Request,
    response: Response,
  ) =>
    controller(chat).chat(
      Object.assign(request, { user: { id: 1 } }),
      response,
      {},
    );
  const send = () => {
    const { port } = server.address() as AddressInfo;
    const outgoing = httpRequest({ host: '127.0.0.1', port, method: 'POST' });
    outgoing.on('error', () => undefined);
    outgoing.end();
    return outgoing;
  };

  beforeAll(async () => {
    const app = express();
    app.post('/', (request, response) => {
      handled = handle(request, response);
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
  });
  afterAll(() => new Promise((resolve) => server.close(resolve)));

  it('aborts at once when the learner went away while the guards ran', async () => {
    let aborted: boolean | undefined;
    const arrived = new Promise<void>((resolve) => {
      handle = async (request, response) => {
        resolve();
        // The time the guards take: the socket closes before the handler runs.
        await once(response, 'close');
        await call(
          (_userId, _body, _sink, signal) => {
            aborted = signal.aborted;
            return Promise.resolve();
          },
          request,
          response,
        );
      };
    });
    const outgoing = send();
    await arrived;
    outgoing.destroy();
    await handled;

    expect(aborted).toBe(true);
  });

  it('ends a response whose headers are out when the service throws', async () => {
    let state: boolean[] = [];
    handle = async (request, response) => {
      const failed = call(
        () => {
          response.writeHead(200, { 'content-type': 'text/event-stream' });
          response.write('event: meta\ndata: {}\n\n');
          return Promise.reject(new Error('test-service-broke'));
        },
        request,
        response,
      );
      await expect(failed).rejects.toThrow('test-service-broke');
      state = [response.headersSent, response.writableEnded];
      response.end();
    };
    const outgoing = send();
    await once(outgoing, 'response');
    await handled;

    expect(state).toEqual([true, true]);
  });

  it('leaves an error before the headers to the exception filter', async () => {
    let state: boolean[] = [];
    handle = async (request, response) => {
      const failed = call(
        () => Promise.reject(new Error('test-refused')),
        request,
        response,
      );
      await expect(failed).rejects.toThrow('test-refused');
      state = [response.headersSent, response.writableEnded];
      response.status(503).end();
    };
    const outgoing = send();
    await once(outgoing, 'response');
    await handled;

    expect(state).toEqual([false, false]);
  });
});

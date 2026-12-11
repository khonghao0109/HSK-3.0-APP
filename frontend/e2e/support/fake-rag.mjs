// fake-rag.mjs: a stand-in for rag-api POST /internal/v1/chat for the web e2e stack (M7.4d2 Pha A).
// Same RagEvent SSE protocol as backend/test/utils/fake-rag-server.ts; never calls a provider.
// Env: FAKE_RAG_PORT, FAKE_RAG_SECRET (must equal the backend's AI_RAG_SHARED_SECRET),
// FAKE_RAG_SCRIPT (JSON file keyed by the learner's exact message, re-read on every call),
// FAKE_RAG_SOURCE_KEYS (comma list used when a script entry gives none), FAKE_RAG_DELAY_MS (per delta, default 120).
// Script entry: { text?, sourceKeys?, actionIds?, refused?, error?: 'unavailable'|'rate_limited'|..., errorAfter?: n deltas, hang?: true, delayMs? }
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const port = Number(process.env.FAKE_RAG_PORT ?? 3331);
const secret = process.env.FAKE_RAG_SECRET ?? '';
const defaultKeys = (process.env.FAKE_RAG_SOURCE_KEYS ?? '')
  .split(',')
  .filter(Boolean);
const defaultDelay = Number(process.env.FAKE_RAG_DELAY_MS ?? 120);

function scriptFor(message) {
  const file = process.env.FAKE_RAG_SCRIPT;
  if (!file) return {};
  try {
    return JSON.parse(readFileSync(file, 'utf8'))[message] ?? {};
  } catch {
    return {};
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

createServer((request, response) => {
  if (request.method === 'GET' && request.url === '/health') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end('{"ok":true}');
    return;
  }
  if (
    request.method !== 'POST' ||
    request.url !== '/internal/v1/chat' ||
    request.headers['x-internal-secret'] !== secret
  ) {
    response.writeHead(401).end();
    return;
  }
  const chunks = [];
  request.on('data', (chunk) => chunks.push(chunk));
  request.on('end', async () => {
    let body = {};
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      response.writeHead(400).end();
      return;
    }
    const message = typeof body.message === 'string' ? body.message : '';
    const turn = scriptFor(message);
    console.log(
      JSON.stringify({
        at: new Date().toISOString(),
        mode: body.mode,
        message,
        turn,
      }),
    );
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (event) => {
      if (!response.destroyed)
        response.write(`data: ${JSON.stringify(event)}\n\n`);
    };
    if (turn.error && turn.errorAfter === undefined) {
      send({ type: 'error', code: turn.error, attempts: 1 });
      response.end();
      return;
    }
    const words = (turn.text ?? `fake: ${message}`).match(/\S+\s*/g) ?? [];
    let sent = 0;
    for (const word of words) {
      if (response.destroyed) return;
      await sleep(turn.delayMs ?? defaultDelay);
      send({ type: 'delta', text: word });
      sent += 1;
      if (turn.error && sent === turn.errorAfter) {
        send({ type: 'error', code: turn.error, attempts: 1 });
        response.end();
        return;
      }
    }
    if (turn.hang) return;
    send({
      type: 'result',
      sourceKeys: turn.sourceKeys ?? defaultKeys,
      refused: turn.refused === true,
      actionIds: turn.actionIds ?? [],
      attempts: 1,
      usage: { inputTokens: 10, outputTokens: words.length },
    });
    response.end();
  });
}).listen(port, '127.0.0.1', () =>
  console.log(`fake-rag listening on ${port}`),
);

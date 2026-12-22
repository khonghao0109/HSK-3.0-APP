// fake-google-translate.mjs: stands in for translate.googleapis.com/translate_a/single (Q569)
// in the web e2e stack, so no e2e run calls Google. Env: FAKE_TRANSLATE_PORT.
// Answers the queries below; any other query gets 503, so the card stays hidden
// (as when Google blocks the endpoint) and older specs see what they saw before.
import { createServer } from 'node:http';

const port = Number(process.env.FAKE_TRANSLATE_PORT ?? 3332);
const ANSWERS = {
  // learner-dictionary.spec.ts: 测试词典 is that spec's fixture word.
  'Binance e2e': [[['测试词典', 'Binance e2e', null, null, 10]], null, 'en'],
};

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://fake');
  const answer =
    request.method === 'GET' && url.pathname === '/translate_a/single'
      ? ANSWERS[url.searchParams.get('q') ?? '']
      : undefined;
  if (!answer) {
    response.writeHead(503).end();
    return;
  }
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify(answer));
}).listen(port, '127.0.0.1');

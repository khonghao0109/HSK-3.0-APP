// Cầu SES v2 -> mailpit cho bản demo (TN.1). Backend cấm MAIL_PROVIDER=mailpit khi
// NODE_ENV=production; adapter SES của nó trỏ vào đây qua AWS_ENDPOINT_URL_SESV2.
// Chỉ nghe ở mạng nội bộ của compose, không kiểm chữ ký AWS. Có nhà cung cấp email thật thì bỏ.
import { createServer } from 'node:http';

const mailpit = process.env.MAILPIT_URL;
const MAX_BODY_BYTES = 1024 * 1024;

const server = createServer(async (req, res) => {
  const reply = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method === 'GET' && req.url === '/health') return reply(200, { status: 'ok' });
  if (req.method !== 'POST' || req.url !== '/v2/email/outbound-emails') return reply(404, {});
  try {
    let raw = '';
    for await (const chunk of req.setEncoding('utf8')) {
      raw += chunk;
      if (raw.length > MAX_BODY_BYTES) return reply(413, {});
    }
    const { FromEmailAddress, Destination, Content } = JSON.parse(raw);
    const { Subject, Body } = Content.Simple;
    const sent = await fetch(`${mailpit}/api/v1/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        From: { Email: FromEmailAddress },
        To: Destination.ToAddresses.map((Email) => ({ Email })),
        Subject: Subject.Data,
        Text: Body.Text?.Data,
        HTML: Body.Html?.Data,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!sent.ok) throw new Error(`mailpit HTTP ${sent.status}`);
    reply(200, { MessageId: (await sent.json()).ID });
  } catch (error) {
    // Chỉ tên lỗi: nội dung thư có link đặt lại mật khẩu.
    console.error(`send failed: ${error.name}`);
    // 503: pg-boss của worker thử lại.
    reply(503, {});
  }
});

server.listen(8080);
process.on('SIGTERM', () => server.close(() => process.exit(0)));

# `ai/`: dịch vụ RAG cho chat AI (M7.4)

`ai/services/rag-api` là service NestJS + TypeScript tách riêng (ADR-008 §6,
[ADR-010](../docs/adr/ADR-010-AI-CHAT-GEMINI.md), [chat-spec](../docs/ai/chat-spec.md)). Nó có
`package-lock.json` riêng và PostgreSQL + pgvector riêng, không đọc database lõi và không nhận
`userId`, email, tên hay token của người dùng.

Trạng thái (M7.4b Pha 1): khung service, migration đầu tiên, adapter Gemini và provider giả. Chưa
có ingest, truy xuất, route chat. **Chưa lần nào gọi Gemini thật.**

## Chạy

```bash
cd ai/services/rag-api
npm ci --ignore-scripts
npm run lint:check && npm run format:check && npm run typecheck && npm run build && npm test
```

Database (cổng 5433, chỉ nghe ở 127.0.0.1):

```bash
docker compose --profile ai up -d --wait ai-postgres
```

```bash
AI_TEST_DATABASE_URL=postgresql://rag:test-local-rag-postgres@127.0.0.1:5433/hsk_rag_migration_test npm run test:db
```

`test:db` xoá và tạo lại database trong URL, nên tên database phải kết thúc bằng `test`, `e2e`,
`verify`, `disposable` hoặc `hardening`. Áp migration vào database thật: `npm run build && npm run migrate`
(chỉ cần `AI_DATABASE_URL`, không cần key hay secret).

## Biến môi trường

Service kiểm khi khởi động và **không chạy** nếu thiếu hoặc sai; lỗi chỉ in tên biến.

| Biến | Bắt buộc | Ý nghĩa |
| --- | --- | --- |
| `AI_RAG_SHARED_SECRET` | có, ≥ 32 ký tự | backend gửi trong header `x-internal-secret` |
| `AI_PROVIDER` | có | `gemini` hoặc `fake`; `fake` chỉ được nhận khi `NODE_ENV` là `test` hoặc `development` |
| `GEMINI_API_KEY` | khi `gemini` | PO cấp; chỉ gửi qua header `x-goog-api-key` |
| `AI_CHAT_MODEL`, `AI_EMBEDDING_MODEL` | khi `gemini` | `gemini-3.5-flash-lite`, `gemini-embedding-2` |
| `AI_EMBEDDING_DIMENSIONS` | có | phải là `768` (cột `vector(768)`) |
| `AI_DATABASE_URL` | có | PostgreSQL + pgvector của riêng service |
| `AI_RAG_HOST`, `AI_RAG_PORT` | không | mặc định `127.0.0.1`, `3300` |

## Ranh giới HTTP

- `GET /health` trả `{ "status": "ok" }`, không cần secret, không đọc body.
- Mọi request khác, kể cả đường dẫn không tồn tại, phải có `x-internal-secret` đúng (so sánh hằng
  thời gian), nếu không trả `401 INTERNAL_SECRET_REQUIRED` trước khi body được đọc.
- Body có khoá `userId`, `user_id`, `email`, `name` hoặc `token` ở bất kỳ tầng nào, hoặc request có
  query string, bị trả `400 IDENTITY_FIELD_NOT_ALLOWED`. Đây là lớp chặn dự phòng theo danh sách cấm: khi thêm
  route chat (M7.4b3/c3), route đó vẫn phải kiểm body theo danh sách cho phép của chat-spec §6.2.

## Nội dung để truy xuất

Backend xuất nội dung công khai thành JSONL; `rag-api` sẽ nạp file này ở M7.4b3:

```bash
cd backend
DATABASE_URL=... npm run content:export:ai -- --out /tmp/hsk-ai-content.jsonl
```

Tuỳ chọn: `--levels HSK1,HSK2,HSK3` (mặc định, áp cho từ vựng) và `--include-textbook-courses`.
Chat-spec §3.1 cấm ingest giáo trình khi PO chưa cho phép, nên **mặc định lệnh bỏ mọi bài học và
topic thuộc khoá loại `textbook`**; chỉ thêm cờ sau khi PO xác nhận. Cờ lạ hoặc thiếu giá trị làm
lệnh dừng với lỗi.

Mỗi dòng: `key` (`word:{id}`, `grammar:{code}`, `topic:{lessonId}:{topicId}`, `lesson:{id}`),
`type`, `level`, `title`, `text`, `citation` (chat-spec §3.2), `path` trong app web (`null` với điểm
ngữ pháp vì chưa có trang riêng) và `course` (mã khoá của bài học hoặc topic, nếu thuộc một khoá). Lệnh chỉ đọc; không xuất bài tập, câu hỏi thi, đáp án, lời giải.

## Adapter provider

`src/provider/chat-provider.ts` là interface của ADR-010 §4. `GeminiProvider` gọi REST bằng `fetch`
của Node (không SDK); `FakeProvider` trả kết quả cố định cho test và cho các pha chưa có key.

| Điểm | Cách làm |
| --- | --- |
| Chat | `POST /v1beta/interactions`, `stream: true`, `store: false`, đặt đủ 5 nhóm `safety_settings` ở `block_medium_and_above` |
| Lịch sử | gộp các lượt trước thành văn bản trong một `user_input` (xem ghi chú dưới) |
| Embedding | `POST /v1beta/models/{model}:embedContent`, `output_dimensionality: 768`, mỗi văn bản một request |
| Timeout | 10 giây tới token đầu, 45 giây cả lượt |
| Thử lại | tối đa một lần cho `unavailable` và `rate_limited` khi `Retry-After` vắng hoặc ≤ 2 giây; không bao giờ sau khi đã phát token |
| Kết thúc lượt | chỉ `completed`, hoặc `incomplete` đã có chữ, mới là câu trả lời; còn lại là `unavailable` |

Ghi chú lịch sử: tài liệu yêu cầu khi gửi lại lượt của model phải gửi kèm nguyên các bước `thought`
và chữ ký của chúng. Backend chỉ lưu văn bản (ADR-010 §2), nên adapter không gửi bước
`model_output` nào.

Tài liệu chính thức đã đọc ngày 07/12/2026:

| Nội dung | URL |
| --- | --- |
| Endpoint, `store`, lịch sử stateless | <https://ai.google.dev/gemini-api/docs/interactions>, <https://ai.google.dev/gemini-api/docs/text-generation> |
| Sự kiện SSE, `usage` | <https://ai.google.dev/gemini-api/docs/streaming>, <https://ai.google.dev/api/interactions-api> |
| `safety_settings` | <https://ai.google.dev/gemini-api/docs/safety-settings> |
| Chữ ký `thought` | <https://ai.google.dev/gemini-api/docs/thinking> |
| Mã lỗi (429 theo phút và theo ngày) | <https://ai.google.dev/gemini-api/docs/api-errors> |
| Embedding, tiền tố tác vụ | <https://ai.google.dev/gemini-api/docs/embeddings>, <https://ai.google.dev/api/embeddings> |
| Xác minh free tier (403) | <https://ai.google.dev/gemini-api/docs/troubleshooting> |

Chưa xác minh được nếu không có key thật: hình dạng lỗi 429 của endpoint embedding (không có trong
tài liệu), việc `Retry-After` có được gửi hay không, và chất lượng khi gộp lịch sử thành văn bản.

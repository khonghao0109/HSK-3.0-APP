# `ai/`: dịch vụ RAG cho chat AI (M7.4)

`ai/services/rag-api` là service NestJS + TypeScript tách riêng (ADR-008 §6,
[ADR-010](../docs/adr/ADR-010-AI-CHAT-GEMINI.md), [chat-spec](../docs/ai/chat-spec.md)). Nó có
`package-lock.json` riêng và PostgreSQL + pgvector riêng, không đọc database lõi và không nhận
`userId`, email, tên hay token của người dùng.

Trạng thái (M7.4b Pha 2): khung service, hai migration, adapter Gemini và provider giả, lệnh ingest,
route truy xuất nội bộ. Chưa có route chat và prompt. **Chưa lần nào gọi Gemini thật**: mọi test
dùng provider giả, nên chưa có số liệu chất lượng truy xuất nào.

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
| `AI_RETRIEVAL_MIN_SCORE` | không | ngưỡng điểm cosine tối thiểu, trong [0, 1], mặc định `0.5` (**tạm**, chỉnh ở M7.4c6 khi đo bằng model thật) |

## Ranh giới HTTP

- `GET /health` trả `{ "status": "ok" }`, không cần secret, không đọc body.
- Mọi request khác, kể cả đường dẫn không tồn tại, phải có `x-internal-secret` đúng (so sánh hằng
  thời gian), nếu không trả `401 INTERNAL_SECRET_REQUIRED` trước khi body được đọc.
- Body có khoá `userId`, `user_id`, `email`, `name` hoặc `token` ở bất kỳ tầng nào, hoặc request có
  query string, bị trả `400 IDENTITY_FIELD_NOT_ALLOWED`. Đây là lớp chặn dự phòng theo danh sách cấm: khi thêm
  route chat (M7.4b3/c3), route đó vẫn phải kiểm body theo danh sách cho phép của chat-spec §6.2.

- Body JSON hỏng hoặc quá lớn trả `400`/`413` với `REQUEST_VALIDATION_FAILED`, không lặp lại nội dung.

### `POST /internal/v1/retrieve`

Body chỉ nhận đúng các khoá sau; khoá lạ hoặc sai kiểu trả `400 REQUEST_VALIDATION_FAILED`:

| Khoá | Kiểu | Ghi chú |
| --- | --- | --- |
| `query` | chuỗi 1–1000 ký tự | bắt buộc |
| `levels` | mảng 1–7 mã cấp, đúng một trong `HSK1`…`HSK6`, `HSK7_9` | có thì chỉ lấy dòng đúng cấp; dòng không có cấp bị loại |
| `types` | mảng `word`, `grammar`, `topic`, `lesson` | không lặp |
| `topK` | số nguyên 1–20 | mặc định 5 |

Trả `{ "results": [{ "sourceKey", "title", "content", "citation", "appPath", "score" }] }`, mỗi nguồn
một kết quả (đoạn điểm cao nhất), `score = 1 − khoảng cách cosine`. Kết quả dưới ngưỡng bị bỏ, nên
danh sách có thể rỗng. Việc gắn nhãn "ngoài giáo trình" (Q389, chat-spec §6.2) là của route chat,
chưa làm. Lỗi provider trả `503 PROVIDER_<MÃ>`; lỗi database trả `503 RETRIEVAL_UNAVAILABLE` và log
chỉ ghi mã lỗi. Chưa có index vector: quét tuần tự đo được trung vị 27 ms ở 5.000 dòng và 78 ms
ở 20.000 dòng (vector ngẫu nhiên 768 chiều, Docker trên máy dev, 20 lượt sau một lượt làm nóng). Số dòng của kho thật
**chưa đo**.

## Nội dung để truy xuất

Backend xuất nội dung công khai thành JSONL; lệnh ingest của `rag-api` nạp file này:

```bash
cd backend
DATABASE_URL=... npm run content:export:ai -- --out /tmp/hsk-ai-content.jsonl
```

Tuỳ chọn: `--levels HSK1,HSK2,HSK3` (mặc định, áp cho từ vựng) và `--include-textbook-courses`.
**Mặc định lệnh bỏ mọi bài học và topic thuộc khoá loại `textbook`.** Q395 (PO 07/12/2026) cho phép
thêm `--include-textbook-courses` khi chạy **nội bộ và demo hội đồng** (cùng phạm vi Q393: Gemini free
tier, tài khoản được cấp). Giới hạn: không dùng cờ này cho kho phục vụ người dùng thật; trước khi mở
cho người dùng thật phải quyết định lại cùng lúc với việc chọn gói trả phí hoặc provider khác. Cờ lạ
hoặc thiếu giá trị làm lệnh dừng với lỗi.

Mỗi dòng: `key` (`word:{id}`, `grammar:{code}`, `topic:{lessonId}:{topicId}`, `lesson:{id}`),
`type`, `level`, `title`, `text`, `citation` (chat-spec §3.2), `path` trong app web (`null` với điểm
ngữ pháp vì chưa có trang riêng) và `course` (mã khoá của bài học hoặc topic, nếu thuộc một khoá). Lệnh chỉ đọc; không xuất bài tập, câu hỏi thi, đáp án, lời giải.

### Ingest

```bash
cd ai/services/rag-api
npm run build && npm run migrate
npm run ingest -- --file /tmp/hsk-ai-content.jsonl
```

Tuỳ chọn: `--confirm-shrink`, `--embeds-per-minute N` (mặc định 60), `--max-chunk-chars N` (mặc định
2000). Lệnh đọc cấu hình như service (provider, model, `AI_DATABASE_URL`).

- **File là toàn bộ sự thật.** Mỗi dòng được kiểm theo schema chặt trước khi ghi; dòng sai thì lệnh
  dừng, báo số dòng và không ghi gì. Nguồn không còn trong file bị xoá khỏi `rag_document`.
- Dòng có nội dung không đổi **không** được embed lại (chỉ đổi mã khoá `course` cũng không tính là đổi,
  vì bảng không lưu mã khoá). Dòng dài hơn ngưỡng được chia thành nhiều
  đoạn, mọi đoạn giữ nguyên `citation` và `app_path`.
- Lệnh từ chối file rỗng, và từ chối file có ít hơn một nửa số nguồn đang có trong bảng trừ khi có
  `--confirm-shrink`.
- Mỗi đoạn một lần gọi provider, ghi vector ngay, giãn cách theo `--embeds-per-minute`. Khi provider
  báo `rate_limited` hoặc `quota_exhausted`, lệnh dừng sạch với mã thoát `75`, giữ mọi vector đã có;
  chạy lại cùng file sẽ embed tiếp phần còn thiếu. Lỗi provider khác: mã `76`. Lỗi còn lại: mã `1`.
- Lệnh chỉ in số đếm: `inserted`, `updated`, `unchanged`, `deleted` (theo nguồn), `embedded`,
  `remaining` (theo đoạn). Hai lần ingest không chạy chồng nhau (khoá advisory).
- Giữa lúc ghi lại một dòng đã đổi và lúc embed xong, nguồn đó tạm vắng trong kết quả truy xuất.

## Adapter provider

`src/provider/chat-provider.ts` là interface của ADR-010 §4. `GeminiProvider` gọi REST bằng `fetch`
của Node (không SDK); `FakeProvider` trả kết quả cố định cho test và cho các pha chưa có key.

| Điểm | Cách làm |
| --- | --- |
| Chat | `POST /v1beta/interactions`, `stream: true`, `store: false`, đặt đủ 5 nhóm `safety_settings` ở `block_medium_and_above` |
| Lịch sử | gộp các lượt trước thành văn bản trong một `user_input` (xem ghi chú dưới) |
| Embedding | `POST /v1beta/models/{model}:embedContent`, `output_dimensionality: 768`, mỗi văn bản một request; tài liệu gửi dạng `title: {tiêu đề} \| text: {đoạn}` |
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

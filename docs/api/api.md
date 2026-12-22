# API Specification — HSK System

## 0. Trạng thái tài liệu

Cập nhật 22/12/2026 (Q566): `GET /dictionary` nhận `-` trong query Latin; so nghĩa không phân biệt gạch nối và khoảng trắng ("wifi", "wi-fi", "wi fi" cùng khớp "Wi-Fi"); từ có nghĩa khớp chính xác xếp trước nhóm pinyin (A.5); migration `20261222090000_meaning_search_hyphen_trgm` (chỉ thêm index); response và `openapi.json` không đổi. Trước đó, 15/12/2026 (M5.6, M5.7): thêm A.16 báo lỗi nội dung và khiếu nại; `GET /admin/dashboard` thêm `operations.overdueContentReports`; migration `20261216090000_content_report`. Trước đó, 14/12/2026 (GĐ4-CLOSE FIX1): thêm `GET /onboarding/levels` (A.6, Q503); `GET /learning/path` và `units` của khoá `topic` không còn trả cấp chưa có bài sẵn sàng; người học `blocked` vẫn tắt được nhắc học (A.3b); không migration. Trước đó, 12/12/2026 (M3.4d): `GET /dictionary/words/:id` thêm `hanViet` và `characters` (bộ thủ, âm Hán Việt, số nét từng chữ); thêm `GET /dictionary/characters/:hanzi` (A.5, trang Hán tự); migration chỉ thêm `20261214120000_hanzi_radicals`; `openapi.json` và type sinh của frontend, mobile đổi theo. Cùng ngày (M3.8b, Q481): thêm `GET /dictionary/saved-words` (A.5, Sổ từ: từ đã lưu của chính người học còn công khai, mới lưu trước, lọc `levelCode` theo cấp công bố đầu tiên và `q` như tìm từ điển, phân trang tối đa 50, `Cache-Control: no-store`, hạn mức đọc từ điển); không migration; `openapi.json` và type sinh của frontend, mobile đổi theo. Trước đó, 11/12/2026 (M3.7 Pha 3a): dạng bài `dictation` (nghe chép chính tả, R9, Q455): `content.inputMode` `hanzi|pinyin`, answer `{ acceptedTexts, pinyin? }`, audio bắt buộc khi publish như `listening_choice` (A.7, A.9, A.11); attempt nhận `{ text }`, `correctAnswer` dạng `{ acceptedTexts, caseSensitive: false, pinyin }`, thêm `toneMismatch?: true` khi đúng âm sai thanh (vẫn sai); migration `20261211090000_exercise_type_dictation`, `20261211090100_dictation_audio_scope`; `openapi.json` và type sinh của frontend, mobile đổi theo. Cùng ngày (M3.6 Pha 1a, 1b): thêm `GET /learning/mistakes` và `GET /learning/mistakes/summary` (A.7d, sổ lỗi sai, R8, Q453, Q454): chỉ đọc; câu sai của bài tập bài học và câu thi đã chấm (đọc từ bản chụp đề); không migration; `openapi.json` và type sinh của frontend, mobile đổi theo. Trước đó, 09/12/2026 (M7.4d1): thêm `GET /admin/ai/runtime` (A.14, đọc kill switch, không ghi `AuditLog`); `AiRuntime.updatedAt` có thể `null` khi chưa từng ghi; mỗi lượt bị trần project từ chối ghi một dòng log `AI turn refused code=project_cap window=day|minute`; không migration; `openapi.json` và type sinh của frontend, mobile đổi theo. Trước đó, 08/12/2026 (M7.4c6): mỗi phần tử của `GET /ai/conversations` có thêm `title` và `preview` **luôn có trong phản hồi, có thể `null`; trong OpenAPI là tuỳ chọn cho tới khi contract của mobile khai báo** (một dòng, tối đa 80 và 120 đơn vị UTF-16); `GET /ai/conversations/:id/messages` nhận `order=asc|desc` (mặc định `asc`); A.14; không migration; `openapi.json` và type sinh của frontend, mobile đổi theo. Trước đó, 07/12/2026 (M7.4c5b): mỗi nguồn trong `citations` của `POST /ai/chat` (JSON và sự kiện SSE `citations`) và của `GET /ai/conversations/:id/messages` có thêm `label` **bắt buộc** (tối đa 120 ký tự) và được lọc lại theo policy công khai ở ba chỗ (lúc trả lời, lúc phát lại, lúc đọc lịch sử); `outOfCurriculum` tính sau khi lọc; backend gửi `extraSources` (từ điển khớp đúng) cho `rag-api` ở lượt `assistant` và `explain`; A.14; không migration; `openapi.json` và type sinh của frontend, mobile đổi theo (bốn schema `Ai…CitationDto`, `citations` của `AiChatAnswerDto` và `AiMessageDto` thành union). Trước đó, cùng ngày (M7.4c5 pha 5): `level` gửi AI đổi sang cấp của bài **vừa học gần nhất** trong khoá hiện tại (Q398; thay luật "vị trí lộ trình" của M7.4c4); backend không còn gửi `question.passage` lấy từ `content` của nhóm câu (chưa client nào hiển thị `content`); hỏi tiếp về một câu sai thì client gửi lại đúng `context` đó; `rag-api` có route nội bộ `POST /internal/v1/chat` (chat-spec §6.2); A.14; không migration, `openapi.json` không đổi. Trước đó, cùng ngày (M7.4c4 phần B): `POST /ai/chat` (A.14) nhận `exam_question`, `exercise_attempt` (backend tự đọc câu từ bản chụp của bài đã kết thúc; `404 AI_CONTEXT_NOT_FOUND`, `422 AI_CONTEXT_NOT_ALLOWED`) và `coach_review` cùng mọi lượt trong hội thoại `coach` (kèm số liệu khử định danh, chat-spec §7); `done` và câu trả lời JSON thêm `nextActions?`; `level` gửi AI là cấp của bài đang học trong khoá hiện tại (PO 07/12); không migration; `openapi.json` và type sinh của frontend, mobile đổi theo (`AiChatAnswerDto.nextActions` và hai schema mới). Trước đó, cùng ngày (M7.4c4 phần A): `GET /ai/status` trả `{ available: false }` (kèm `hasHistory` nếu còn lịch sử) cả khi kill switch trong database tắt; hai route `DELETE /ai/conversations…` vào allowlist consent (A.3b, 15 route); `scenario` của lượt mở nhập vai được lưu và gửi lại ở mọi lượt sau (Q397), không route nào trả nó; lượt đã gọi `rag-api` không bao giờ được hoàn bởi lần quét 2 phút (`AiTurn.ragCalledAt`); job `ai.purge-quota-ledger` dọn sổ hạn mức sau 30 ngày; migration `20261207150000_ai_scenario_and_rag_marker`; `openapi.json` không đổi. Trước đó, cùng ngày (M7.4c3 pha b): thêm `POST /ai/chat` vào A.14 (gửi một tin, trả SSE hoặc JSON; thứ tự kiểm chat-spec §1.2; hạn mức, hoàn lượt, trần project; gọi `rag-api` nội bộ); `GET /ai/status` hoàn lượt giữ chỗ quá 2 phút trước khi đọc; không migration; `openapi.json` và type sinh của frontend, mobile đổi theo (thêm một path và sáu schema; enum `PlacementViewDto.status` chỉ đổi thứ tự, nay ghim theo schema). Trước đó, cùng ngày (M7.4c3 pha a): thêm A.14, cổng chat AI trừ `POST /ai/chat` (pha b): `GET /ai/status`, xem và xoá lịch sử, phản hồi, công tắc giảng viên AI, và ba nhóm route admin (cấp quyền, kill switch, danh sách phản hồi); feature flag `AI_CHAT_ENABLED` (mặc định tắt); migration `20261207120000_ai_runtime_state`; `openapi.json` và type sinh của frontend, mobile đổi theo. Trước đó, 03/12/2026 (M2.3b-F1): `POST /onboarding/placements/:id/apply` (A.6b) trả `409 PLACEMENT_NOT_APPLICABLE` khi người học đang theo khoá `textbook` đang xuất bản (§1.3, Q374, Q384); replay của lần áp dụng đã thành công vẫn trả kết quả cũ. Không migration, `openapi.json` không đổi. Trước đó, cùng ngày (M2.3b Pha B): `GET /onboarding/status` thêm `placementEnabled` (A.6): flag bật và ngân hàng placement dùng được, không xét loại khoá, cho lối vào ở Hồ sơ (§1.1, Q374). Chỉ thêm field; `openapi.json` không đổi vì route này chưa khai schema response. Trước đó, cùng ngày (M2.3a Pha B): A.6b thêm `latest-result`, `:id/result`, `:id/review` (xem lại từng câu kèm đáp án, chỉ bài `completed`, Q378) và `:id/apply` (tạo goal và lộ trình mới từ kết quả, Q379, Q381); mã lỗi `PLACEMENT_NOT_COMPLETED`, `PLACEMENT_ALREADY_APPLIED`, `PLACEMENT_GOAL_CHANGED`, `PLACEMENT_GOAL_REQUIRED`; `GET /onboarding/status` thêm `placementAvailable` (A.6); `GET /media/:mediaId/access` cấp grant cho ảnh câu placement của chính người học (A.11). Không migration. Trước đó, cùng ngày (M2.3a Pha A): thêm A.6b, 4 route placement sau feature flag `PLACEMENT_ENABLED` (mặc định tắt): bắt đầu, bài đang làm, trả lời, bỏ bài; không trả đáp án hay đúng/sai khi bài chưa xong (R1); route `…/complete` dự kiến bị bỏ vì server tự kết thúc bài; `result`, `latest-result`, xem lại và `apply` để Pha B. Trước đó: cập nhật 01/12/2026 (M2.13g, Q366): block `text` của topic `key_text` nhận `audioMediaId` tuỳ chọn trong CMS (block đầu của một đoạn văn bài khoá; topic loại khác từ chối key này); 4 route learner trả `audio` thay cho id thô ở block `text` đó (A.7, A.8), block `text` không có audio giữ nguyên dạng; `GET /media/:mediaId/access` cấp grant cho audio đó (A.11). Trước đó, cùng ngày (Q364): `word` của hàng đợi và phiên ôn (A.7b) thêm `audio` (audio ready của Word hoặc `null`, cùng shape với A.5), phát qua `GET /media/:mediaId/access`. Trước đó, cùng ngày (M2.12c, Q363): khi `Course.keyTextVisible = false`, topic `key_text` của bài thuộc khoá đó bị ẩn ở mọi route learner (A.4, A.7, A.7c), kể cả readiness, bài tập gắn topic đó và grant audio bài khoá (A.11); shape response không đổi. Trước đó, 25/11/2026 (M2.13d): block `dialogue` của `Topic.content` nhận `audioMediaId` tuỳ chọn trong CMS; 4 route learner trả `audio` thay cho id thô (A.7, A.8) và `GET /media/:mediaId/access` cấp grant cho audio đó. Trước đó, 16/11/2026 (M3.4b, Q303–Q311): `GET /dictionary/words/:id` thêm `audio` (khi đó luôn `null`; M2.13c2, 24/11/2026, bật audio ready của Word cho trường này và thêm `words[].audio` ở lesson detail), `examples[]`, `related[]` (A.5); `word` của A.7b là tập con. Trước đó (M3.4a, Q293): `GET /dictionary` nhận pinyin có dấu thanh, số thanh, viết liền hoặc cách, `v` = `ü`; xếp khớp trọn > tiền tố > trigram (A.5, R6); 18/11/2026: thêm tiêu chí đúng thanh điệu đã gõ ngay sau khớp trọn. Response không đổi. Trước đó, 12/11/2026 (M3.3 Pha C): thêm `GET`/`PUT /review/preferences` (Q279–Q280), lọc cấp và trần thẻ mỗi ngày cho hàng đợi và phiên ôn (Q281/Q282, `dailyLimitReached`, `409 REVIEW_DAILY_LIMIT_REACHED`), `retrySessionId` cho `POST /review/sessions` (Q278), `timezone` trong `GET /review/overview` (Q276); tất cả ở A.7b. M3.3 Pha B: thêm `GET /review/overview` (A.7b, Q268). Trước đó (M3.2 Pha B): thêm 4 route phiên ôn `/review/sessions…` (A.7b, Q253/Q254), hàng đợi lọc bằng `PUBLIC_WORD_WHERE` (Q255). Pha A: thêm `GET /review/queue` (A.7b, Q252, R4); lưu từ lần đầu tạo `ReviewCard` (A.5, Q251). Trước đó, 02/11/2026 (M4.3 Pha A3, trên baseline A2 `0fc94a6`): thêm `GET /exam/attempts/:attemptId/result` và `GET /exam/attempts/:attemptId/review` (Q147/Q148/Q151), mã lỗi `EXAM_ATTEMPT_NOT_TERMINAL` và `EXAM_RESULT_UNAVAILABLE` (Q156/Q157), chấm lười ở lần đọc đầu. Tài liệu chia hai phần:

- **Part A — Đã triển khai**: chỉ gồm endpoint có controller trong `backend/src/modules`,
  mô tả đúng request/response như code hiện tại (kể cả chỗ chưa đẹp).
- **Part B — Dự kiến**: endpoint chưa có code, gắn milestone theo
  [../product/roadmap.md](../product/roadmap.md) §6. Không được coi là hợp đồng.

Khi thêm hoặc đổi endpoint, sửa Part A, DTO, test và `docs/PLAN.md` trong cùng PR.

**OpenAPI (H.10c, ADR-008 §5).** [`backend/openapi.json`](../../backend/openapi.json)
(OpenAPI 3.0) sinh từ code và là contract máy đọc của Part A: path, param, header, body
DTO, envelope §1, lỗi `default`, security `JWT`. Tài liệu này giữ phần code không suy ra
được: quy tắc nghiệp vụ, mã lỗi domain, idempotency, rate limit.

- Sinh lại: `npm run openapi:generate` trong `backend/` (cần `nest build` để Swagger plugin
  suy schema DTO; không cần database), commit cùng thay đổi controller/DTO. CI backend chạy
  `npm run openapi:check` và fail khi file commit bị lệch.
- `data` có schema đầy đủ cho các endpoint có response DTO: `auth/register`, `auth/login`,
  `auth/me`, admin exercise list/detail, admin media list/detail/archive/quarantine (mọi
  call của BFF), admin users list và admin audit logs, public learning (`levels`, `lessons`,
  `topics`, `stories`) và `learning/path`, `learning/home`. Endpoint
  khác mới có envelope, `data` để trống schema (bất kỳ JSON), shape xem Part A.
- Frontend: `npm run typegen:backend` sinh `frontend/src/lib/api/backend-generated-types.ts`
  bằng `openapi-typescript`, chỉ dùng làm type. Không sinh fetch client (ADR-003): allowlist
  path trong `backend-client.ts` và Zod parse tại BFF giữ nguyên; test
  `backend-openapi-contract.spec.ts` bắt type sinh phải fresh và mọi response đã document
  của call BFF phải qua được Zod schema tương ứng.
- Swagger UI `/api/docs` (JSON `/api/docs-json`) chỉ bật khi `NODE_ENV=development`; tắt
  ở `test` và `production`.

## 1. Quy ước thực tế

- Base path: `/api/v1`; versioning theo path; JSON UTF-8.
- Auth: `Authorization: Bearer <jwt>` cho route đánh dấu `JWT`/`admin`. Public content,
  dictionary (trừ các route `…/save`), health và signed media content không cần token. JWT HS256 có header `kid`,
  claims `sub`, `email`, `role`; strategy đọc lại `status`, `deletedAt`, `role` từ DB mỗi
  request. Chưa có refresh/revocation.
- Validation: `whitelist`, `forbidNonWhitelisted`, `transform`. Field lạ → `400` với
  path `$.$unknown`. Boolean chỉ nhận JSON boolean thật. ID trên path phải là số nguyên
  dương `1..2147483647`, sai → `400`.
- Envelope (H.10a, A-03): mọi response JSON, thành công hay lỗi, đi qua
  `TransformInterceptor` và `GlobalExceptionFilter` toàn cục. Bảng "Response" bên dưới
  chỉ mô tả `data`.

  ```json
  { "success": true, "data": {},
    "meta": { "requestId": "<id>", "timestamp": "2026-09-14T05:00:00.000Z",
              "pagination": { "page": 1, "limit": 20, "total": 41, "totalPages": 3 } } }
  ```

  `meta.pagination` chỉ có ở list phân trang (bảng ghi `+ meta`). Handler trả `undefined`
  → `data: null`. Ngoại lệ duy nhất là bytes của `GET /media/:id/content` (A.11) và
  listener metrics riêng (không phải route Nest): không bọc JSON.
- Lỗi: `{ "success": false, "error": { "code", "message", "details"? }, "meta":
  { "requestId", "timestamp" } }`. `code` là mã domain khi exception có (ví dụ
  `REQUEST_VALIDATION_FAILED`, `MEDIA_STORAGE_*`, `listening_media_not_ready`,
  `UPLOAD_TOO_LARGE`), còn lại là tên HTTP status (`BAD_REQUEST`, `UNAUTHORIZED`,
  `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `TOO_MANY_REQUESTS`…). Field khác của lỗi domain
  nằm trong `details`: validation `400` → `details.errors: [{ path, codes }]`, lỗi
  authoring `422` → `details.path`, import → `details.errors`. Lỗi không phải
  `HttpException` (Prisma, driver, lỗi lập trình) → `500 INTERNAL_SERVER_ERROR`
  `"Internal server error."`; message gốc không vào response lẫn log (log chỉ tên class
  và requestId). JSON hỏng hoặc path không decode được → `400 MALFORMED_REQUEST`, không
  trích body/path; body quá lớn → `413 PAYLOAD_TOO_LARGE`; route không tồn tại → `404`
  `"Cannot <METHOD> <path>"` đã bỏ query string.
- Request id: nhận `x-request-id` nếu là UUID (8-4-4-4-12 hex) hoặc 32 hex
  (`$request_id` của nginx), ngược lại sinh UUIDv4. Luôn echo ở header `X-Request-ID`
  và `meta.requestId`, kể cả lỗi từ guard (`401`/`403`/`429`). Audit log CMS ghi đúng id
  này vào `correlationId`.
- Pagination: `page` 1..2147483647 mặc định 1, `limit` 1..100 mặc định 20; ngoài khoảng,
  không phải số nguyên hoặc query lạ → `400`. Không có `sortBy`/`sortOrder`; thứ tự cố
  định theo endpoint.
- Status code: `200` GET; **mọi `POST` trả `201` kể cả idempotent replay** (chưa dùng
  `@HttpCode`); `204` chưa dùng; `400`, `401`, `403`, `404`, `409`, `413`, `422`, `429`,
  `500`, `503`.
- Rate limit: mặc định **120 req/phút/user** khi bearer hợp lệ, **60 req/phút/IP** cho khách (Q539; trước
  18/12/2026 là 20 cho cả hai), tính cho **mỗi route**, không phải tổng chung
  mọi route (khoá throttler gồm controller, handler và tracker). Route có giới hạn riêng:
  `GET /auth/me` 120/phút/user, `POST /learning/exercises/:exerciseId/attempts`
  60/phút/user, `GET /dictionary`, `GET /dictionary/words/:id`, `GET /dictionary/words/:id/save`,
  `GET /dictionary/saved-words`, `GET /dictionary/characters/strokes` và `GET /dictionary/characters/:hanzi` 120/phút/user hoặc IP, `POST` và `DELETE /dictionary/words/:id/save` 60/phút/user (mục A.5), `GET /media/:mediaId/access` 120/phút/user,
  `GET /media/:mediaId/content` 60/phút/grant cộng trần 600/phút/IP (mục A.11),
  `POST /auth/register` 100/phút/IP, `POST /auth/login` 10/phút/IP,
  `POST /auth/refresh` 30/phút/IP, `POST /auth/email-verification/request` 3/15 phút,
  `POST /auth/email-verification/confirm` 10/phút/IP, `POST /auth/password-reset/request`
  5/15 phút/IP, `POST /auth/password-reset/confirm` 10/phút/IP,
  `POST /users/me/deletion-request` 5/15 phút, `POST /exam/tests/:testId/attempts`,
  `GET /exam/attempts`, `GET /exam/attempts/:attemptId`, `GET /exam/attempts/:attemptId/result` và
  `GET /exam/attempts/:attemptId/review` 60/phút/user, `GET /learning/mistakes` và
  `GET /learning/mistakes/summary` 60/phút/user ở mọi môi trường (mục A.7d), `PUT /exam/attempts/:attemptId/answers/:questionKey`
  240/phút/user, `PUT /exam/attempts/:attemptId/answers` 60/phút/user,
  `GET /exam/attempts/:attemptId/media-grants` 30/phút/user,
  `POST /exam/attempts/:attemptId/submit` 10/phút/user (mục A.9d). Khi `NODE_ENV=test`,
  mặc định và các route trên có giới hạn qua hàm (`authMeLimit`, `loginIpLimit`, …) nâng lên
  1.000 (trần IP của route media content nâng lên 10.000), **trừ** route exam: `POST
  /exam/tests/:testId/attempts`, `PUT /exam/attempts/:attemptId/answers/:questionKey` và `POST
  /exam/attempts/:attemptId/submit` được nâng lên 1.000; `PUT /exam/attempts/:attemptId/answers`
  (60), `GET /exam/attempts` (60), `GET /exam/attempts/:attemptId` (60), `GET /exam/attempts/:attemptId/result` (60),
  `GET /exam/attempts/:attemptId/review` (60), `GET /exam/attempts/:attemptId/media-grants` (30) và
  `GET /exam/tests` (60) giữ nguyên ở mọi môi trường. Các
  route ghi số cố định (3, 5 và `email-verification/confirm` 10) giữ nguyên. `429` với
  `error: { code: "TOO_MANY_REQUESTS", message: "ThrottlerException: Too Many Requests" }`. Khoá
  `user:<id>` khi bearer JWT hợp lệ (kid, chữ ký HS256, hạn; không tra DB), còn lại
  `ip:<req.ip>`. Các route ghi /IP luôn khoá theo IP. Route đếm theo user sẽ đếm theo IP
  khi request không có bearer hợp lệ (không gửi bearer, hoặc token sai chữ ký hay hết
  hạn; token còn hạn nhưng session đã bị thu hồi vẫn đếm theo user). `req.ip` lấy từ
  `X-Forwarded-For` qua `TRUST_PROXY_HOPS` (mặc định 1: nginx hoặc BFF). Bộ đếm là
  cửa sổ cố định lưu ở bảng PostgreSQL `RateLimitCounter`, dùng chung mọi replica;
  vượt giới hạn thì khoá hết thời gian `ttl` của route (60 giây hoặc 15 phút), hit
  trong lúc bị khoá không được đếm. Mỗi request thêm một câu upsert; lỗi database làm request thất bại
  (fail-closed), không bỏ qua giới hạn.
- Idempotency: header `Idempotency-Key`; activity 8–128 ký tự `^[A-Za-z0-9][A-Za-z0-9._:-]*$`;
  exercise import 8–128; media ingestion 32–128. Cùng key cùng body → `data` gốc (`meta`
  là của request replay); cùng key khác body → `409`.

## Part A — Đã triển khai

Cột Auth: `public` (không token), `JWT` (account `active`, chưa soft-delete), `admin`
(JWT + `role=admin`, service và DB kiểm lại role trong transaction).

### A.1 Health

| Method | Path | Auth |
| --- | --- | --- |
| `GET` | `/health` | public |

`data` `200`: `{ "database": "connected", "env": "production", "port": 3000 }`.
DB lỗi → `500 INTERNAL_SERVER_ERROR`. (Backlog B-10: chỉ trả `{ status }`, tách
liveness/readiness.)

### A.2 Auth

| Method | Path | Auth | Rate limit |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | public | 100/phút/IP |
| `POST` | `/auth/login` | public | 10/phút/IP; 5 lần sai/15 phút/email |
| `POST` | `/auth/refresh` | public | 30/phút/IP |
| `POST` | `/auth/logout` | JWT | global |
| `GET` | `/auth/me` | JWT | global |
| `POST` | `/auth/email-verification/request` | JWT | 3/15 phút/user |
| `POST` | `/auth/email-verification/confirm` | public | 10/phút/IP |
| `POST` | `/auth/password-reset/request` | public | 5/15 phút/IP; 3 lần/giờ/email |
| `POST` | `/auth/password-reset/confirm` | public | 10/phút/IP |
| `GET` | `/auth/oauth/providers` | public | 60/phút/IP |
| `POST` | `/auth/oauth/:provider/authorize` | public | 20/phút/IP |
| `POST` | `/auth/oauth/:provider/callback` | public | 20/phút/IP |
| `POST` | `/auth/oauth/mobile/exchange` | public | 10/phút/IP |

Body register: `{ "email": string(email), "password": string(≥8), "name"?: string }` (Q360; trước 20/11/2026 là ≥6).
Email canonicalize `trim().toLowerCase()`; DB unique theo `lower(email)`. Password trong
blacklist → `400 "Password is too weak."`; email đã tồn tại → `409 "Email already exists"`,
kể cả khi hai request đăng ký cùng email chạy song song (unique index `P2002` cũng map về
`409`). Thao tác tạo user (`user.create`) và enqueue job gửi mail xác thực (`mail.email-verification`)
được thực thi trong cùng một `prisma.$transaction`; nếu enqueue thất bại, transaction rollback
hoàn toàn (không tạo user mồ côi). Session chỉ được tạo sau khi transaction commit thành công.

M1.7b2 (Q188): body register nhận thêm field tuỳ chọn `acceptedDocuments?:
[{ type: "terms" | "privacy", version, sha256 }]` (1–2 phần tử, không lặp `type`, `sha256` là hex thường
64 ký tự). Mỗi phần tử phải đúng **phiên bản hiện hành** của loại đó (xem A.3b), nếu không
→ `400 LEGAL_DOCUMENT_MISMATCH` và không tạo user. Khi khớp, dòng `Consent`
(`channel = signup`) và `AuditLog` `consent.document_accepted` được ghi trong cùng
transaction tạo user. Pha B1: khi một loại có phiên bản hiện hành mà body không gửi phần
tử cho loại đó (kể cả không gửi field) → `400 LEGAL_CONSENT_REQUIRED` và không tạo user.
Khi chưa có phiên bản hiện hành nào (cả hai loại `not_required`), không gửi field vẫn
đăng ký được như cũ và không ghi consent. Field vẫn là optional trong OpenAPI; chỉ luật
phía server thay đổi.

Body login: `{ "email", "password": string(≥6) }` – giữ ngưỡng 6 cho tài khoản tạo trước Q360. Email không tồn tại, account không `active` hoặc
đã soft-delete, sai mật khẩu → cùng `401 "Invalid credentials"`. Chỉ account đang khoá
(5 lần sai → khoá 15 phút) → `403`.

Thứ tự kiểm tra login (H.5, B-01):

1. Throttle theo email đã chuẩn hoá `trim().toLowerCase()`, trước khi tra user: mỗi
   lần thử tính một điểm vào `RateLimitCounter` (key SHA-256 của
   `login:email:<email>`), quá 5 trong 15 phút → `429` như body throttle chung, kể cả
   email không tồn tại. Login thành công xoá bộ đếm này nên chỉ lần sai tích luỹ.
2. Email không tồn tại hoặc account không `active`/đã soft-delete → verify Argon2id với
   một hash mồi (cùng tham số và pepper, tạo từ secret ngẫu nhiên lúc khởi động) rồi
   `401`, không tính vào lockout. Thời gian phản hồi ngang với sai mật khẩu nên không dò
   được email đã đăng ký (H.7, B-06).
3. Lockout: một câu `UPDATE` nguyên tử giữ chỗ lượt thử (tăng `failedLoginAttempts`,
   lượt thứ 5 đặt `lockUntil` = now + 15 phút) trước khi verify Argon2; account đang
   khoá không được giữ chỗ → `403` mà không hash mật khẩu. Thành công đặt lại
   `failedLoginAttempts = 0`, `lockUntil = null`; khoá hết hạn thì đếm lại từ đầu.
4. Verify chỉ chấp nhận hash Argon2id (`$argon2id$`, có pepper). Giá trị lưu ở dạng khác
   (plaintext, Argon2i/Argon2d, bcrypt…) luôn → `401`, không so sánh chuỗi và không tự
   hash lại; account đó cần reset password (H.6, B-02).

Dưới `NODE_ENV=test` giới hạn IP của login và refresh nới thành 1.000/phút cho e2e từ loopback,
như giới hạn toàn cục.

Body refresh: `{ "refreshToken": string }` (32 byte `randomBytes` mã hoá base64url, đúng 43 ký tự).
Throttle 30/phút/IP (1.000/phút dưới test). DB chỉ lưu SHA-256 hex của token trong `UserSession`.
Access token gắn session qua payload `sid` = `UserSession.id`. `JwtStrategy` từ chối (401) nếu
session bị revoke hoặc hết hạn. Thời hạn access token mặc định là 15 phút (`15m`), được BFF proxy
âm thầm làm mới khi còn dưới 2 phút.

Cơ chế xoay vòng (rotation), khoảng ân hạn (grace period) và phát hiện dùng lại (reuse detection):
- Claim nguyên tử một session hợp lệ bằng SQL UPDATE với `CURRENT_TIMESTAMP`, đặt lý do revoke là `rotated`.
- Nếu claim thành công 1 dòng: user phải active và chưa soft-delete. Nếu không: revoke session đó với lý do
  `account_inactive` và trả 401. Nếu hợp lệ: tạo session mới (TTL `AUTH_REFRESH_TOKEN_TTL_DAYS`, mặc định 30 ngày)
  và trả cặp token mới.
- Nếu claim 0 dòng: kiểm tra trạng thái session theo đồng hồ DB:
  - Nếu session mang lý do `rotated` và `revokedAt > CURRENT_TIMESTAMP - 10s` (trong khoảng ân hạn 10 giây): coi là race
    đồng thời vô hại giữa các request (ví dụ nhiều tab refresh cùng lúc hoặc client retry do mạng). Server trả `401`,
    KHÔNG thu hồi thêm session nào của user; session kế tiếp (successor) của bên thắng cuộc vẫn giữ nguyên hiệu lực.
  - Nếu session mang lý do `rotated` và `revokedAt <= CURRENT_TIMESTAMP - 10s` (ngoài khoảng ân hạn 10 giây): coi là
    dùng lại token đã bị xoay vòng (refresh reuse). Server thu hồi TOÀN BỘ session còn lại của user với lý do
    `refresh_reuse`, rồi trả 401. Ngoại lệ (GĐ5-TAIL A3): nếu từ lúc token được xoay vòng đã có một lần thu hồi
    mọi session của user do đặt lại mật khẩu (`password_reset`) hoặc do Google chứng minh email lấy lại tài khoản
    (`oauth_takeover`), mọi session nối tiếp token đó đã bị cắt: server chỉ trả 401, không thu hồi các session mới
    của chủ tài khoản. Lần thu hồi đó không có session nào đang mở (nên không để lại dấu) thì vẫn xử lý như dùng lại;
    còn một session tạo trong khoảng từ lúc xoay vòng tới lần thu hồi mà vẫn sống (một refresh chạy đua với lần thu hồi)
    thì cũng xử lý như dùng lại. Hai mốc đều lấy theo đồng hồ DB.
  - Đánh đổi an toàn: khoảng ân hạn 10 giây giúp loại bỏ race condition làm huỷ nhầm session hợp lệ của người dùng khi
    nhiều tab hoặc luồng cùng refresh một lúc; đổi lại, nếu token bị kẻ tấn công đánh cắp và dùng lại đúng trong 10 giây
    đầu sau khi xoay vòng thì các session còn lại của nạn nhân chưa bị revoke ngay lập tức (request của kẻ tấn công vẫn
    bị 401 từ chối, và chỉ kích hoạt revoke toàn bộ khi token được thử lại sau mốc 10 giây).
  - Nếu token không tồn tại, hết hạn hoặc mang lý do khác: trả 401.
- Mọi nhánh 401 của refresh trả chung thông điệp `Invalid refresh token` để không lộ trạng thái nội bộ.

`POST /auth/logout` (JWT, rate limit toàn cục):
- Yêu cầu access token hợp lệ (`JwtAuthGuard`). Thu hồi đúng session `sid` gắn với access token:
  `revokedAt = CURRENT_TIMESTAMP`, `revocationReason = 'logout'`, với điều kiện `"revokedAt" IS NULL`.
- Phản hồi `204 No Content` không kèm body.
- Gọi lại logout bằng chính token đó (hoặc dùng token đó gọi `/auth/me`) → `401` do session đã bị thu hồi.
- Các session khác của cùng user không bị ảnh hưởng.

`POST /auth/email-verification/request` (JWT, rate limit 3 lần / 15 phút / user):
- Yêu cầu access token hợp lệ (`JwtAuthGuard`). Rate limit áp dụng theo `user:<id>` (3 lần trong 15 phút).
- Nếu email đã xác thực (`emailVerifiedAt` khác null), tài khoản không active hoặc đã soft-delete: phản hồi ngay `204 No Content` mà không đẩy job mới vào hàng đợi.
- Nếu email chưa xác thực: đẩy job `mail.email-verification` với payload `{ userId }` và `singletonKey: 'email-verification:' + userId`.
- Phản hồi `204 No Content` không kèm body. Vượt quá giới hạn rate limit → `429 TOO_MANY_REQUESTS`.

`POST /auth/email-verification/confirm` (public, rate limit 10 lần / phút / IP):
- Body: `{ "token": string }` (43 ký tự base64url unpadded, kiểm tra bằng regex `/^[A-Za-z0-9_-]{43}$/`).
- Thực thi trong một database transaction:
  1. Claim token: `UPDATE "EmailVerificationToken" SET "usedAt" = CURRENT_TIMESTAMP WHERE "tokenHash" = $1 AND "usedAt" IS NULL AND "expiresAt" > CURRENT_TIMESTAMP RETURNING "userId"`.
  2. Cập nhật user: `UPDATE "User" SET "emailVerifiedAt" = COALESCE("emailVerifiedAt", CURRENT_TIMESTAMP) WHERE id = $2 AND "deletedAt" IS NULL AND status = 'active' RETURNING id`.
- Thành công: phản hồi `204 No Content`.
- Thất bại: nếu có 0 dòng cập nhật ở bất kỳ bước nào (token không khớp, token hết hạn, token đã dùng trước đó, hoặc tài khoản đã bị khoá / soft-delete), transaction rollback hoàn toàn và trả về lỗi `400 BAD_REQUEST` với mã lỗi chung duy nhất:
  `{ "success": false, "error": { "code": "INVALID_VERIFICATION_TOKEN", "message": "Verification token is invalid or expired." } }`.
  Phản hồi không phân biệt nguyên nhân nhằm ngăn chặn tấn công user enumeration hoặc dò tìm trạng thái token.
- Cơ chế khoá dòng của PostgreSQL đảm bảo an toàn tuyệt đối khi có nhiều request đồng thời gửi cùng một token: chỉ duy nhất một request thành công (204), các request còn lại nhận 400.

`POST /auth/password-reset/request` (public, 5 lần / 15 phút / IP, 3 lần / giờ / SHA-256 email):
- Body: `{ "email": string(email) }`.
- Email được chuẩn hoá bằng `trim().toLowerCase()`.
- Luôn trả về `204 No Content` không kèm body (kể cả khi email không tồn tại hoặc tài khoản không active/đã soft-delete).
- Rate limit hai lớp:
  - 5 lần / 15 phút theo IP client (vượt quá → `429 TOO_MANY_REQUESTS`).
  - 3 lần / giờ theo SHA-256 của email đã chuẩn hoá (`PostgresThrottlerStorage`). Khi vượt quá giới hạn theo email, endpoint vẫn trả về `204 No Content` và âm thầm không enqueue job để chống dò email mục tiêu (anti-enumeration).
- Response của endpoint hoàn toàn giống hệt nhau (status, body, header) giữa trường hợp email có tồn tại và không tồn tại.
- Khi user tồn tại, `deletedAt IS NULL`, `status = 'active'`, enqueue job `mail.password-reset` với payload `{ userId }` và `singletonKey: 'password-reset:' + userId`.

`POST /auth/password-reset/confirm` (public, rate limit 10 lần / phút / IP):
- Body: `{ "token": string, "newPassword": string(≥8) }` (Q360).
- `newPassword` kiểm tra blacklist mật khẩu yếu (`assertPasswordNotBlacklisted`); mật khẩu mới được băm bằng Argon2id TRƯỚC khi mở database transaction.
- Thực thi trong một database transaction:
  1. Claim token: `UPDATE "PasswordResetToken" SET "usedAt" = CURRENT_TIMESTAMP WHERE "tokenHash" = $1 AND "usedAt" IS NULL AND "expiresAt" > CURRENT_TIMESTAMP RETURNING "userId"`.
  2. Đổi mật khẩu: `UPDATE "User" SET password = $hash WHERE id = $userId AND "deletedAt" IS NULL AND status = 'active' RETURNING id`.
  3. Thu hồi toàn bộ session còn hiệu lực của user: `UPDATE "UserSession" SET "revokedAt" = CURRENT_TIMESTAMP WHERE "userId" = $userId AND "revokedAt" IS NULL`. Vì `JwtStrategy` kiểm tra `sid` ở mỗi request nên mọi access token cũ bị vô hiệu hoá ngay lập tức.
  4. Xoá mọi reset token chưa sử dụng khác của user: `DELETE FROM "PasswordResetToken" WHERE "userId" = $userId AND "usedAt" IS NULL`.
- Thành công: phản hồi `204 No Content`. Không tự động đăng nhập sau khi đặt lại mật khẩu.
- Thất bại: nếu có 0 dòng ở bước 1 hoặc bước 2 (token sai, hết hạn, đã dùng, hoặc user suspended/soft-deleted), transaction rollback hoàn toàn và trả về `400 BAD_REQUEST` với mã lỗi chung duy nhất:
  `{ "success": false, "error": { "code": "INVALID_RESET_TOKEN", "message": "Password reset token is invalid or expired." } }`.
  Rollback đảm bảo nếu user bị suspended thì token chưa bị đánh dấu đã dùng (`usedAt` vẫn là null).
- Không can thiệp vào các trường lockout (`failedLoginAttempts`, `lockUntil`).

`data` của register/login (`201`) và refresh (`200`):

```json
{
  "user": { "id": 1, "email": "user@example.com", "role": "user", "name": null },
  "accessToken": "<jwt>",
  "refreshToken": "<base64url-43-chars>",
  "refreshTokenExpiresAt": "2026-10-29T12:00:00.000Z"
}
```

`data` của `GET /auth/me` (`200`): `{ "user": { "id": 1, "email": "user@example.com", "role": "user" } }`.

#### A.2b Đăng nhập Google và Facebook (M2.1e, Q448–Q452)

Thiết kế và luật chọn tài khoản: `docs/auth/social-sign-in.md`. `:provider` là `google` hoặc
`facebook`; nhà cung cấp chưa cấu hình (thiếu id/secret) hay tên lạ → `404 OAUTH_PROVIDER_DISABLED`.

- `GET /auth/oauth/providers` → `{ google: boolean, facebook: boolean }`.
- `POST /auth/oauth/:provider/authorize` (`200`), body `{ intent: "signin"|"signup", client:
  "web"|"mobile", acceptedDocuments?: AcceptedDocument[], returnUrl?: string }` →
  `{ authorizationUrl, binding }`. `signup` bắt buộc `acceptedDocuments` (`400
  OAUTH_CONSENT_REQUIRED`; cùng luật văn bản hiện hành như `/auth/register`, `400
  LEGAL_DOCUMENT_MISMATCH`/`LEGAL_CONSENT_REQUIRED`); chưa có văn bản hiện hành nào thì gửi `[]`
  (GĐ5-CLOSE R3). `returnUrl` của `mobile`: đúng `hanlo://auth/oauth` hoặc một URL trong
  `OAUTH_MOBILE_DEV_RETURN_URLS` (không có ở production). `returnUrl` của `web` (tuỳ chọn, R7): khớp
  tuyệt đối `/verify-email`, `/learn/profile` hoặc `/learn/profile#nhac-hoc`, nơi trình duyệt tới sau
  khi đăng nhập. Khác đi → `400 OAUTH_RETURN_URL_INVALID`. `binding` (43 ký tự base64url) không bao
  giờ đặt vào URL: web giữ trong cookie httpOnly, app giữ trong bộ nhớ.
- `POST /auth/oauth/:provider/callback` (`200`), body `{ code, state, binding? }` (`binding` bắt buộc
  với state `web`, phải vắng với state `mobile`) → web: `{ kind: "web", session: <như /auth/login>, returnUrl? }` (`returnUrl` đã gửi lúc authorize, R7);
  mobile: `{ kind: "mobile", returnUrl, handoffCode }` (mã dùng một lần, sống 60 giây). State sai, hết
  hạn (10 phút), đã dùng, sai nhà cung cấp hoặc binding sai → `400 OAUTH_STATE_INVALID` (state bị tiêu
  thụ dù binding sai; khi state đọc được, `error.details.client` cho biết `web`/`mobile`, F10, R11).
  Nhà cung cấp không xác nhận được (đổi code lỗi, `id_token` sai chữ ký/`iss`/
  `aud`/`exp`/`nonce`) → `502 OAUTH_PROVIDER_ERROR`. Chọn tài khoản (Q449–Q451): `404
  OAUTH_ACCOUNT_NOT_FOUND` (đăng nhập, chưa có tài khoản), `409 OAUTH_EMAIL_IN_USE` (email đã có tài
  khoản mà không được tự gắn), `422 OAUTH_EMAIL_REQUIRED` (Facebook không trả email), `403
  OAUTH_ACCOUNT_NOT_ALLOWED` (admin), `403 ACCOUNT_INACTIVE`, `403 ACCOUNT_LOCKED`.
- `POST /auth/oauth/mobile/exchange` (`201`), body `{ handoffCode, binding }` → như `/auth/login`.
  Mã sai, hết hạn, đã dùng hoặc binding sai → `400 OAUTH_HANDOFF_INVALID` (mã bị tiêu thụ dù binding
  sai). Mỗi lần authorize hoặc exchange xoá mọi mã trao tay đã quá 60 giây cùng danh tính nhà cung cấp
  giữ trên hàng đó (R4).
- Google tin cậy gắn vào tài khoản có email trùng và xoá danh tính chưa chứng minh email: mọi phiên
  của tài khoản bị thu hồi trong cùng transaction (R1), như khi đặt lại mật khẩu.
- Đặt lại mật khẩu (`/auth/password-reset/confirm`) từ M2.1e còn xoá các danh tính Google/Facebook
  gắn khi nhà cung cấp chưa xác minh email (`AuthIdentity.providerVerifiedEmail = false`).

### A.3 Users

| Method | Path | Auth | Query | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/users/me` | JWT | — | `{ id, email, name, role, createdAt }` |
| `GET` | `/users/me/profile` | JWT | — | `{ displayName, locale, timezone }` |
| `PATCH` | `/users/me/profile` | JWT | — | `{ displayName, locale, timezone }` |
| `PUT` | `/users/me/reminder-device` | JWT | — | `{ active }` |
| `POST` | `/users/me/deletion-request` | JWT | — | `{ requestId, scheduledAt }` (HTTP 202) |
| `POST` | `/users/me/data-exports` | JWT | — | `{ exportId, status }` (HTTP 202) |
| `GET` | `/users/me/data-exports` | JWT | — | `[{ id, status, createdAt, completedAt, outputExpiresAt, downloadable }]` |
| `GET` | `/users/me/data-exports/:id/download` | JWT | — | file JSON nhị phân (`application/json; charset=utf-8`) |
| `GET` | `/users` | admin | `page`, `limit` | `[{ id, email, name, role, createdAt }]` + `meta` |

- `GET /users` (H.8, B-05): sort `id ASC`, `skip = (page - 1) * limit`. Bỏ mọi user có
  `deletedAt` khỏi cả `data` và `meta.pagination.total`; user
  `suspended`/`deletion_pending` chưa có `deletedAt` vẫn hiện. `totalPages =
  ceil(total / limit)` (`0` khi rỗng); `page` vượt `totalPages` → `200` với `data: []`.
  Non-admin → `403`. H.10a chuyển phân trang từ object trần `{ items, total, … }` sang
  `meta.pagination`.
- `GET /users/me` chỉ đọc account `status = active` và `deletedAt IS NULL`. Account đã
  soft-delete hoặc không active bị JWT strategy chặn `401` trước; nếu account đổi trạng
  thái giữa strategy và service thì service trả `404 "User not found."`.
- Không trả `password`, `failedLoginAttempts`, `lockUntil` hay trạng thái credential khác.
- `GET /users/me/profile` (`JwtAuthGuard`): đọc hồ sơ người dùng `{ displayName: string | null, locale: string, timezone: string }`.
  - Chưa có dòng `UserProfile` trong database → trả giá trị mặc định `{ displayName: null, locale: "vi-VN", timezone: "Asia/Ho_Chi_Minh" }`, tuyệt đối không tạo dòng mới khi đọc.
  - User bị xoá (soft-delete) hoặc inactive → `404 "User not found."` (nếu không bị JWT guard chặn `401` trước). Không có token → `401`.
- `PUT /users/me/reminder-device` (`JwtAuthGuard`, M7.3, Q485): app mobile báo nó đang (hay thôi) đặt lịch nhắc học trên một máy. Body `{ active: boolean }` (boolean thật; thiếu, chuỗi `"true"` hay field lạ → `400 REQUEST_VALIDATION_FAILED`). `true` ghi `UserProfile.reminderDeviceSeenAt = now()` theo giờ server, `false` ghi `NULL`; tạo dòng `UserProfile` nếu chưa có; idempotent (gọi lại cùng giá trị vẫn `200`, một dòng). Trả `{ active }`. Không nhận và không lưu mã thiết bị. Job email nhắc học bỏ qua người có mốc trong 8 ngày gần nhất (`APP_REMINDER_DAYS`, runbook §48). Khi người học `blocked`, chỉ `false` được nhận (A.3b). Rate limit: throttle mặc định như các route `/users/me`. Không có token → `401`; tài khoản không active → `404`.
- `PATCH /users/me/profile` (`JwtAuthGuard`): cập nhật hồ sơ cá nhân với các trường tuỳ chọn `displayName`, `locale`, `timezone`. Trả về hồ sơ sau khi cập nhật.
  - Body rỗng `{}` → `400 "Request body must not be empty."`.
  - Field lạ (ví dụ `avatarUrl`, `userId`) → `400` với mã lỗi `REQUEST_VALIDATION_FAILED` (xử lý bởi `ValidationPipe` với `forbidNonWhitelisted`). Không có trường `avatarUrl` ở cả GET lẫn PATCH API.
  - `displayName`: kiểu `string | null`. Chuỗi được `trim()`, độ dài sau trim từ 1–50 ký tự Unicode code points (đếm theo code point thay vì UTF-16 code units); gửi `null` để xoá tên hiển thị; chuỗi rỗng sau trim → `400`; chặn ký tự điều khiển `\p{Cc}` và ký tự bidi override (U+202A–U+202E, U+2066–U+2069) → `400`; hỗ trợ tiếng Việt có dấu và chữ Hán.
  - `locale`: chỉ chấp nhận hằng số `SUPPORTED_LOCALES = ['vi-VN'] as const`. Giá trị khác (như `en-US`) → `400`.
  - `timezone`: tên IANA hợp lệ (1–64 ký tự). Phải khớp định dạng chuẩn IANA (ví dụ `Asia/Ho_Chi_Minh`, `UTC`, `Etc/GMT+7`, `America/Argentina/Buenos_Aires`), xác thực qua `new Intl.DateTimeFormat('en-US', { timeZone })` và lưu nguyên bản giá trị gửi lên (không tự ý chuẩn hoá hay đổi tên vùng). Định dạng không khớp (như `asia/ho_chi_minh`, `+07:00`, `EST5EDT`), tên không hợp lệ hoặc chuỗi > 64 ký tự → `400`.
  - Xử lý race an toàn: nhiều request PATCH đồng thời cho user chưa có profile sử dụng parameterized atomic upsert (`INSERT ... ON CONFLICT ("userId") DO UPDATE`), tự động gán `"updatedAt" = CURRENT_TIMESTAMP`, đảm bảo không bao giờ ném lỗi `500` hay tạo dòng trùng lặp.
  - Cách ly tuyệt đối giữa các user: người dùng chỉ đọc và sửa được hồ sơ của chính mình thông qua JWT token. Không có route nhận user id tuỳ ý.
- `POST /users/me/deletion-request` (`JwtAuthGuard`, rate limit `@Throttle(5/15m)` theo user id): Yêu cầu xoá tài khoản với thời gian chờ 7 ngày (Product Owner chốt 30/09/2026).
  - Body: `{ password: string, reason?: string }` (`reason` tuỳ chọn, tối đa 500 ký tự).
  - Xác thực mật khẩu: Sai mật khẩu hiện tại → trả về HTTP `400` với mã lỗi `INVALID_PASSWORD` và message `'Invalid password'`. Không trả `401` để tránh BFF xoá session của người dùng.
  - User không `active` hoặc đã soft-delete (`deletedAt IS NOT NULL`) → trả về `404 "User not found."`.
  - Admin active cuối cùng (M1.7c-H1, bất biến M5.3): trong transaction lấy advisory lock `5_300_201` (cùng lock của các mutation admin) rồi khoá dòng `User` (`FOR UPDATE`); nếu user là `admin` và số admin `active`, chưa soft-delete chỉ còn 1 → HTTP `409` với mã lỗi `LAST_ADMIN_REQUIRED` và message `'The last active admin cannot delete their own account.'`. Không tạo yêu cầu xoá, không đổi trạng thái, không thu hồi session. Khi có từ 2 admin cùng gửi yêu cầu, lock bảo đảm đúng một yêu cầu thành công.
  - Job `privacy.anonymize-account` cũng lấy lock `5_300_201` trước khi khoá dòng `User`; nếu user đang chờ xoá là admin và không còn admin `active` nào (ví dụ admin khác bị hạ quyền trong thời gian chờ), job không ẩn danh, giữ yêu cầu ở `requested`, ghi log lỗi và audit `account.anonymize_blocked_last_admin`; đăng nhập trong thời gian chờ vẫn huỷ yêu cầu như thường.
  - Thành công: trả về HTTP `202 Accepted` với `{ requestId: number, scheduledAt: string }` (thời điểm lên lịch xoá sau 7 ngày).
  - Trạng thái hệ thống:
    - User chuyển sang `status = 'deletion_pending'` và gán `deletedAt = CURRENT_TIMESTAMP`.
    - Toàn bộ `UserSession` hiện tại bị thu hồi (`revokedAt = CURRENT_TIMESTAMP`), các token reset mật khẩu hoặc xác minh email chưa dùng bị xoá. Access token cũ bị từ chối với `401 Unauthorized` ngay lập tức.
    - Hai job nền được enqueue trong transaction: `privacy.anonymize-account` (`startAfter` = `scheduledAt`, `singletonKey = 'anonymize:' + requestId`) và `mail.account-deletion-scheduled` (`singletonKey = 'deletion-mail:' + requestId`).
    - Idempotent: gọi trùng khi đã có request ở trạng thái `requested` sẽ trả lại request hiện có mà không tạo dòng mới.
- Huỷ yêu cầu xoá bằng đăng nhập (`POST /auth/login`, chỉ áp dụng cho request do user khởi
  tạo — `initiatedBy = 'user'`):
  - Trong thời gian chờ 7 ngày (`scheduledAt > CURRENT_TIMESTAMP`), người dùng đăng nhập lại đúng mật khẩu sẽ tự động huỷ yêu cầu xoá:
    - Yêu cầu cập nhật `status = 'cancelled'`, `cancelledAt = CURRENT_TIMESTAMP`.
    - User được kích hoạt lại: `status = 'active'`, `deletedAt = NULL`, các bộ đếm khoá đăng nhập được xoá.
    - Đăng nhập thành công trả về HTTP 200/201 cùng token phiên mới bình thường.
  - Sai mật khẩu trong thời gian chờ → trả về HTTP `401 Unauthorized`, yêu cầu xoá vẫn giữ nguyên trạng thái `requested`.
  - Đã quá hạn 7 ngày (`scheduledAt <= CURRENT_TIMESTAMP`), đăng nhập bị chặn (trả về HTTP `401` qua decoy hash) và worker sẽ thực hiện ẩn danh tài khoản theo ADR-001.
  - Request do admin khởi tạo (M1.7d, `initiatedBy = 'admin'`, lý do `under_age`) **không**
    bị huỷ bởi đăng nhập. Trong thời gian chờ, đăng nhập đúng mật khẩu rơi vào nhánh decoy
    H.7 và trả `401` (verify dummy hash, không reserve login attempt, không ghi audit);
    request giữ `status = 'requested'` và account giữ `deletion_pending` tới khi worker ẩn
    danh. Hai câu truy vấn của luồng huỷ (đọc trước và `UPDATE` trong transaction) đều lọc
    `initiatedBy = 'user'`, và transaction khoá `User` trước khi khoá request.
  - Audit `account.anonymized` do worker ghi có `actorId` là user sở hữu tài khoản (không
    phải admin đã lên lịch) và `targetType = 'User'`.
- `POST /users/me/data-exports` (`JwtAuthGuard`): Yêu cầu xuất dữ liệu cá nhân của người dùng thành một file JSON lưu trữ trong bucket private.
  - User phải ở trạng thái `active`, `deletedAt IS NULL`, nếu không trả về HTTP `404 "User not found."`.
  - Rate limit: Tối đa 1 export / 24 giờ / user. Nếu đã có export job trong vòng 24 giờ (`createdAt > CURRENT_TIMESTAMP - INTERVAL '24 hours'`) có trạng thái `requested`, `processing`, hoặc `completed` → trả về HTTP `429 Too Many Requests` với mã lỗi `EXPORT_RATE_LIMITED`. Export ở trạng thái `failed` không tính vào giới hạn này.
  - Thành công: trả về HTTP `202 Accepted` với `{ exportId: number, status: 'requested' }`, đồng thời transactional enqueue job `privacy.data-export` với `singletonKey: 'export:' + exportId`.
- `GET /users/me/data-exports` (`JwtAuthGuard`): Lấy danh sách tối đa 10 lượt xuất dữ liệu gần nhất của chính người dùng, sắp xếp mới nhất trước (`createdAt DESC`).
  - Trả về danh sách gồm các trường: `{ id, status, createdAt, completedAt, outputExpiresAt, downloadable }`.
  - `downloadable` là cờ boolean (`status = 'completed'` và `outputExpiresAt > CURRENT_TIMESTAMP` và còn file lưu trữ).
  - Không bao giờ trả về `outputStorageKey` hay `errorMessage`.
- `GET /users/me/data-exports/:id/download` (`JwtAuthGuard`): Tải file dữ liệu JSON đã xuất.
  - Chỉ cho phép tải khi file xuất thuộc sở hữu của chính người dùng, `status = 'completed'`, chưa quá hạn 24 giờ (`outputExpiresAt > CURRENT_TIMESTAMP`) và còn `outputStorageKey`.
  - Mọi trường hợp khác (export không tồn tại, của người dùng khác, chưa xong, hoặc đã hết hạn) đều trả về HTTP `404` đồng nhất.
  - Xác thực tính toàn vẹn: kiểm tra checksum SHA-256 từ storage khớp với nội dung thực tế; nếu lệch trả về HTTP `500` và không trả nội dung.
  - Header bảo mật bắt buộc:
    - `Content-Type: application/json; charset=utf-8`
    - `Content-Disposition: attachment; filename="hsk-data-export-<id>.json"`
    - `Cache-Control: no-store`
    - `X-Content-Type-Options: nosniff`

```json
{
  "items": [{ "id": 1, "email": "user@example.com", "name": null, "role": "user", "createdAt": "2026-09-14T03:00:00.000Z" }],
  "total": 41,
  "page": 1,
  "limit": 20,
  "totalPages": 3
}
```

### A.3b Consent và văn bản pháp lý (M1.7b2)

| Method | Path | Auth | Rate limit | Response |
| --- | --- | --- | --- | --- |
| `GET` | `/legal/documents/current` | public | 60/phút | `[{ type, version, sha256, effectiveAt }]` |
| `GET` | `/users/me/consents` | JWT | global | `{ documents: [...], optional: [...] }` |
| `POST` | `/users/me/consents/accept` | JWT | 20/phút | như `GET /users/me/consents` (HTTP 200) |
| `PUT` | `/users/me/consents/optional/:type` | JWT | 20/phút | `{ type, granted }` |

- Mọi route trả `Cache-Control: no-store`. Route `me` chỉ đọc và ghi consent của chính
  user trong JWT; không có route nhận user id.
- **Phiên bản hiện hành** của một loại (`terms`, `privacy`) là dòng `LegalDocumentVersion`
  có `effectiveAt` lớn nhất mà `effectiveAt ≤ now + 14 ngày` (Q189). Bản còn hơn 14 ngày
  mới hiệu lực chưa được tính. Bảng chỉ thêm dòng qua `npm run legal:register-version`
  (Q197), không có route sửa hay xoá.
- `GET /legal/documents/current`: mỗi loại có phiên bản hiện hành trả một phần tử; chưa có
  phiên bản nào → `[]`.
- `GET /users/me/consents`: `documents` luôn có đúng 2 phần tử theo thứ tự `terms`,
  `privacy`, mỗi phần tử `{ type, status, version, sha256, effectiveAt, deadline }`.
  `status`:
  - `accepted`: user đã đồng ý đúng version và hash hiện hành;
  - `pending`: chưa đồng ý, phiên bản chưa có hiệu lực; `deadline = effectiveAt` là hạn cuối
    được "Để sau";
  - `blocked`: đã tới `effectiveAt` mà chưa đồng ý (pha B dùng để chặn route); cũng là
    `blocked` khi phiên bản hiện hành chưa có hiệu lực nhưng user chưa đồng ý cả bản
    **đang có hiệu lực** ("Để sau" chỉ hoãn bản mới). Đồng ý thẳng phiên bản hiện hành
    là gỡ được;
  - `not_required`: chưa có phiên bản nào; `version`, `sha256`, `effectiveAt` là `null`.
  Đồng ý bản cũ không tính là đồng ý bản mới. `deadline` chỉ khác `null` khi `pending`.
  `optional` là `[{ type, granted }]` theo thứ tự `analytics`, `marketing`, `pronunciation` (M7.2), mặc
  định `false` khi chưa có dòng (Q190). Client phải bỏ qua `type` lạ thay vì báo lỗi.
- `POST /users/me/consents/accept`: body `{ documents: [{ type, version, sha256 }] }`
  (1–2 phần tử, không lặp `type`). Mỗi phần tử phải khớp một dòng `LegalDocumentVersion` đã đăng ký (cả
  version lẫn hash); sai một phần tử → `400 LEGAL_DOCUMENT_MISMATCH` và không ghi gì.
  Ghi `Consent` với `channel = reconsent`; gọi lặp lại không tạo dòng mới và không ghi
  thêm audit (unique `(userId, type, consentVersion)`).
- `PUT /users/me/consents/optional/:type`: `type` ∈ `analytics|marketing|pronunciation` (khác → `400`),
  body `{ granted: boolean }` (boolean JSON thật). Bật: tạo dòng hoặc gỡ `revokedAt` của
  dòng đang có (đặt lại `grantedAt`); tắt: đặt `revokedAt`. Không bao giờ xoá dòng; mỗi
  user một dòng cho mỗi loại. `channel = settings`. Gửi trạng thái đang có là no-op.
- Không có API rút `terms`/`privacy`: muốn rút thì xoá tài khoản (Q193, M1.7c).
- Mỗi dòng consent ghi mới (hoặc đổi trạng thái tuỳ chọn) có một `AuditLog`
  `consent.document_accepted`, `consent.optional_granted` hoặc `consent.optional_revoked`;
  `afterSummary` chỉ gồm `type`, `version` (với văn bản) và `channel`. Không lưu IP hay
  user-agent (Q192).
- Data export (`consents`) có thêm `documentSha256` và `channel`.

#### Chặn route khi `blocked` (M1.7b2 pha B1, Q189)

> **Cảnh báo:** không đăng ký phiên bản pháp lý thật (`legal:register-version`, M2.1f)
> trước khi pha B2b merge. Pha B2a (frontend) đã xử lý `CONSENT_REQUIRED` (xem
> "Frontend khi `blocked`/`pending`" bên dưới), nhưng màn chặn chưa có xuất dữ liệu và
> xoá tài khoản mà Q189 yêu cầu (nút hiện "Sắp có").

- `ConsentEnforcementInterceptor` (global, trong `LegalModule`) chạy sau guard của route.
  Khi route đã xác thực JWT (`req.user` có), user không phải `admin`, route không có
  `@AllowWithoutConsent()` và có ít nhất một loại `blocked` theo đúng luật ở trên →
  `403 CONSENT_REQUIRED`. Lỗi được ném trước khi handler chạy, nên request bị chặn không
  ghi gì (ví dụ không tạo `Progress`). `pending` không bị chặn.
- Admin (`role = admin`) không bị chặn, kể cả khi gọi route learner. Route public (không
  JWT) không bị ảnh hưởng.
- **Route JWT mới mặc định bị chặn khi user `blocked`.** Muốn miễn phải gắn
  `@AllowWithoutConsent()` và qua TL review; test
  `backend/src/modules/legal/allow-without-consent.inventory.spec.ts` liệt kê cố định
  danh sách dưới đây nên sẽ đỏ khi danh sách đổi.
- Allowlist (17 route): `GET /legal/documents/current`; `GET /users/me/consents`,
  `POST /users/me/consents/accept`, `PUT /users/me/consents/optional/:type`;
  `POST /auth/logout`, `GET /auth/me`, `POST /auth/email-verification/request`;
  `GET /users/me`, `GET /users/me/profile`, `POST /users/me/deletion-request`,
  `POST /users/me/data-exports`, `GET /users/me/data-exports`,
  `GET /users/me/data-exports/:id/download`; `DELETE /ai/conversations/:id`,
  `DELETE /ai/conversations` (M7.4c4: người học luôn xoá được lịch sử chat AI của mình);
  `PUT /onboarding/goals/current/reminder` và `PUT /users/me/reminder-device`, chỉ khi body là **tắt**
  (`reminderEnabled: false`, `active: false`); bật, đổi giờ hay body khác vẫn `403` (Điều khoản mục 9).
  `POST /auth/refresh`, `login`, `register` không có JWT nên không bị chặn.
- Chi phí: thêm 1 query mỗi request learner khi chưa có phiên bản nào, 2 query khi đã có;
  không cache giữa các request.
- Đổi hành vi endpoint cũ (200 → 403) chỉ xảy ra khi đã có phiên bản pháp lý và user
  quá hạn. Hiện bảng `LegalDocumentVersion` rỗng nên chưa ai bị ảnh hưởng.

#### Frontend khi `blocked`/`pending` (M1.7b2 pha B2a)

- **Trang:** `proxy.ts` gọi `GET /users/me/consents` một lần cho mỗi lần tải trang
  `/learn*` và `/onboarding*` khi cookie learner còn hạn quá 120 giây (token sắp được
  refresh thì bỏ qua lượt đó, lượt sau mới kiểm). Có loại `blocked` → `307`
  `/consent?returnTo=<đường dẫn + query>`. Có `pending` → header request
  `x-hsk-consent-deadline` (hạn sớm nhất, ISO) cho banner của layout `/learn`; header do
  client gửi luôn bị xoá. Lỗi đọc → cho qua (fail-open) và log server
  `[consent-check]` chỉ kèm path và status. Không kiểm `/api/learner/*`.
- **BFF giữa phiên:** 6 handler learner (lesson, dictionary, exam, exam-attempt, review,
  onboarding) dùng `shouldClearLearnerSession` (`frontend/src/lib/api/learner-session-failure.ts`):
  xoá cookie khi `401` hoặc `403` khác `CONSENT_REQUIRED`. `403 CONSENT_REQUIRED` giữ
  cookie và trả `403` `{ success: false, error: { kind: 'consent_required', code: 'CONSENT_REQUIRED' } }`
  kèm header `x-hsk-consent: required`. Lesson player, kết quả bài và Ôn tập chuyển sang
  `/consent?returnTo=<trang hiện tại>`; màn thi chưa xử lý riêng (về `/sign-in` rồi
  `/learn`, proxy đưa sang `/consent?returnTo=/learn`).
- **`returnTo`:** chỉ nhận đường dẫn tương đối bắt đầu bằng một `/`, không `//`, `\`,
  ký tự điều khiển, tối đa 512 ký tự và không trỏ lại `/consent`; sai thì `/learn`.
- **`/consent`:** chưa đăng nhập → `/sign-in`; không còn loại `blocked`/`pending` →
  về `returnTo`. Hiện loại văn bản, phiên bản, ngày hiệu lực, hạn (nếu `pending`) và link
  `/terms`, `/privacy`. "Để sau" (chỉ `pending`) nhớ hạn trong `sessionStorage` của tab.
- **BFF `POST /api/learner/consents/accept`:** kiểm `Origin` → 403, cookie → 401, JSON
  hỏng hoặc sai shape `{ documents: [{ type, version, sha256 }] }` (1–2 phần tử) → 400, rồi
  `POST /users/me/consents/accept`. Thành công `{ success: true }` + `no-store`; backend
  `LEGAL_DOCUMENT_MISMATCH`/`LEGAL_CONSENT_REQUIRED` → 400 `legal_documents_outdated`;
  401/403 thường xoá cookie; 400/429 khác giữ status; còn lại 503.
- **BFF `PUT /api/learner/consents/optional/:type` (M1.7b2 B3, Q190):** kiểm `Origin` → 403;
  `type` ngoài `analytics|marketing` → 404; cookie → 401; JSON hỏng hoặc khác đúng
  `{ granted: boolean }` → 400; rồi `PUT /users/me/consents/optional/:type`. Thành công
  `{ success: true, data: { type, granted } }` + `no-store`; phản hồi backend sai shape → 503;
  lỗi map như BFF accept. Trang Hồ sơ đọc trạng thái từ `GET /users/me/consents` (`optional`)
  và chỉ ghi nhận lựa chọn, chưa có event tracking (Q200).

| Mã lỗi | HTTP | Khi nào |
| --- | --- | --- |
| `LEGAL_DOCUMENT_MISMATCH` | 400 | Sai type, version hoặc hash; lặp `type` |
| `LEGAL_CONSENT_REQUIRED` | 400 | Register thiếu loại đang có phiên bản hiện hành |
| `CONSENT_REQUIRED` | 403 | Route JWT ngoài allowlist khi user có loại `blocked` |

### A.4 Public learning content

Tất cả `public`, envelope `{ success: true, data, meta? }`. Chỉ trả content `published`
và `deletedAt IS NULL`. Lesson phải đạt readiness: Lesson và Level published, có ít nhất
một Topic hoặc Story published. Topic `key_text` của bài thuộc khoá có `keyTextVisible = false` coi như không public (Q363, ADR-009 Q-C2): không trả, không tính vào readiness
(`PUBLIC_TOPIC_WHERE`); bài không có unit khoá không bị ảnh hưởng.

| Method | Path | Query | `data` |
| --- | --- | --- | --- |
| `GET` | `/levels`, `/learning/levels` | — | `[{ id, name, orderIndex, code, minBand, maxBand }]` |
| `GET` | `/lessons`, `/learning/lessons` | `levelId` **bắt buộc**, `page`, `limit` | `[{ id, title, description, orderIndex, slug }]` + `meta` |
| `GET` | `/lessons/:id`, `/learning/lessons/:id` | — | Lesson detail; `404` nếu không ready (kể cả bài chỉ còn topic `key_text` bị ẩn, Q363). `topics` và `exercises` bỏ topic `key_text` bị ẩn và bài tập gắn với nó. Có `coverImage` và `words[].image`: `{ id, altText }` hoặc `null` (chỉ ảnh `ready`, chưa lưu trữ; Q350); URL lấy qua `GET /media/:id/access`. `words[].audio` (M2.13c2): `{ mediaId, mimeType, duration }` hoặc `null`, cùng luật với `audio` của A.5. `words[].topicId`: id topic (đơn vị) chứa từ, `null` khi chưa gán hoặc topic không public (draft/đã xoá) |
| `GET` | `/topics`, `/learning/topics` | `lessonId` **bắt buộc**, `page`, `limit` | `[{ id, lessonId, title, content, orderIndex }]` + `meta`; bỏ topic `key_text` khi khoá tắt `keyTextVisible` (Q363); block `dialogue` trong `content` (cả ở lesson detail) có `audio` thay cho `audioMediaId` (M2.13d, A.8), block `text` có audio đoạn văn cũng vậy (M2.13g) |
| `GET` | `/stories`, `/learning/stories` | `levelId` **bắt buộc**, `page`, `limit` | `[{ id, levelId, title, content, slug }]` + `meta`; `content` là mảng block `{ type: 'text', value }` (truyện cũ) hoặc `{ type: 'paragraph', hanzi, pinyin?, meaningVi? }` (Q458, M5.4) |
| `GET` | `/learning/test` | — | `"Learning module working"` (smoke, sẽ xoá — B-10) |

Hai bộ route (`/levels` và `/learning/levels`…) gọi cùng service; sẽ giữ một bộ (D-07). `GET /levels` có throttle riêng 60 lượt/phút
(theo IP khi không đăng nhập; riêng `NODE_ENV=test` là 1.000) (M3.8b V3, `LEVELS_READ_LIMIT_PER_MINUTE`): trang danh sách video
đọc `/levels` mỗi lần mở nên hạn mức chung khi đó (20/phút) không đủ; `/learning/levels` giữ hạn mức chung.

Lesson detail `data`:

```json
{
  "id": 12, "title": "Bài 1",
  "level": { "id": 3, "name": "HSK 3", "orderIndex": 3 },
  "topics": [{ "id": 34, "title": "…", "content": [], "orderIndex": 1 }],
  "words": [{ "id": 9, "topicId": 34, "hanzi": "学习", "traditional": null, "pinyin": "xué xí", "pinyinTone": "xue2 xi2",
              "meanings": [{ "en": "to study", "vi": "học" }] }],
  "stories": [{ "id": 5, "title": "…", "content": [], "slug": "…" }],
  "exercises": [{ "id": 99, "type": "mcq", "prompt": "…", "content": {}, "version": 1, "orderIndex": 1,
                  "media": { "id": 7, "url": "…", "type": "audio", "mimeType": "audio/mpeg", "duration": 12 } }]
}
```

`exercises[].media` chỉ khác `null` với `listening_choice`, `dictation` và `speaking_repeat` có audio ready. Không bao giờ
trả `answer`/`explanation`; `content` của `dictation` chỉ có `inputMode`; `content` của `speaking_repeat` là `{ referenceText? }`.

### A.5 Dictionary

| Method | Path | Auth | Throttle |
| --- | --- | --- | --- |
| `GET` | `/dictionary?query=<hanzi, pinyin hoặc nghĩa Việt/Anh>` | public | 120/phút/user hoặc IP (`dictionaryReadLimit`, 1.000 khi `NODE_ENV=test`) |
| `GET` | `/dictionary/words/:id` | public | 120/phút/user hoặc IP (cùng `dictionaryReadLimit`) |
| `GET` | `/dictionary/words/:id/save` | JWT | 120/phút/user (cùng `dictionaryReadLimit`) |
| `GET` | `/dictionary/saved-words?page=&limit=&levelCode=&q=` | JWT | 120/phút/user (cùng `dictionaryReadLimit`) |
| `POST` | `/dictionary/words/:id/save` | JWT, header `Idempotency-Key` bắt buộc | 60/phút/user (`wordSaveLimit`, 1.000 khi `NODE_ENV=test`) |
| `DELETE` | `/dictionary/words/:id/save` | JWT | 60/phút/user (cùng `wordSaveLimit`) |
| `GET` | `/dictionary/characters/strokes?hanzi=<chữ Hán viết liền>` | public | 120/phút/user hoặc IP (cùng `dictionaryReadLimit`) |
| `GET` | `/dictionary/characters/:hanzi` | public | 120/phút/user hoặc IP (cùng `dictionaryReadLimit`) |
| `GET` | `/dictionary/translate?query=` | JWT | 30/phút/user (`DICTIONARY_TRANSLATE_LIMIT_PER_MINUTE`, cả khi `NODE_ENV=test`) |

"Từ public" = Word `published`, chưa soft-delete, `isPure = true`, có ít nhất một meaning
(`PUBLIC_WORD_WHERE` trong `modules/dictionary`, dùng chung cho 6 route từ). Chỉ
`GET /dictionary/characters/strokes` đặt header cache: `Cache-Control: public, max-age=86400` (không `immutable`,
không ETag) chỉ khi mọi chữ được hỏi đều có nét; còn thiếu chữ nào (`strokes: null`) thì `no-store`, để nét nạp sau
không bị bản cache "chưa có nét" che mất một ngày (M7.5a Z2). `GET /dictionary/saved-words` đặt `Cache-Control: no-store`.
Các route còn lại không đặt.

**Search.** Query được chuẩn NFC rồi `trim`; hợp lệ khi dài 1–64 ký tự và:

- có ký tự hanzi `㐀-鿿`: chỉ gồm hanzi, `[a-zA-Z1-5:üÜ' ]`;
- không có hanzi: chỉ gồm chữ Latin có hoặc không dấu, số `1-5`, dấu cách, `'`, `:`, `-` (Q566).

Query không hợp lệ (rỗng, `<script>`, `%`, quá 64 ký tự, …) → `[]` với `200` (không `400`).
"Có cấp HSK" = từ có ít nhất một Level `published`, chưa soft-delete (cùng điều kiện với
`level` trong response). Mỗi request tối đa 4 truy vấn DB.

- **Hanzi:** `hanzi` bắt đầu bằng query. Thứ tự: khớp trọn (`hanzi` bằng query) trước, rồi
  cấp HSK thấp hơn trước (theo `orderIndex` của Level published), từ không có cấp xếp sau;
  `hanzi` ngắn trước, rồi `hanzi`, rồi `id`. Tối đa 20. Không từ nào bắt đầu bằng query thì
  trả các từ có `hanzi` **chứa** query, cùng thứ tự (bỏ tiêu chí khớp trọn).
- **Latin**, tối đa 20 từ, không trùng `id`: từ có nghĩa **khớp chính xác** (xem nhóm 2) đứng
  đầu (Q566), rồi nhóm 1, rồi phần còn lại của nhóm 2 lấp chỗ trống. Nhờ vậy "xin chào" đưa từ
  có nghĩa Việt "xin chào" lên trước 新潮 xīncháo; query không có nghĩa khớp chính xác giữ thứ tự cũ:
  1. Pinyin: khoá pinyin của query (chuẩn pinyin: bỏ dấu thanh và số thanh, bỏ `'`, chữ
     thường, `ü`/`v`/`u:` → `u:`, rồi bỏ mọi khoảng trắng) là tiền tố của `pinyinCompact`
     (`pinyinNormalized` bỏ khoảng trắng), nên `xuéxí`, `Xué Xí`, `xue2 xi2`, `xue xi` và
     `xuexi` cùng khớp 学习. Chỉ chạy khi query (dạng NFD) chỉ gồm `[a-zA-Z1-5:' ]` và bốn
     dấu thanh pinyin hoặc dấu hai chấm của `ü`; query có dấu tiếng Việt khác (`học`) chỉ
     tra theo nghĩa. Thứ tự: khớp trọn (`pinyinCompact` bằng khoá) trước; nếu query có số thanh
     hoặc dấu thanh, từ có `pinyinTone` mang đúng các thanh đó xếp tiếp theo ("mai4" hoặc "mài"
     đưa 卖 mai4 lên trước 买 mai3; dấu `'` hoặc khoảng trắng là ranh giới âm tiết, nên "xī'ān"
     ưu tiên 西安 hơn 仙 xian1; query không có thanh giữ thứ tự cũ); rồi cấp HSK thấp
     hơn trước, từ không có cấp xếp sau; pinyin ngắn trước, rồi `pinyinCompact`, rồi `id`.
  2. Nghĩa: chạy khi query sau chuẩn nghĩa (bỏ dấu, `đ` → `d`, chữ thường, gộp khoảng
     trắng) dài ≥ 2 ký tự; chỉ gồm từ chưa có ở các nhóm trên. Nhóm 1 đã đủ 20 thì chỉ
     tra nghĩa khớp chính xác (để xếp lên đầu), không tra khớp đầu từ. Một meaning
     khớp khi `meaningViNormalized` hoặc `meaningEnNormalized` khớp **đầu từ**: cột bắt
     đầu bằng query, hoặc chứa query ngay sau một ký tự không phải chữ/số. Gạch nối và
     khoảng trắng không quan trọng (Q566): query bỏ hết `-` và khoảng trắng (còn ≥ 2 ký tự)
     cũng được so khớp đầu từ với cột đã bỏ `-`, nên "wifi", "wi-fi", "Wi-Fi", "wi fi" đều
     khớp "wireless network; wi-fi"; khớp chính xác vẫn so cột nguyên dạng. Query có dấu
     còn khớp đầu từ `meaningViNormalized` với query viết thường giữ dấu, cho dòng cũ do
     backfill P0 chuẩn hoá giữ dấu. Thứ tự: khớp chính xác trước (cột bằng query, bằng
     `"to " + query`, hoặc bằng query giữ dấu), cấp HSK thấp hơn trước (theo `orderIndex`
     của Level published), từ không có cấp xếp sau, nghĩa khớp ngắn nhất
     trước, rồi `id`.
  3. Trigram (R6, chữa gõ sai): chỉ chạy khi nhóm 1 và 2 không có kết quả và khoá pinyin
     dài ≥ 3. Từ có `pinyinCompact` giống khoá theo `pg_trgm` (ngưỡng mặc định 0,3); thứ tự:
     độ giống giảm dần, rồi cấp HSK, độ dài, `pinyinCompact`, `id`.

Chỉ từ public; `level` là tên Level published đầu tiên theo `orderIndex`. Dữ liệu từ điển
thật hiện chỉ có nghĩa tiếng Anh (CC-CEDICT, 0 nghĩa Việt cho tới M1.2a), nên hôm nay
tra theo nghĩa chỉ ra kết quả nhờ nghĩa Anh. Ví dụ: `?query=hoc` và `?query=học` khớp từ
có nghĩa Việt "học tập" và nghĩa Anh "hockey", không khớp "shocking"; `?query=study` đưa
từ có nghĩa đúng "to study" lên trước "field of study"; `?query=xue` trả từ có pinyin
`xue…` trước, rồi tới từ có nghĩa bắt đầu bằng "xue". `data` `200` là mảng:

```json
[{ "id": 12, "hanzi": "学习", "pinyin": "xué xí", "pinyinTone": "xue2 xi2",
   "meanings": [{ "en": "to study", "vi": "học tập" }], "level": "HSK 1" }]
```

**Nét chữ** `GET /dictionary/characters/strokes?hanzi=我们` (G2d). Public. `hanzi` tách theo
code point (`𠀀` là 1 chữ). `400` (`REQUEST_VALIDATION_FAILED`, `errors[0].path` `$.hanzi`) khi:
thiếu hoặc rỗng, hoặc lặp tham số (`isNotEmpty`); chuỗi thô quá 16 chữ, đếm trước khi bỏ trùng
(`maxLength`); có ký tự không thuộc `\p{Script=Han}` (`isHanzi`); còn quá 8 chữ sau khi bỏ trùng
(`arrayMaxSize`). Hợp lệ thì bỏ trùng, giữ thứ tự. Chữ không có trong DB, không có hoặc sai shape
`strokeData` (`strokes: string[]`, `medians: [x,y][][]`, cùng độ dài) trả các trường `null`, không
`404`. `sources` gồm DataSource (bỏ trùng) của các chữ có nét; chữ có nét mà không có nguồn thì
`sourceCode` `null`. Không trả `id`. `data` `200`:

```json
{
  "characters": [
    { "hanzi": "我", "strokeCount": 7, "strokes": ["M 350 571 ..."], "medians": [[[343, 655], [398, 597]]], "sourceCode": "MAKEMEAHANZI_GRAPHICS" },
    { "hanzi": "们", "strokeCount": null, "strokes": null, "medians": null, "sourceCode": null }
  ],
  "sources": [
    { "code": "MAKEMEAHANZI_GRAPHICS", "name": "Make Me a Hanzi – dữ liệu nét chữ (graphics.txt)", "version": "bddc96d41bef78427ed0e034e9f7e31d71fd1b92", "license": "Arphic Public License", "attribution": "Make Me a Hanzi (Shaunak Kishore), từ font Arphic PL KaitiM GB / Arphic PL UKai của Arphic Technology Co., Ltd.", "referenceUrl": "https://github.com/skishore/makemeahanzi" }
  ]
}
```

**Chi tiết Hán tự** `GET /dictionary/characters/:hanzi` (M3.4d). Public. `:hanzi` không phải đúng một
ký tự `\p{Script=Han}` (đếm theo code point) → `400`; không có trong bảng `Character` → `404`
(`error.code` `CHARACTER_NOT_FOUND`). `data` `200`:

```json
{
  "hanzi": "好", "hanViet": "hảo, hiếu", "strokeCount": 6,
  "radical": { "hanzi": "女", "hanViet": "nữ", "strokeCount": 3 },
  "strokes": ["M 350 571 ..."], "medians": [[[343, 655], [398, 597]]],
  "strokeSource": { "code": "MAKEMEAHANZI_GRAPHICS", "name": "…", "version": "…", "license": "Arphic Public License", "attribution": "…", "referenceUrl": "…" },
  "entries": [{ "id": 5, "hanzi": "好", "pinyin": "hǎo", "pinyinTone": "hao3", "meanings": [{ "en": "good", "vi": "tốt" }], "level": "HSK 1", "audio": null }],
  "words": [{ "id": 9, "hanzi": "你好", "pinyin": "nǐ hǎo", "pinyinTone": "ni3 hao3", "meanings": [{ "en": "hello", "vi": "xin chào" }], "level": "HSK 1" }]
}
```

- `hanViet`: các âm đã duyệt (Q493), âm thường dùng đứng trước, cách nhau `", "`; `null` khi chưa có âm nào được duyệt.
- `radical`: bộ Khang Hy theo Unihan `kRSUnicode`, viết đúng **dạng nằm trong chữ đó** ở chữ giản thể: 打 → `扌` 3 nét,
  拿 → `手` 4 nét, 草 → `艹` 3 nét, 说 → `讠` 2 nét. `strokeCount` là số nét của dạng trong `hanzi`, không phải của dạng
  Khang Hy; `hanViet` là tên chung của bộ (thủ). `null` khi chưa nhập. Không trả số nét ngoài bộ, cấu trúc hay cấu tạo chữ (không có nguồn, Q494).
- `strokes`, `medians`, `strokeSource` cùng shape với route nét chữ; cả ba `null` khi chữ không có nét hợp lệ.
- `entries`: từ public đúng bằng chữ này, mỗi âm đọc một từ, từ có cấp HSK đứng trước; `audio` như chi tiết từ.
- `words`: tối đa 20 từ public có cấp HSK public chứa chữ này, không gồm `entries`, cấp thấp trước.

**Chi tiết từ** `GET /dictionary/words/:id`. `:id` không phải số nguyên dương an toàn →
`400`; không phải từ public → `404` (`error.code` `WORD_NOT_FOUND`). `data` `200`:

```json
{ "id": 12, "hanzi": "学习", "traditional": "學習", "pinyin": "xué xí", "pinyinTone": "xue2 xi2",
  "example": "我每天都学习中文。",
  "meanings": [{ "order": 1, "en": "to study", "vi": "học tập", "partOfSpeech": "verb", "usage": null, "note": null }],
  "levels": [{ "code": "HSK1", "name": "HSK 1" }],
  "sources": [{ "name": "…", "version": "1.0.0", "license": null, "attribution": null }],
  "audio": null,
  "examples": [{ "hanzi": "我在学习中文。", "pinyin": "Wǒ zài xuéxí Zhōngwén.", "vi": "Tôi đang học tiếng Trung.",
    "en": null, "source": { "name": "…", "version": "1.0.0", "license": null, "attribution": null }, "audio": null }],
  "related": [{ "id": 31, "hanzi": "学生", "pinyin": "xué sheng", "pinyinTone": "xue2 sheng5",
    "meanings": [{ "en": "student", "vi": "học sinh" }], "level": "HSK 1" }],
  "hanViet": "học tập",
  "characters": [{ "hanzi": "学", "hanViet": "học", "strokeCount": 8,
    "radical": { "hanzi": "子", "hanViet": "tử", "strokeCount": 3 } }] }
```

`meanings` theo `meaningOrder`; `levels` chỉ Level published, chưa xoá, theo `orderIndex`;
`sources` để nguồn `isPrimary` đứng đầu rồi theo id nguồn. Trường nullable trả `null`.
Không trả trạng thái, ảnh, stroke, người tạo/sửa, thời điểm hay `referenceUrl`.

Từ M3.4b (chỉ thêm trường):
- `audio` (M2.13c2): `{ "mediaId", "mimeType", "duration" }` khi `Word.audio` là Media `audio`
  `ready` chưa xoá, ngược lại `null`; không bao giờ là URL, không có `storageKey` hay nguồn.
  Bytes lấy qua `GET /media/:mediaId/access` (grant learner 300 s).
- `examples`: `WordExample` published, chưa soft-delete, có nguồn, theo `orderIndex` rồi id;
  mỗi phần tử có `audio: null`. Khi `examples` rỗng, client hiển thị `example` (câu ví dụ cũ
  của `Word`) làm fallback (Q311).
- `related` (Q307): tối đa 4 từ public có ít nhất một Level public, chung ít nhất một chữ Hán
  với từ đang xem, không gồm chính nó; xếp theo số chữ chung giảm dần, khoảng cách cấp tới
  cấp thấp nhất của từ đang xem, độ dài chữ Hán, rồi id. Shape giống một phần tử của `GET /dictionary`.

Từ M3.4d (chỉ thêm trường):
- `hanViet`: âm Hán Việt của cả từ: do admin nhập (M5.4), hoặc ghép máy khi **mọi** chữ của từ có đúng một âm đã duyệt; ngược lại `null`
  (không đoán âm của chữ đa âm).
- `characters`: mỗi chữ Hán khác nhau của từ một phần tử, theo thứ tự trong từ: `hanzi`, `hanViet`, `strokeCount`,
  `radical` như route Chi tiết Hán tự. Chữ không có trong `Character` vẫn có phần tử, ba trường sau `null`; client
  không mở trang Hán tự cho chữ đó (route trả `404`).

**Lưu từ** (Q62; từ M3.2 Q251 lưu lần đầu tạo thêm thẻ ôn `ReviewCard`, xem A.7b). Thiếu token → `401`; `:id` sai
dạng → `400`. Không response nào chứa `userId` hay `Idempotency-Key`.

| Route | `data` | Lỗi |
| --- | --- | --- |
| `GET …/save` | `{ wordId, saved }`. Đã lưu → `saved: true`, kể cả khi từ đã bị gỡ public (để còn bỏ lưu được) | chưa lưu và từ không public → `404 WORD_NOT_FOUND` |
| `POST …/save` | `{ wordId, saved: true, eventId, occurredAt }`; trả `201` kể cả replay. Lưu lần đầu tạo `UserWord`, `LearningEvent` `word_saved` (`resourceType: "word"`, `resourceId: wordId`) và `ReviewCard` (`state new`, `dueAt = now`, `schedulerVersion sm2-v1`) trong một transaction khoá `User`; thẻ đã có từ lần lưu trước (bỏ lưu rồi lưu lại) giữ nguyên lịch; đã lưu rồi → `eventId: null`, `occurredAt: null`, không tạo event | thiếu/sai key → `400`; key đã dùng cho request khác → `409`; key quá 24 giờ → `400`; từ không public → `404 WORD_NOT_FOUND`; tài khoản không active → `401` |
| `DELETE …/save` | `{ wordId, saved: false }`; idempotent, `200` cả khi chưa lưu hoặc từ không tồn tại. **Bỏ lưu không ghi event** (`LearningEventType` chưa có loại bỏ lưu); không xoá, không sửa `ReviewCard` | tài khoản không active → `401` |

Replay một `Idempotency-Key` trả lại kết quả gốc, kể cả khi từ đã bị bỏ lưu sau đó; trạng thái hiện tại đọc bằng `GET …/save`. Replay cùng key trả lại đúng kết quả cũ (cùng `eventId`). Hai request lưu song song của
một user được tuần tự hoá bằng khoá `User`: đúng một `UserWord` và một event.

**Sổ từ** `GET /dictionary/saved-words` (Q481). JWT (thiếu → `401`), sau cổng consent như các route
learner. Liệt kê `UserWord` của chính người gọi (không bao giờ của người khác), nối với Word **public**:
từ đã lưu rồi bị gỡ public (draft, xoá mềm, `isPure = false`, hết meaning) bị **ẩn** khỏi danh sách và
khỏi `total`, không lỗi; dòng `UserWord` vẫn giữ (vẫn bỏ lưu được bằng `DELETE …/save`). Thứ tự: lưu mới
nhất trước (`UserWord.createdAt` giảm dần, rồi `UserWord.id` giảm dần). Query:

- `page` (mặc định 1), `limit` (mặc định 20, tối đa **50**); sai → `400`.
- `levelCode` tuỳ chọn, một trong `HSK1`…`HSK6`, `HSK7_9` (trim trước); mã khác → `400`
  (`REQUEST_VALIDATION_FAILED`). Lọc theo **Level public đầu tiên theo `orderIndex`** của từ, đúng
  cấp trả trong `levelCode` của item (từ có HSK4 và HSK5 chỉ khớp `HSK4`).
- `q` tuỳ chọn, đọc như `?query=` của search: hanzi → `hanzi` **chứa** q; Latin → khoá pinyin là tiền tố
  của `pinyinCompact` (có hoặc không dấu/số thanh, viết liền hoặc cách) **hoặc** một meaning Việt/Anh
  khớp đầu từ (cùng luật nhóm 2 của search). q mà search coi là không hợp lệ (rỗng sau trim, quá 64 ký tự,
  `<script>`, …) → **không lọc**; q Latin không có khoá dùng được (một chữ không phải pinyin) → rỗng.
  Không xếp hạng theo độ khớp: thứ tự vẫn là lưu mới nhất trước.

`data` `200` là mảng, `meta.pagination` `{ page, limit, total, totalPages }` (`total` = số từ khớp bộ lọc,
dùng làm số đếm của Sổ từ); trang vượt quá → `[]` với `total` đúng:

```json
[{ "wordId": 12, "hanzi": "学习", "pinyin": "xué xí", "meaningVi": "học tập", "levelCode": "HSK1",
   "audio": { "mediaId": 7, "mimeType": "audio/mpeg", "duration": 2 }, "savedAt": "2026-12-10T08:30:00.000Z" }]
```

`meaningVi` = nghĩa Việt không rỗng (sau trim) đầu tiên theo `meaningOrder`, không có → `null`;
`levelCode` = mã Level public đầu tiên theo `orderIndex`, không có → `null`; `audio` cùng luật với
`GET /dictionary/words/:id` (Media `audio` `ready` chưa xoá, ngược lại `null`); `savedAt` = thời điểm lưu
(ISO). Không trả `userId`. Route chỉ đọc, không ghi event.

**Bản dịch máy** `GET /dictionary/translate?query=` (Q569, 22/12/2026). JWT (thiếu → `401`), sau cổng consent như
các route learner; giới hạn riêng **30/phút/user**, không nâng khi `NODE_ENV=test` (khoá throttler PostgreSQL như mọi
route). Client chỉ gọi khi `GET /dictionary` trả `[]` cho query đó; ô gợi ý trên thanh trên (Q563) không gọi.
`Cache-Control: no-store`. Không migration.

- `query` đọc đúng như `?query=` của search (NFC, `trim`, 1–64 ký tự, cùng bảng chữ cho phép); query search coi là không
  hợp lệ → `400 DICTIONARY_TRANSLATE_QUERY_INVALID`, không gọi ra ngoài.
- Có ký tự hanzi → dịch sang `vi`; còn lại → `zh-CN`; nguồn luôn `auto`. Backend gọi endpoint miễn phí **không chính thức**
  của Google Dịch (`translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=<đích>&dt=t&q=<query>`), chỉ gửi
  câu tra: không cookie, không header của mình, không token hay id người học; `redirect: 'error'`, hết giờ 3 s.
- Lỗi phía Google (mạng, hết giờ, status khác `2xx`, body không phải JSON hoặc không có đoạn dịch `[0][i][0]` là chuỗi,
  bản dịch rỗng) → `503 DICTIONARY_TRANSLATE_UNAVAILABLE`; log một dòng `Dictionary translate failed (code=upstream_<lý do>
  target=<đích>)`, không có câu tra. Client ẩn thẻ, giữ trạng thái "không tìm thấy".
- Cache trong bộ nhớ tiến trình: khoá (query đã chuẩn hoá, đích), tối đa 2.000 mục, 24 giờ, bỏ mục cũ nhất khi đầy; lỗi
  không được cache; mất khi khởi động lại, không chia sẻ giữa replica.
- `pinyin` (chỉ khi đích `zh-CN`, ngược lại `null`): các đoạn chữ Hán của bản dịch được tách bằng `segmentForLevel` (như
  phụ đề video: ít chữ ngoài từ điển nhất, rồi ít từ nhất) theo **từ public** (`PUBLIC_WORD_SQL`), từ dài tối đa 8 chữ;
  ghép `pinyin` của từng từ bằng dấu cách; chữ không thuộc từ nào và ký tự không phải Hán không góp gì. Không gọi thêm dịch vụ.
- `words`: các từ public tìm thấy ở phía tiếng Trung (bản dịch khi đích `zh-CN`, chính query khi đích `vi`), theo thứ tự
  đọc, mỗi từ một lần; từ đồng tự chọn bản có cấp HSK thấp nhất, rồi `id` nhỏ nhất.
- Env `DICTIONARY_TRANSLATE_URL` (chỉ nhận khi `NODE_ENV=test`, dùng cho server giả của e2e) thay URL Google.

```json
{ "source": "Binance", "target": "币安", "sourceLang": "en", "targetLang": "zh-CN", "pinyin": "bì ān",
  "words": [{ "id": 31, "hanzi": "币", "pinyin": "bì" }, { "id": 32, "hanzi": "安", "pinyin": "ān" }] }
```

`sourceLang` = ngôn ngữ Google nhận ra ở câu tra, không có → `null`.
Web gọi qua BFF `GET /api/learner/dictionary/translate?q=` (cookie learner, thiếu → `401`; `q` sau `trim` 1–64 ký tự,
sai → `400`; backend `503` → `503`; shape khác → `502`; `cache-control: no-store`); mobile gọi thẳng route backend.

### A.6 Onboarding và Learning plan (JWT)

Envelope §1. `userId` luôn lấy từ JWT. Write khoá row `User`
`FOR UPDATE`.

| Method | Path | Body | `data` | Status |
| --- | --- | --- | --- | --- |
| `GET` | `/onboarding/status` | — | `{ hasActiveGoal, hasActiveLearningPlan, hasUsableLearningPlan, hasCompletedPlacement, placementAvailable, placementEnabled, nextStep }` | 200 |
| `GET` | `/onboarding/levels` | — | `[{ id, name, orderIndex, code, minBand, maxBand }]`: cấp chọn được ở bước mục tiêu, chỉ cấp có bài ready (Q503). `GET /levels` dùng chung cho thi, video, từ điển vẫn trả mọi cấp published | 200 |
| `GET` | `/onboarding/goals/current` | — | `UserGoal` hoặc `null` | 200 |
| `POST` | `/onboarding/goals` | `CreateGoal` | `UserGoal` (idempotent nếu trùng goal hiện hành) | 201 |
| `PUT` | `/onboarding/goals/current/reminder` | `UpdateReminder` | `UserGoal` (cùng `id`) | 200 |
| `GET` | `/learning-plans/current` | — | `LearningPlan` hoặc `null` | 200 |
| `POST` | `/learning-plans` | `{}` | `LearningPlan` | 201 |

`nextStep ∈ set_goal | content_unavailable | generate_plan | ready`. `hasCompletedPlacement`
true khi có `PlacementAttempt` status `completed`; bài placement tạo qua A.6b.
`placementAvailable` (M2.3a Pha B, §4.8) true khi flag `PLACEMENT_ENABLED` bật, ngân hàng có bậc
HSK1 dùng được (như lúc bắt đầu bài, A.6b) và người học không có enrollment hiện hành
(`isCurrent`, `active`) vào khoá `textbook`: khoá giáo trình không gợi ý placement ở onboarding,
chỉ ở Hồ sơ (Q374). Chỉ tính khoá giáo trình đang published (cùng luật với `apply`, ADR-009).
`nextStep` không thêm giá trị mới.

`placementEnabled` (M2.3b Pha B) true khi flag `PLACEMENT_ENABLED` bật và ngân hàng có bậc HSK1
dùng được, **không** xét loại khoá: client dùng cho lối vào "Làm bài xếp trình độ" ở Hồ sơ
(§1.1), nơi khoá giáo trình cũng thấy (Q374). `placementAvailable` = `placementEnabled` và không
đang học khoá `textbook`.

`CreateGoal`: `targetLevelId` int ≥ 1 (level phải published) · `targetBand?` int 1–9 trong
`minBand..maxBand`, bắt buộc với `HSK7_9` · `dailyMinutes` int 1–1440 · `learningPurpose?`
`communication` | `study_abroad` | `hsk_exam` | `work` (tuỳ chọn, `null` khi không gửi) ·
`reminderEnabled` boolean · `reminderTime?` `HH:mm`, bắt buộc khi enabled, phải bỏ khi disabled ·
`startDate` `YYYY-MM-DD`.

`UpdateReminder` (GĐ5-CLOSE F3, Q468): `reminderEnabled` boolean · `reminderTime?` `HH:mm`, cùng
luật với `CreateGoal` (bắt buộc khi bật, phải bỏ khi tắt); field khác → 400. Chỉ đổi
`reminderEnabled`/`reminderTime` của goal đang active **trên chính dòng đó**: không tạo goal mới,
không huỷ hay dựng lại `LearningPlan`, không đổi tiến độ. Không có goal active → 404. Đây là công
tắc "Nhắc học" ở Hồ sơ, nơi link "Đổi giờ nhắc trong Hồ sơ" của email nhắc học mở tới
(`/learn/profile?anchor=nhac-hoc#nhac-hoc`: `anchor` giữ mục này qua trang đăng nhập, GĐ5-CLOSE R7);
`POST /onboarding/goals` vẫn là cách đổi goal (có thể dựng plan mới).

`UserGoal`: `{ id, targetLevelId, targetBand, dailyMinutes, learningPurpose, reminderEnabled,
reminderTime, startDate, isActive, createdAt, updatedAt, targetLevel: { id, code, name, minBand, maxBand } }`.

`LearningPlan`: `{ id, targetLevelId, targetBand, generatedFromPlacementId, status, startDate,
endDate, createdAt, updatedAt, targetLevel, items: [{ id, orderIndex, scheduledDate, status,
lesson: { id, title, description, orderIndex, slug } }] }` — items chỉ gồm Lesson còn ready.

Lỗi: `400` DTO/band/thiếu goal; `404` level không public; `409` không còn Lesson ready hoặc
dữ liệu cần repair.

### A.6a Tắt nhắc học một chạm (M5.8, Q480, công khai)

| Method | Path | Body | Response `data` | Status |
|---|---|---|---|---|
| `POST` | `/reminders/opt-out` | `{ token }` | `{ reminderEnabled: false }` | 200 |

Không JWT. `token` là chuỗi base64url 43 ký tự lấy từ link "Tắt nhắc nhở học" trong email nhắc học
(`{APP_PUBLIC_URL}/reminders/off#token=…`; token nằm sau `#` nên không tới server hay log; trang web chỉ
gửi khi người học bấm nút). Server chỉ lưu sha256 của token (`StudyReminderDispatch.optOutTokenHash`).
Token có hạn 30 ngày từ lúc gửi mail. Đặt `reminderEnabled = false`, `reminderTime = null` trên goal
đang active (như `UpdateReminder` khi tắt): **tắt cả nhắc trên ứng dụng** vì dùng chung cờ
`reminderEnabled`, nhưng có độ trễ: nhắc trên mobile là thông báo cục bộ app tự đặt lịch (Q484), nên
chỉ bị huỷ khi app đọc lại cờ (lần mở app tới); câu trên trang web nói đúng như vậy. Gọi lại khi đã tắt, hoặc khi không có goal active → vẫn 200. Không đổi gì khác, không
ghi AuditLog (giống `UpdateReminder`). Lần tắt đầu tiên từ một email ghi `StudyReminderDispatch.optedOutAt` để đếm trên dashboard (A.15).

Lỗi: `400 REMINDER_LINK_INVALID` dùng chung một câu cho token sai, hết hạn, hay tài khoản không còn
`active` (không lộ tài khoản có tồn tại); token sai định dạng → `400` validation (không lặp lại giá trị);
`429` quá 10 lần / 15 phút / IP. `GET` không tồn tại (404).

### A.6b Placement — học viên (M2.3a, JWT, feature flag)

Đặc tả nghiệp vụ: [../product/placement-spec.md](../product/placement-spec.md) (bậc thang §2,
`detailSnapshot` §3.1, quyết định PO Q372–Q381). Envelope §1. Flag `PLACEMENT_ENABLED=true`
mới bật; tắt (mặc định) → mọi route trả `404 PLACEMENT_DISABLED`, **trước** JWT (không đăng
nhập cũng nhận 404). Bật thì cần JWT, account `active` và chưa soft-delete (không → `401`).
`userId` luôn lấy từ JWT. Mọi response 2xx có `Cache-Control: no-store`. `:id` qua
`ParsePositiveSafeIntegerPipe` (sai → `400`). Bài của người khác trả cùng `404
PLACEMENT_NOT_FOUND` như bài không tồn tại. Mọi write khoá row `User FOR UPDATE` rồi
`PlacementAttempt FOR UPDATE`, nên các request của một người học chạy tuần tự.

| Method | Path | Body | `data` | Status |
| --- | --- | --- | --- | --- |
| `POST` | `/onboarding/placements` | `{ "idempotencyKey": "<uuid>" }` | `PlacementView` | `201` bài mới; `200` khi replay key hoặc đã có bài đang làm |
| `GET` | `/onboarding/placements/current` | — | `PlacementView` của bài `in_progress` còn hạn, hoặc `null` | `200` |
| `POST` | `/onboarding/placements/:id/answers` | `{ "questionKey": "<string 1–64>", "answer": <Answer>, "idempotencyKey": "<uuid>" }` | `PlacementAnswerView` | `200` |
| `POST` | `/onboarding/placements/:id/abandon` | `{}` | `{ id, status: "abandoned" }` | `200`; idempotent |
| `GET` | `/onboarding/placements/latest-result` | — | `PlacementResultView` của bài `completed` mới nhất (`completedAt`, rồi `id` giảm dần), hoặc `null` | `200` |
| `GET` | `/onboarding/placements/:id/result` | — | `PlacementResultView` | `200` |
| `GET` | `/onboarding/placements/:id/review` | — | `PlacementReview` | `200` |
| `POST` | `/onboarding/placements/:id/apply` | `{ "idempotencyKey": "<uuid>", "expectedGoalId": <int ≥ 1> \| null }` | `{ placementId, goal: UserGoal, learningPlan: LearningPlan }` (shape A.6) | `201`; replay key → `201` cùng goal và plan |

`PlacementView`: `{ id, status, startedAt, expiresAt, serverNow, answeredCount, maxQuestions: 20,
question: null | { key, index, type, skill, content, answers, image: null | { mediaId, kind } } }`.
`question` là câu đang chờ trả lời, `null` khi bài không còn `in_progress`. `answers` chỉ là
phần hiển thị như A.9d (`{ options: [{id,text}] }` cho `mcq`, `{ tokens }` đã xáo cho
`arrange_sentence`, `{}` cho loại khác). `expiresAt = startedAt + 24 giờ`. Bài có thể kết thúc
trước 20 câu; `maxQuestions` là cận trên (Q372).

`Answer` cùng shape `SaveExamAnswer.answer` của A.9d: `mcq` `{ choice }`, `true_false` `{ value }`,
`fill_blank` `{ text }` (1–200 code point), `arrange_sentence` `{ order }`. Chấm bằng chính bộ
chấm thi thử (`scoreExamAttempt`).

`PlacementAnswerView`: `{ id, accepted: true, replayed, answeredCount, status: "in_progress" |
"completed", nextQuestion }`. Không có đúng/sai của câu vừa nộp: với bậc thang, đúng/sai cũng
làm lộ hướng đi. `status: "completed"` thì `nextQuestion: null`; client đọc `GET …/:id/result`.

Ảnh của câu (`image.mediaId`) lấy qua `GET /media/:mediaId/access` (A.11): grant chỉ cấp cho ảnh
của câu đang chờ trả lời trong bài `in_progress` còn hạn của chính người học, hoặc ảnh của bất kỳ
câu nào trong bài `completed` của người đó (màn xem lại). Ảnh câu đã trả lời của bài đang làm,
bài `abandoned`, bài của người khác, hay khi flag tắt → `403`.

**Không bao giờ có trong response** khi bài chưa `completed` (R1, R11), kể cả response lỗi của
`result`/`review`: `correctAnswer`, `explanation`,
`acceptedTexts`, `caseSensitive`, `tokenIds`, `optionId`, `isCorrect`, `contentHash`,
`questionId`, `questionVersion`, rung, level, điểm, `detailSnapshot`, seed. Client trả lời
bằng `questionKey` mờ do server sinh, không bằng id ngân hàng. Test
`backend/test/placement.e2e-spec.ts` kiểm danh sách khoá cấm trên mọi response.

**Bắt đầu.** Đã có bài cùng `(userId, idempotencyKey)` → trả lại bài đó (`200`, bất kể trạng
thái). Đã có bài `in_progress` còn hạn → trả lại bài đó (`200`), dù key khác; mỗi người học
tối đa một bài đang làm (khoá `User` + partial unique ở DB). Bài `in_progress` quá hạn bị chuyển
`abandoned` rồi tạo bài mới. Bậc bắt đầu theo goal đang active (§2.2); bậc dùng được là dãy
HSK1, HSK2… liên tiếp có Level HSK 3.0 published và ≥ 6 câu đủ điều kiện (§2.1, §2.4). Không
đủ cho bậc bắt đầu → `409 PLACEMENT_BANK_UNAVAILABLE`.

**Trả lời.** Thứ tự kiểm:

1. Key đã dùng trong bài này: cùng `{questionKey, answer}` (so SHA-256 canonical JSON) → trả lại
   response gốc với `replayed: true`, kể cả khi bài đã xong; khác → `409 IDEMPOTENCY_KEY_REUSED`.
2. Bài không `in_progress` → `409 PLACEMENT_NOT_IN_PROGRESS`.
3. Quá 24 giờ → chuyển `abandoned` (ghi `abandonReason: "expired"`) rồi `409 PLACEMENT_EXPIRED`.
4. `questionKey` không phải câu đang chờ → `409 PLACEMENT_QUESTION_MISMATCH`, `error.details.current`
   là `PlacementView` hiện tại để client đồng bộ.
5. Sai shape/id của `answer` → `400 PLACEMENT_ANSWER_INVALID`, `error.details.field`
   (`answer.choice`, `answer.value`, `answer.text`, `answer.order`, `answer`).

Rồi chấm, cập nhật bậc thang, kiểm điều kiện dừng (sàn 8 câu Q373, tối đa 20) và chọn câu kế
trong cùng transaction. Bài xong: `status completed`, `completedAt`, `score` = số câu đúng,
`recommendedLevelId` = Level của bậc ước lượng, `recommendedBand: null` (HSK7_9 chưa bật, Q377).
Không đổi `UserGoal`, `LearningPlan` hay enrollment (#13).

**Bỏ bài.** `in_progress` → `abandoned` (`abandonReason: "learner"`); đã `abandoned` → `200`
không đổi gì; đã `completed` → `409 PLACEMENT_NOT_IN_PROGRESS`.

**Kết quả** (§4.4). Chỉ bài `completed` (không → `409 PLACEMENT_NOT_COMPLETED`, không kèm
dữ liệu bài). `PlacementResultView`: `{ id, status: "completed", completedAt, durationSeconds,
recommendedLevel: { id, code, name }, recommendedBand, atLeast, confidence: "sufficient" |
"provisional", confidenceReasons, finishReason, answeredCount, correctCount, skills: [{ skill,
answered, correct }], applied: { appliedAt, learningPlanId }, currentGoal: { id, targetLevelId,
targetBand } | null }`.
- `skills` chỉ có kỹ năng đã được hỏi, theo thứ tự `listening`, `reading`, `writing`,
  `speaking`; không có trục Nghe hay Từ vựng (Q372).
- `confidenceReasons ⊂ too_few_questions | ceiling_reached | not_converged | bank_exhausted`;
  rỗng khi `sufficient` (Q381). `atLeast: true` khi chạm trần ngân hàng.
- `durationSeconds = completedAt − startedAt` (giây, làm tròn). `correctCount` = số câu đúng.
- `applied` là `null`/`null` khi chưa áp dụng. `currentGoal` là goal đang active, để client so
  với cấp đề xuất và gửi lại `expectedGoalId`.

**Xem lại** (Q378). Chỉ chủ bài (khác → `404 PLACEMENT_NOT_FOUND`) và chỉ bài `completed`
(`in_progress` hay `abandoned` → `409 PLACEMENT_NOT_COMPLETED`). `PlacementReview`: `{ id,
items: [{ index, type, skill, content, answers, image, learnerAnswer, correctAnswer, isCorrect,
explanation }] }`. Nội dung là bản đã đóng băng trong `detailSnapshot` lúc câu được hỏi (cùng
`questionVersion`/`contentHash`), không đọc lại câu trong ngân hàng: sửa câu sau đó không đổi màn
xem lại. `answers` như `PlacementView`; `learnerAnswer` có shape `Answer`; `correctAnswer` có shape
của ngân hàng (`{ optionId }`, `{ value }`, `{ acceptedTexts, caseSensitive? }`, `{ tokenIds }`
theo token đã che của bài). `explanation` là giải thích tiếng Việt của câu, `null` khi không có.

**Áp dụng** (§4.5, #13, Q379). Trong một transaction khoá `User` rồi `PlacementAttempt FOR
UPDATE`, thứ tự kiểm:

1. Key đã dùng để áp dụng bài này: cùng `expectedGoalId` → trả lại goal và plan đã tạo (`201`);
   khác → `409 IDEMPOTENCY_KEY_REUSED`.
2. Bài không `completed` → `409 PLACEMENT_NOT_COMPLETED`.
3. Bài đã áp dụng (key khác) → `409 PLACEMENT_ALREADY_APPLIED`.
4. Người học đang theo khoá `textbook` đang xuất bản (enrollment hiện hành `isCurrent`,
   `active`) → `409 PLACEMENT_NOT_APPLICABLE`, không ghi gì: kết quả chỉ để tham khảo (§1.3,
   Q374, Q384). Khoá đã lưu trữ hay còn nháp không là khoá hiện tại của ai (ADR-009) nên không
   chặn; `placementAvailable` (A.6) theo cùng luật. Đứng trước bước goal vì luồng
   giáo trình không có màn mục tiêu.
5. Không có goal active → `409 PLACEMENT_GOAL_REQUIRED`: client đưa người học qua màn mục tiêu
   với cấp đã điền sẵn.
6. `expectedGoalId` khác goal active (goal đổi ở tab khác) → `409 PLACEMENT_GOAL_CHANGED`.

Rồi ghi goal bằng chính logic `POST /onboarding/goals`: cấp và band theo kết quả, giữ
`dailyMinutes`, `learningPurpose`, nhắc giờ, `startDate` = hôm nay (UTC); goal cũ
`isActive = false`. Goal hiện tại đã trùng hệt (cùng cấp, band, phút, nhắc giờ, `startDate`) thì giữ
nguyên goal đó như `POST /onboarding/goals`, không tạo dòng mới. Rồi tạo plan bằng chính logic `POST /learning-plans` với
`generatedFromPlacementId = id`; plan active cũ chuyển `cancelled`, tiến độ học giữ nguyên. Cấp
đề xuất không còn Lesson ready → `409` như A.6, không ghi gì. Kết quả `provisional` áp dụng như
`sufficient` (Q381). `appliedAt`, key và id goal/plan lưu trong `detailSnapshot.applied`, nên
không cần migration. Hai lần áp dụng song song cho cùng một bài: một `201`, một `409
PLACEMENT_ALREADY_APPLIED`.

Rate limit theo user: `POST /onboarding/placements` 10/giờ; `answers` và `abandon` 60/phút;
`apply` 10/giờ; các route `GET` 60/phút. Dưới `NODE_ENV=test` các giới hạn ghi nâng lên 1 000
như A.9d.

| Status | Code | Khi |
| --- | --- | --- |
| `400` | `REQUEST_VALIDATION_FAILED` | body sai (key không phải UUID, thiếu field, field lạ), `:id` sai |
| `400` | `PLACEMENT_ANSWER_INVALID` | shape/id của `answer` không khớp câu đang chờ |
| `401` | — | chưa đăng nhập, account không active |
| `404` | `PLACEMENT_DISABLED` | flag tắt |
| `404` | `PLACEMENT_NOT_FOUND` | không có, hoặc không phải của mình |
| `409` | `PLACEMENT_QUESTION_MISMATCH`, `PLACEMENT_NOT_IN_PROGRESS`, `PLACEMENT_EXPIRED`, `PLACEMENT_BANK_UNAVAILABLE`, `IDEMPOTENCY_KEY_REUSED` | như trên |
| `409` | `PLACEMENT_NOT_COMPLETED`, `PLACEMENT_ALREADY_APPLIED`, `PLACEMENT_NOT_APPLICABLE`, `PLACEMENT_GOAL_REQUIRED`, `PLACEMENT_GOAL_CHANGED` | kết quả, xem lại, áp dụng (như trên) |
| `409` | — | áp dụng khi cấp đề xuất không còn Lesson ready (như A.6) |
| `429` | — | vượt rate limit |

### A.7 Lesson activity và Progress (JWT)

Envelope §1. Mọi `POST` cần header `Idempotency-Key`; thiếu/sai →
`400`; trả `201` kể cả replay. Body `{}` trừ attempt.

| Method | Path | Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/learning/path` | — | Path (dưới); header `Cache-Control: no-store` |
| `GET` | `/learning/home` | — | Home (dưới); header `Cache-Control: no-store` |
| `POST` | `/learning/lessons/:lessonId/start` | `{}` | `{ lessonId, status: "learning", eventId, occurredAt }`; `409 lesson_locked` khi bài đang khoá (Q18) |
| `GET` | `/learning/lessons/:lessonId/activity` | — | Activity (dưới) |
| `POST` | `/learning/lessons/:lessonId/complete` | `{}` | `{ lessonId, status: "done", eventId, occurredAt }` |
| `POST` | `/learning/topics/:topicId/start` | `{}` | `{ topicId, status: "learning", eventId, occurredAt }` |
| `POST` | `/learning/topics/:topicId/complete` | `{}` | `{ topicId, status: "done", eventId, occurredAt }` |
| `POST` | `/learning/exercises/:exerciseId/attempts` | `{ answer, durationSeconds?: 0..86400 }` | `Attempt` |
| `GET` | `/learning/exercises/:exerciseId/attempts` | — | `Attempt[]` (attemptNumber ASC) |
| `GET` | `/progress/lessons` | — | `Progress[]` (lastActivityAt DESC) |
| `GET` | `/progress/lessons/:lessonId` | — | `Progress` + `currentTopicId`, `currentExerciseId`; `404` nếu chưa có |

Khoá tắt `keyTextVisible` (Q363): activity không có topic `key_text` cũng như bài tập gắn với
nó; `start`/`complete` topic đó và attempt vào bài tập đó trả `404` như topic không public. Hoàn
thành bài tính theo các topic còn hiện. Progress đã lưu không tính lại, không xoá; bật lại thì
hiện lại.

`Attempt`: `{ attemptId, exerciseId, attemptNumber, isCorrect, score (100|0), durationSeconds,
exerciseVersion, feedbackVersion, explanation, media, submittedAt, correctAnswer? }` — không
`userId`, không raw answer. `isCorrect` và `score` là `null` chỉ với `speaking_repeat` (Q531).
`correctAnswer` (Q-G9): đáp án đúng, **chỉ xuất hiện khi `isCorrect === false`**; khi đúng thì
bỏ hẳn key (không trả `null`). Lấy từ `contentSnapshot.authoritativeAnswer` của chính lượt đó,
shape theo loại câu: `mcq`/`listening_choice` → `{ optionId }`; `fill_blank` →
`{ acceptedTexts: string[], caseSensitive }`; `dictation` → `{ acceptedTexts: string[],
caseSensitive: false, pinyin: string | null }` (cùng dạng `fill_blank` để client cũ vẫn hiện
câu đúng; `pinyin` là pinyin tác giả soạn); `arrange_sentence` → `{ tokenIds: string[] }`
(đúng thứ tự). `matching` không có answer key (đúng/sai theo cấu trúc) nên **không** trả
`correctAnswer`. Snapshot thiếu/hỏng → bỏ key, không lỗi. Áp dụng ở serializer dùng chung nên
mọi chỗ trả `Attempt` (nộp, lịch sử, `latestAttempt`) cùng một quy tắc. Exam M4 dùng mã chấm
riêng, không chịu ảnh hưởng và tiếp tục mask đáp án.

`Progress`: `{ lessonId, status (not_started|learning|done), score, completionPercent,
timeSpentSeconds, startedAt, completedAt, lastActivityAt, lesson: { title, slug } }`.
Score bài học là trung bình điểm tốt nhất của các bài **đã làm** (D-03) có điểm; `speaking_repeat`
không có điểm nên không tính, và `score` là `null` khi chưa bài nào có điểm.

Activity `data`: `{ lesson: { id, title, description, slug, orderIndex, levelId }, level,
course?, unit?, position, state, sections, progress,
topics: [{ …topic, progress: {…}, exercises: PublicExercise[] }], standaloneExercises:
PublicExercise[], currentTopic | null, currentExercise | null, nextAction }`.
`PublicExercise` = projection public + `topicId` + `latestAttempt: Attempt | null`.
`nextAction ∈ start_lesson | submit_exercise | complete_topic | complete_lesson | completed`.
Trường thêm cho màn bài học (M2.B13, Q43):
- `lesson.coverImage`: `{ id, altText }` hoặc `null` (Q350; cùng quy tắc với `GET /learning/lessons/:id`).
- `level`: `{ id, code, name }` của Level chứa bài; `null` với bài không Level (C3b-3, A.7c),
  khi đó có thêm `course`, `unit`.
- `position`, `state`: cùng định nghĩa và cùng code với `GET /learning/path` (đọc từ
  `loadLevelPaths`, chỉ thu hẹp về level của bài); `state ∈ done | current | available | locked`.
  Bài đang khoá vẫn trả `200` với `state: "locked"`; chỉ `POST start` chặn.
- `sections.vocabulary`: `{ wordCount, topicCount, topicsDone }`. `wordCount` = đúng tập
  `words` của `GET /learning/lessons/:id` (LessonWord có Word published, chưa xoá).
- `sections.grammar`: `{ topicCount, topicsDone }`.
  `topicCount` đếm topic public (published, chưa xoá) có `type` `vocabulary` hoặc `grammar`
  tương ứng; `topicsDone` là số topic đó có UserTopicProgress `done` của user.
- `sections.practice`: `{ exerciseCount, attempted }`. `exerciseCount` = số exercise public
  của bài (cùng tập `topics[].exercises` + `standaloneExercises`);
  `attempted` = số exercise trong tập đó có ít nhất một attempt đã submit của user.
- Mọi trường của activity đọc từ cùng một snapshot (REPEATABLE READ).
- Màn đơn vị học (Pha B) không đọc `sections`: số bài tập và số đã làm của từng đơn vị lấy từ
  `topics[].exercises` / `standaloneExercises` (`latestAttempt !== null` = đã làm), tiến độ từ
  `topics[].progress`; số từ của đơn vị Từ vựng từ `words[].topicId` của `GET /learning/lessons/:id`.
  `sections` giữ nguyên để không đổi hành vi cho client cũ (`grammar.topicCount` vẫn không đếm `key_text`).

Path `data` (Q18, chỉ đọc, không ghi DB): `{ nextStep, goal, levels, nextLesson }`.
- `nextStep ∈ set_goal | content_unavailable | generate_plan | ready`, cùng giá trị
  `GET /onboarding/status`.
- `goal`: `{ targetLevelCode, targetBand, learningPurpose } | null`; `targetLevelCode` là code
  của cấp mục tiêu kể cả khi cấp đó không còn published; `targetBand` có thể `null`.
- `levels`: Level published, chưa xoá và có ít nhất một bài ready (Q503: cấp rỗng bị ẩn, tự hiện lại khi
  có bài đầu tiên): `[{ id, code, name, orderIndex, lessonCount, completedCount, lessons: [{ id,
  title, slug, position, state, completionPercent }] }]`. Chỉ Lesson ready; không trả
  `coverImageId`, không có XP. `position` = 1..N theo `[orderIndex ASC, id ASC]` của bài ready;
  `completionPercent` lấy từ Progress, chưa có row là `0`.
- Mở khoá: bài `position = 1`, hoặc bài ready liền trước có Progress `done`, hoặc chính bài đó
  đã có row Progress (mọi status). `state`: `done` (Progress `done`); `current` (tối đa 1 bài
  mỗi cấp: bài mở có Progress `learning` với `lastActivityAt` mới nhất, null xếp cuối, hoà thì
  `position` nhỏ hơn; không có thì bài mở đầu tiên chưa `done`); `available` (mở, chưa `done`,
  không phải current); `locked` (còn lại).
- `nextLesson`: `{ lessonId, title, slug, levelCode, position } | null`: bài `learning` có
  `lastActivityAt` mới nhất trên mọi cấp; không có thì `current` của cấp mục tiêu; cấp mục tiêu
  xong hết hoặc rỗng thì `current` của cấp đầu tiên có `orderIndex` lớn hơn cấp mục tiêu **và
  có `current`**; cũng áp dụng khi cấp mục tiêu không còn published; không có thì `null`. Chưa có goal thì chỉ xét bước đầu.
- Admin có JWT gọi được như mọi route JWT khác của A.7.

Home `data` (Q13, chỉ đọc, không ghi DB): `{ nextStep, greetingName, dailyGoal, streakDays,
continueLesson, currentCourse }` (`currentCourse` thêm từ C3b-UI2).
- `nextStep`: như Path.
- `greetingName: string | null`: `UserProfile.displayName` đã trim nếu khác rỗng; không có thì
  `User.name` nếu hợp lệ theo luật `displayName` (trim, 1–50 ký tự, không ký tự control hay bidi
  override); không có thì `null` (frontend hiện "Chào bạn").
- Timezone: `UserProfile.timezone` nếu là IANA hợp lệ; không có profile, giá trị không hợp lệ,
  hoặc hợp lệ với ICU của Node nhưng PostgreSQL không nhận (ví dụ `US/Pacific-New`, PostgreSQL
  báo SQLSTATE `22023`) thì dùng `Asia/Ho_Chi_Minh`; trường hợp PostgreSQL không nhận, server
  ghi log `warn` kèm `userId` và timezone rồi tính lại cả `minutesToday` lẫn `streakDays`.
  "Hôm nay" là ngày lịch theo timezone này; đầu ngày là 00:00 local đổi sang UTC theo luật của
  timezone (đúng cả ngày đổi giờ DST).
- `dailyGoal`: `{ targetMinutes, minutesToday } | null`, `null` khi không có goal active.
  `targetMinutes` = `UserGoal.dailyMinutes`. `minutesToday` = `min(floor(tổng durationSeconds /
  60), 1440)` của các attempt của chính learner có `submittedAt` từ đầu ngày hôm nay tới thời
  điểm request và `durationSeconds` khác `null`; không cap theo `targetMinutes`.
- `streakDays`: số ngày local liên tiếp của chuỗi gần nhất. Ngày học là ngày local có ít nhất
  một LearningEvent `lesson_completed`, `topic_completed` hoặc `exercise_submitted` (không tính
  `lesson_started`, `topic_started`, `word_saved`) xảy ra không muộn hơn thời điểm request.
  Chuỗi kết thúc hôm nay hoặc hôm qua vẫn được giữ (chưa học hôm nay chưa làm mất chuỗi); kết
  thúc trước hôm qua thì `0`. Độ dài không giới hạn.
- Ngày local của lịch sử tính theo timezone hiện tại lúc request: đổi timezone sẽ tính lại mọi
  ngày cũ (cả `minutesToday` lẫn `streakDays`) theo timezone mới.
- `continueLesson`: `nextLesson` của Path cộng `completionPercent` của bài đó trên Path
  (`{ lessonId, title, slug, levelCode, position, completionPercent } | null`). Từ C3b-UI2
  (ADR-009 §4): khi khoá đang học (luật Q-C4, như `GET /learning/courses`) **không phải**
  `topic`, `continueLesson` là `null` (bài của khoá đó có thể không có Level, nên không điền
  được `levelCode`); bài tiếp theo nằm ở `currentCourse.nextLesson`. Khoá đang học là `topic`:
  cùng luật chọn của Path nhưng **chỉ trong bài thuộc unit của chính khoá đó** (GĐ5 M2.12c), nên
  có thể khác `nextLesson` của Path khi người học có bài `learning` ở một khoá topic khác (từ C4
  mọi bài đều có unit). Không có khoá nào published: `continueLesson` giữ nguyên như Path.
- `currentCourse` (C3b-UI2, field tuỳ chọn, chỉ thêm): `{ code, title, kind, progress:
  { completedLessons, totalLessons }, nextLesson } | null`, `null` khi không có khoá published
  nào là khoá đang học. `progress` đếm như `GET /learning/courses/:code`. `nextLesson`:
  `{ lessonId, title, slug, position, completionPercent } | null`:
  - khoá `topic`: cùng bài với `continueLesson` (`null` khi `continueLesson` là `null`),
    `position` bằng `continueLesson.position`: từ GĐ5 M2.12c là vị trí trong unit của khoá (như
    `GET /learning/courses/:code`), có thể khác `position` của Path khi Level có bài của khoá khác;
  - khoá khác: bài `learning` có `lastActivityAt` mới nhất trong khoá; không có thì bài đầu
    tiên chưa xong đang mở (`current`) của lộ trình khoá, rồi tới bài `available` đầu tiên;
    không có thì `null`; `position` đếm trong unit, bắt đầu từ 1.

Khoá ở `start` (Q18): bài chưa có row Progress mà bài ready liền trước chưa `done` (và không
phải bài đầu cấp) trả `409` `error.code = "lesson_locked"`, message `Complete the previous
lesson first.`. Thứ tự lỗi:
1. `400` thiếu `Idempotency-Key` hoặc key sai format (chặn trước mọi thứ);
2. `404` bài không ready;
3. `400` key hết hạn, `201` replay (kết quả cũ), `409` key đã dùng cho request khác;
4. `409 CONFLICT` bài đã được start bằng key khác;
5. `409 lesson_locked`.

`409
lesson_locked` rollback cả transaction: không tạo Progress hay event, plan item giữ `planned`,
key không bị tiêu (gọi lại cùng key sau khi bài trước xong sẽ thành công). `GET
/learning/lessons/:lessonId/activity` trả `state` (cùng giá trị với `GET /learning/path`);
chỉ `POST start` chặn bằng `409 lesson_locked`. `nextAction` vẫn có thể là `start_lesson`
cho bài đang khoá. Topic start, attempt
và complete trên bài chưa start vẫn trả `409` `Lesson must be started first.`.

Answer theo type: `mcq`/`listening_choice` `{ optionId }`; `fill_blank` `{ text }`;
`dictation` `{ text }` (≤ 512 ký tự, xem dưới);
`arrange_sentence` `{ tokenIds: [] }`; `matching` `{ moves: [{ leftId, rightId }] }` (1–50 lượt,
xem dưới); `speaking_repeat` `{ done: true }` (xem dưới). Lỗi: `404` content không
public; `409` cùng key khác request; `409 lesson_locked` start bài đang khoá; `422` shape sai;
`503` timeout.

`speaking_repeat` (Q531): học viên nghe câu mẫu (`media`), ghi âm và tự nghe lại trên máy. Bản ghi
**không bao giờ gửi lên server**; body chỉ báo đã làm: `{ "answer": { "done": true }, "durationSeconds"? }`.
- `done` khác `true`, thiếu hoặc thừa key trong `answer` (ví dụ `audio`) → `400`.
- Response có `isCorrect: null`, `score: null`, không có `correctAnswer` hay `toneMismatch`.
- Bài tính đã làm (`attempted`, `completionPercent`, điều kiện hoàn thành topic/bài) nhưng không vào
  điểm trung bình `progress.score`; không tạo lỗi sai (`GET /learning/mistakes`) hay thẻ ôn tập.
- Client chưa có màn cho dạng này không nộp được attempt, nên bài có nó không hoàn thành được
  (`409`). Player web và mobile đã hỗ trợ (Q533); app mobile bản trước Pha 3 thì
  chưa: cài app mới trước khi xuất bản bài này (runbook §60).

`dictation` (M3.7, R9, Q455): học viên nghe audio rồi gõ lại.
- `inputMode = hanzi`: đúng khi câu gõ trùng một `acceptedTexts` sau NFKC, chữ thường, bỏ mọi
  khoảng trắng và dấu câu (`。！？，` và ASCII). Sai một chữ, thừa hay thiếu chữ là sai.
- `inputMode = pinyin`: so với `answer.pinyin` (một âm tiết cho mỗi chữ Hán của
  `acceptedTexts[0]`). Chấp nhận dấu thanh hoặc số (`0`/`5` là thanh nhẹ, không ghi thanh cũng
  là thanh nhẹ), `v`/`ü`/`u:`, chữ hoa, `'`, khoảng trắng, gạch nối và dấu câu giữa âm tiết;
  chấp nhận biến điệu: 一 thanh 1/2/4 khi đáp án là 1/2/4, 不 thanh 2/4 khi đáp án là 2/4,
  thanh 2 thay cho thanh 3 đứng trước thanh 3. Chữ và số toàn khổ (`ｎｉ３`, `：`) được chuẩn hoá
  NFKC trước. Chữ 儿 ở vị trí 儿化 (đáp án ghi `r` dính liền hoặc `er` thanh nhẹ sau một âm
  tiết): chấp nhận `r` dính liền (`nǎr`, `nar3`, `hui4r`), `r` sau khoảng trắng hoặc `'`
  (`na3 r`, `nǎ'r`, `na r3`) và `er` tách rời (`nǎ er`), bỏ qua thanh của 儿; biến điệu 3-3 nhìn
  qua 儿 tới âm tiết kế tiếp (哪儿有 `na2r you3`). `:` chỉ là ü khi đứng ngay sau chữ `u` (`lu:4`), ở chỗ
  khác là dấu câu, kể cả sau âm tiết đã có thanh (`qu4：`, `bù：`, pinyin tác giả `tā shuō： nǐ hǎo`); `n`/`m`/`ng` có thanh là âm tiết (嗯 `ńg`, `ng2`). Đúng âm mà sai thanh vẫn **sai** (`isCorrect:
  false`, `score: 0`) và response có thêm `toneMismatch: true` (lưu ở `detailJson`, lịch sử và
  replay trả lại); sai âm thì không có key này. Gõ chữ Hán ở chế độ pinyin → `400`.
- `text` rỗng sau trim, khác kiểu, thừa key hoặc dài hơn 512 ký tự → `400`.

`matching` (Pha E): `content.pairs` gửi nguyên cho học viên, để client báo đúng/sai từng cặp
ngay khi ghép (Kiểm tra là luyện tập, không phải thi). `moves` là toàn bộ các lượt ghép theo
thứ tự bấm. Server phát lại log:
- `leftId === rightId` thì khoá cặp đó;
- khác nhau thì tính một lần sai;
- `400` khi: khoá thừa, id lạ, lượt chạm cặp đã khoá, lượt sau khi đã khoá hết, quá 50
  lượt, hoặc log kết thúc khi chưa khoá hết.

Kết quả: `isCorrect = (số lần sai = 0)`, `score` 100 hoặc 0. Số lần sai chỉ lưu ở
`LessonExerciseAttempt.detailJson.mistakes`, không có trong response hay `latestAttempt`.

### A.7c Khoá học — học viên (ADR-009 C3a)

Từ C3b-1, bài học có thể không có Level (khoá textbook HSK 2.0). `/learning/path`,
`/learning/home` (trừ `currentCourse.nextLesson`, từ C3b-UI2), `GET /lessons*` và
`GET /learning/lessons` (danh sách) **chỉ trả bài có Level**;
bài không Level ở đó được coi như không public (`404` với `GET /lessons/:id`).

Từ C3b-3, bài không Level **học được** qua các route của A.7 (activity) và `GET
/learning/lessons/:id`, khi bài sẵn sàng theo luật của khoá (bài published có nội dung, unit và
khoá đều published, chưa xoá); khoá, unit hoặc bài còn nháp → `404` như mọi bài không public:
- Mở khoá theo **khoá của bài** (cùng luật `state` của `GET /learning/courses/:code`): `POST start`
  bài đang khoá trả `409 lesson_locked` (cùng mã, message, thứ tự lỗi như bài có Level); `position`
  và `state` của activity đọc từ lộ trình khoá, `position` đếm trong unit.
- `level` (activity, `GET /learning/lessons/:id`) và `lesson.levelId` (activity) là `null`; thêm
  `course: { code, title }` và `unit: { orderIndex, title, gradeNumber | null, volume | null }`.
  Hai field này **chỉ có** ở bài không Level: response của bài có Level giữ nguyên từng field.
- `/progress/lessons` và `/progress/lessons/:id` trả cả Progress của bài không Level.
- `keyTextVisible = false` (Q363): topic `key_text` của khoá bị ẩn khỏi mọi route trên. Bài chỉ có
  topic đó thì không sẵn sàng: `404` và rời lộ trình khoá (`units[].lessons`, `progress`).
- `start` và `complete` bài thuộc một unit cập nhật `CourseEnrollment.lastActivityAt` của khoá đó
  khi người học có enrollment `active`; không tạo enrollment, không đổi `isCurrent` (Q-C6).
- Ôn tập: không có thẻ nào sinh khi hoàn thành bài; thẻ chỉ sinh khi lưu từ (A.7b), không lọc theo
  Level, nên từ của bài textbook vào kho ôn chung (ADR-009 §4).

JWT bắt buộc (`401` khi thiếu). Envelope §1. `GET` có header `Cache-Control: no-store` và **không
ghi DB**. Khoá "public" = `published`, chưa xoá. Khoá không public hoặc không tồn tại → `404`
`{ code: "NOT_FOUND", message: "Course not found." }` ở mọi route dưới. Rate limit mỗi user:
đọc 60/phút, ghi 20/phút, mọi môi trường. Các route chỉ đọc/ghi enrollment của chính người gọi;
không route nào đụng `Progress`.

| Method | Path | Body | Thành công |
| --- | --- | --- | --- |
| `GET` | `/learning/courses` | — | `200` `{ courses: CourseSummary[] }`, sắp theo `Course.orderIndex` |
| `GET` | `/learning/courses/:code` | — | `200` `CourseSummary & { units: Unit[] }` |
| `POST` | `/learning/courses/:code/enrollment` | — | `200` `Enrollment`; idempotent |
| `DELETE` | `/learning/courses/:code/enrollment` | — | `204`, không body; idempotent |
| `PUT` | `/learning/current-course` | `{ courseCode: string (1..64) }` | `200` `Enrollment`; body sai → `400` |

`CourseSummary`: `{ code, kind (topic|textbook|specialty), curriculumVersion | null, title,
description | null, enrolled, isCurrent, progress: { completedLessons, totalLessons } }`.
- `enrolled`: có enrollment `status = active`.
- `isCurrent`: khoá đang học (Q-C4): enrollment `active` có `isCurrent = true` của khoá public;
  không có thì khoá mặc định `HSK3_TOPIC` nếu public, chỉ tính khi đọc. Đúng một khoá trong danh
  sách có `isCurrent: true`, hoặc không khoá nào nếu `HSK3_TOPIC` không public.
- `progress`: chỉ đếm bài sẵn sàng (readiness như `/learning/path`) thuộc unit public của khoá;
  `completedLessons` = bài có `Progress.status = done`.

`Unit`: `{ orderIndex, title, gradeNumber | null, volume (upper|lower) | null, levelCode | null,
lessons: [{ id, title, slug, position, state, completionPercent }] }`. Chỉ unit public, sắp theo
`orderIndex`; bài sắp theo `orderIndex`, `id`; `position` bắt đầu lại từ 1 trong mỗi unit.
`state ∈ done | current | available | locked`, cùng luật Q18 của `/learning/path`, phạm vi theo
`kind` (TL 23/11):
- `topic`: mỗi unit mở riêng, bài đầu mỗi unit mở; unit không có bài sẵn sàng không được trả (Q503); cho `HSK3_TOPIC` trạng thái trùng
  `GET /learning/path`.
- `textbook`, `specialty`: nối tiếp trong cả khoá theo (`unit.orderIndex`, `lesson.orderIndex`);
  chỉ bài đầu của khoá mở sẵn.
- Mọi `kind`: bài có `Progress` luôn vào được.

`Enrollment`: `{ courseCode, status (active|left), isCurrent, enrolledAt, leftAt | null }`
(`isCurrent` là cờ đã lưu của dòng này).
- `POST …/enrollment`: chưa có → tạo `active`; đang `left` → `active`, `leftAt = null`; đã
  `active` → không đổi. Không đổi `isCurrent` (Q-C6); `enrolledAt` giữ nguyên.
- `DELETE …/enrollment`: enrollment `active` → `status = left`, `leftAt = now`, `isCurrent = false`;
  không xoá dòng, giữ tiến độ (Q-C5). Chưa theo hoặc đã `left` → `204`, không đổi gì.
- `PUT /learning/current-course`: tắt `isCurrent` cũ và bật khoá được chọn (tạo hoặc kích hoạt
  lại enrollment) trong một transaction khoá dòng `User`, nên request song song của cùng user
  không tạo hai dòng `isCurrent`.

### A.7b Ôn tập SRS — học viên (M3.2)

Envelope §1, `JwtAuthGuard`; mọi response có `Cache-Control: no-store`. Không response nào
chứa `userId`; mỗi route chỉ đọc/ghi dữ liệu của chính người gọi.

| Method | Path | Header / Query / Body | `data` | Thành công | Throttle (cố định ở mọi môi trường) |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/review/queue` | `limit?` số nguyên 1–50, mặc định 20 | `ReviewQueue` | `200` | 60/phút/user (`reviewQueueReadLimit`) |
| `GET` | `/review/overview` | — | `ReviewOverview` | `200` | 60/phút/user (`reviewQueueReadLimit`) |
| `GET` | `/review/preferences` | — | `ReviewPreferences` | `200` | 60/phút/user (`reviewQueueReadLimit`) |
| `PUT` | `/review/preferences` | body `{ dailyCardLimit: 10\|20\|30, levelCodes: string[] }` | `ReviewPreferences` | `200` | 20/phút/user (`reviewSessionWriteLimit`) |
| `POST` | `/review/sessions` | `Idempotency-Key` bắt buộc; body `{ limit?: 1–50, mặc định 20; retrySessionId?: int > 0 }` | `{ created, session }` | `201` tạo mới; `200` replay key hoặc trả phiên đang chạy | 20/phút/user (`reviewSessionWriteLimit`) |
| `GET` | `/review/sessions/current` | — | `{ session, items }` | `200` | 60/phút/user (`reviewQueueReadLimit`) |
| `POST` | `/review/sessions/:sessionId/reviews` | `Idempotency-Key` bắt buộc; body `{ cardId: int > 0, grade: again\|hard\|good\|easy, durationMs?: int 0–600000 }` | `ReviewGradeResult` | `201` (cả replay) | 120/phút/user (`reviewGradeLimit`) |
| `POST` | `/review/sessions/:sessionId/complete` | — (tự idempotent) | `{ session, summary }` | `200` | 20/phút/user (`reviewSessionWriteLimit`) |

Thẻ còn hiệu lực = `ReviewCard` của chính người gọi, `state <> suspended`, từ khớp
`PUBLIC_WORD_WHERE` (Q255: `published`, chưa soft-delete, `isPure = true`, có ít nhất một
`WordMeaning`; cùng điều kiện với lưu từ và trang chi tiết từ), và người gọi vẫn còn lưu từ
(`UserWord`). Thẻ đến hạn (Q252) = thẻ còn hiệu lực có `dueAt ≤ now`. Sắp `dueAt` tăng dần rồi `id`. Route chỉ đọc.
Từ M3.3c, hàng đợi, phiên `due` và các số đến hạn của overview chỉ gồm thẻ của cấp trong
`levelCodes` (Q281, xem "Cài đặt ôn tập" dưới đây); `levelCodes` rỗng là mọi cấp.
`items` bị cắt ở `min(limit, dailyCardLimit − đã chấm hôm nay)` (Q282).
`limit` ngoài 1–50 hoặc không phải số nguyên → `400 REQUEST_VALIDATION_FAILED`.

```json
{ "dueCount": 3, "dailyLimitReached": false,
  "items": [{ "cardId": 7, "state": "new", "dueAt": "2026-11-12T08:00:00.000Z",
    "word": { "id": 12, "hanzi": "学习", "traditional": null, "pinyin": "xué xí", "pinyinTone": null,
      "example": null, "meanings": [{ "order": 1, "en": "to study", "vi": null, "partOfSpeech": null, "usage": null, "note": null }],
      "levels": [], "sources": [], "audio": { "mediaId": 31, "mimeType": "audio/mpeg", "duration": 2 } },
    "preview": {
      "again": { "state": "learning", "dueAt": "…", "intervalDays": 0 },
      "hard":  { "state": "learning", "dueAt": "…", "intervalDays": 0 },
      "good":  { "state": "learning", "dueAt": "…", "intervalDays": 0 },
      "easy":  { "state": "review",   "dueAt": "…", "intervalDays": 4 } } }] }
```

- `dueCount` đếm mọi thẻ đến hạn của các cấp đã chọn, không bị `limit` hay trần ngày cắt.
- `dailyLimitReached` (Q282): `true` khi trần ngày đã hết; khi đó `items` rỗng.
- `word` là tập con của `GET /dictionary/words/:id`: các trường đến `sources` cùng `audio` (Q364, thay Q306 về audio), không có `examples`, `related`. `audio` = `{ mediaId, mimeType, duration }` khi Word có media audio ready, ngược lại `null`; phiên ôn (`/review/sessions…`) trả cùng shape.
- `preview.<grade>` (R4) là kết quả `schedule(card, grade, now, sm2-v1)` với cùng một `now`
  cho cả request; client không tự tính lịch.

**Cài đặt ôn tập (M3.3c, Q279–Q282).** Bảng `ReviewPreference` (một dòng mỗi người dùng).
- `GET /review/preferences` trả `{ dailyCardLimit, levelCodes, levels }`. Chưa có dòng → mặc định
  `dailyCardLimit = 20`, `levelCodes = []`, không tạo dòng. `levels` = mọi Level `published`,
  chưa soft-delete, theo `orderIndex` (`{ code, name }`), là các lựa chọn của bộ lọc cấp.
- `PUT /review/preferences` upsert, trả cùng shape. `dailyCardLimit` chỉ nhận `10`, `20`, `30`;
  `levelCodes` tối đa 1 phần tử (Q285), mỗi code phải là Level `published` và chưa
  soft-delete. Sai kiểu, quá 1 phần tử, trùng, thừa field → `400 REQUEST_VALIDATION_FAILED`; code lạ hoặc Level
  không public → `400 BAD_REQUEST`. Không đổi dòng đã lưu khi lỗi.
- Lọc cấp (Q281): thẻ còn hiệu lực có từ thuộc (`WordLevel`) ít nhất một Level `published`,
  chưa soft-delete, có `code` trong `levelCodes`. Áp cho `GET /review/queue`, phiên `due` và
  `dueToday`/`upcoming` của overview; không áp cho phiên ôn lại, lượt chấm, `calendar`,
  `retention7d`, `recentSessions`.
- Trần ngày (Q282): "đã chấm hôm nay" = số `cardId` khác nhau có `ReviewEvent` của người gọi với
  `reviewedAt ≥` 00:00 hôm nay theo `UserProfile.timezone` (thiếu/không hợp lệ thì
  `Asia/Ho_Chi_Minh`), tính mọi phiên. Còn lại = `max(0, dailyCardLimit − đã chấm)`. Trần chỉ
  chặn hàng đợi và phiên `due`; phiên ôn lại `retrySessionId` (Q278) không bị chặn.

```json
{ "dailyCardLimit": 20, "levelCodes": ["HSK3"],
  "levels": [{ "code": "HSK1", "name": "HSK 1" }, { "code": "HSK3", "name": "HSK 3" }] }
```

**Tổng quan ôn tập (M3.3b, Q268).** `GET /review/overview` — chỉ đọc, một snapshot
`REPEATABLE READ`. Ngày tính theo `UserProfile.timezone` của người gọi (cùng nguồn với Trang chủ);
thiếu hoặc không hợp lệ thì dùng `Asia/Ho_Chi_Minh`. "Đầu ngày D" = 00:00 giờ địa phương ngày D,
đổi sang UTC theo luật của timezone (ngày đổi giờ giữ đúng độ dài thật).

- `timezone` (M3.3c, Q276): IANA timezone dùng cho mọi ngày ở đây; client format ngày
  (`calendar`, `recentSessions.completedAt`) theo timezone này, không theo trình duyệt.
- `dueToday`: thẻ còn hiệu lực có `dueAt <` đầu ngày mai (gồm cả thẻ quá hạn).
- `upcoming.daysN` (N = 3, 7, 14, cộng dồn): thẻ còn hiệu lực có đầu ngày mai `≤ dueAt <` đầu
  ngày (mai + N); không gồm thẻ đã tính trong `dueToday`.
- `retention7d`: `round(lượt khác again / tổng lượt × 100)` trên `ReviewEvent` của thẻ thuộc người
  gọi có `now − 7×24 giờ < reviewedAt ≤ now`; `null` khi không có lượt nào.
- `calendar`: mọi ngày của tháng hiện tại (theo timezone), tăng dần, `reviewed` = số
  `ReviewEvent` của người gọi trong ngày địa phương đó.
- `recentSessions`: tối đa 5 phiên `completed` có `completedAt ≥ now − 30 ngày`, mới nhất trước
  (rồi `sessionId` giảm dần); `retentionPercent` lấy từ summary lúc complete (Q254), `null` nếu
  phiên không có lượt chấm.

```json
{ "timezone": "Asia/Ho_Chi_Minh", "dueToday": 12, "upcoming": { "days3": 4, "days7": 9, "days14": 15 }, "retention7d": 87,
  "calendar": [{ "date": "2026-11-01", "reviewed": 0 }, { "date": "2026-11-02", "reviewed": 18 }],
  "recentSessions": [{ "sessionId": 41, "completedAt": "2026-11-12T08:12:00.000Z",
    "reviewedCount": 20, "retentionPercent": 85 }] }
```

**Phiên ôn (Q253/Q254).** Thẻ thuộc phiên = id nằm trong snapshot `summary.cardIds` lúc tạo
(không trả ra API). Mỗi người dùng có tối đa một phiên `in_progress`. `session` =
`{ sessionId, status, plannedCount, reviewedCount, startedAt, expiresAt }`; `expiresAt` là
`null` khi phiên đã đóng.

Hết hạn (Q253): phiên `in_progress` hết hạn khi `now ≥ (lúc chấm cuối của phiên, chưa chấm thì
startedAt) + 24 giờ`. Chỉ route ghi lưu `abandoned` (lười, lúc gặp); route đọc coi phiên đã hết
hạn là không còn, không ghi DB.

`POST /review/sessions` — trong khoá `User FOR UPDATE`, theo thứ tự:
1. Key đã tạo phiên → trả phiên đó, `created: false`, `200` (phiên đó đang `in_progress` mà đã
   hết hạn thì lưu `abandoned` trước khi trả); cùng key mà `limit` hoặc `retrySessionId` khác
   → `409 CONFLICT`.
1b. Có `retrySessionId` (Q278): phiên đó không có hoặc của người khác → `404
   REVIEW_SESSION_NOT_FOUND`; chưa `completed` → `409 REVIEW_SESSION_NOT_ACTIVE`.
2. Phiên `in_progress` đã hết hạn → lưu `abandoned`.
3. Phiên `in_progress` còn hạn → trả phiên đó, `created: false`, `200`.
4. Phiên `due` (không có `retrySessionId`): trần ngày đã hết (Q282) → `409
   REVIEW_DAILY_LIMIT_REACHED`. Không còn thẻ đến hạn (sau lọc cấp) → `409 REVIEW_NOTHING_DUE`
   (phần `abandoned` ở bước 2 vẫn được lưu).
5. Tạo phiên `mode = due` từ tối đa `min(limit, còn lại hôm nay)` thẻ đến hạn đầu tiên (thứ tự
   của hàng đợi), `plannedCount` = số thẻ đó, `201`, `created: true`.
6. Phiên ôn lại (Q278, `retrySessionId`): thẻ = các `cardId` khác nhau có `ReviewEvent`
   `grade = again` của phiên nguồn (đọc trên server, theo thứ tự lượt chấm), còn hiệu lực, bất
   kể `dueAt`, không lọc cấp, không bị trần ngày chặn. Không có thẻ nào → `409
   REVIEW_NOTHING_DUE`. Có thì tạo phiên `mode = retry`, `201`, `created: true`; `limit` không
   cắt bộ thẻ này. Client chỉ hiện nút "Ôn lại thẻ chưa nhớ" khi `summary.again > 0`.

```json
{ "created": true,
  "session": { "sessionId": 41, "status": "in_progress", "plannedCount": 3, "reviewedCount": 0,
    "startedAt": "2026-11-12T08:00:00.000Z", "expiresAt": "2026-11-13T08:00:00.000Z" } }
```

`GET /review/sessions/current` — chỉ đọc. Không có phiên `in_progress` còn hạn → `404
REVIEW_SESSION_NOT_FOUND`. `items` là thẻ thuộc phiên chưa chấm, theo thứ tự trong snapshot,
cùng shape item của `GET /review/queue` (`preview` tính bằng `now` của request). Thẻ thuộc phiên
nhưng không còn hiệu lực (bỏ lưu, từ không còn khớp `PUBLIC_WORD_WHERE`, bị `suspended`) không
có trong `items`; vì vậy `items` có thể ít hơn `plannedCount − reviewedCount`.

`POST /review/sessions/:sessionId/reviews` — một transaction, khoá `ReviewSession FOR UPDATE`
rồi `ReviewCard FOR UPDATE`. Phiên không có hoặc của người khác → `404
REVIEW_SESSION_NOT_FOUND`. Trong khoá, theo thứ tự:
1. Đã có lượt chấm của phiên với cùng key: cùng `cardId`, `grade`, `durationMs` → trả kết quả
   cũ (`cardId`, `grade`, `next` của lượt đã ghi; `session` là số đếm hiện tại), `replayed: true`,
   `201`, không ghi gì; khác payload → `409 CONFLICT`.
2. Phiên không còn `in_progress` → `409 REVIEW_SESSION_NOT_ACTIVE`.
3. Phiên hết hạn → lưu `abandoned`, `409 REVIEW_SESSION_EXPIRED`.
4. `cardId` không thuộc phiên → `409 REVIEW_CARD_NOT_IN_SESSION`.
5. Thẻ đã được chấm trong phiên → `409 REVIEW_CARD_ALREADY_REVIEWED`. Key đã dùng cho thẻ này ở
   phiên khác → `409 CONFLICT`.
6. Thẻ không còn hiệu lực → `409 REVIEW_CARD_UNAVAILABLE`.
7. `next = schedule(card, grade, now, sm2-v1)`: cập nhật thẻ (kể cả `schedulerVersion =
   sm2-v1`), ghi một `ReviewEvent` (`source = flashcard`, trạng thái trước/sau, key,
   `durationMs`), tăng `reviewedCount`. Không ghi XP hay `LearningEvent`; `ReviewEvent` không
   bao giờ bị sửa hay xoá.

```json
{ "replayed": false, "cardId": 7, "grade": "good",
  "next": { "state": "learning", "dueAt": "2026-11-12T08:10:00.000Z", "intervalDays": 0 },
  "session": { "reviewedCount": 1, "plannedCount": 3 } }
```

`POST /review/sessions/:sessionId/complete` — khoá phiên `FOR UPDATE`. Phiên `in_progress` (kể
cả đã hết hạn) → `completed`, ghi kết quả vào `summary` (giữ `cardIds`). Phiên đã `completed` →
trả lại đúng summary cũ, `200`. Phiên `abandoned` → `409 REVIEW_SESSION_NOT_ACTIVE`. Đếm từ
`ReviewEvent` của phiên: `remembered` = số lượt khác `again`, `forgot` = số lượt `again`,
`retentionPercent = round(remembered / reviewedCount × 100)` hoặc `null` khi chưa chấm.

```json
{ "session": { "sessionId": 41, "status": "completed", "plannedCount": 3, "reviewedCount": 3,
    "startedAt": "2026-11-12T08:00:00.000Z", "expiresAt": null },
  "summary": { "again": 1, "hard": 0, "good": 1, "easy": 1, "remembered": 2, "forgot": 1,
    "retentionPercent": 67, "totalDurationMs": 6000 } }
```

Mã lỗi:

| HTTP | `error.code` | Route |
| --- | --- | --- |
| `400` | `REQUEST_VALIDATION_FAILED` / `BAD_REQUEST` | body/query sai; `Idempotency-Key` thiếu hoặc sai dạng (8–128 ký tự `A-Za-z0-9._:-`) |
| `401` | `UNAUTHORIZED` | thiếu/sai token |
| `404` | `REVIEW_SESSION_NOT_FOUND` | current, reviews, complete |
| `409` | `CONFLICT` | create, reviews: key dùng lại với yêu cầu khác (cùng mã với lưu từ) |
| `400` | `BAD_REQUEST` | `PUT /review/preferences`: `levelCodes` có code không phải Level public |
| `404` | `REVIEW_SESSION_NOT_FOUND` | create với `retrySessionId` không thuộc người gọi |
| `409` | `REVIEW_NOTHING_DUE` | create |
| `409` | `REVIEW_DAILY_LIMIT_REACHED` | create (phiên `due`) |
| `409` | `REVIEW_SESSION_NOT_ACTIVE` | reviews, complete; create khi `retrySessionId` chưa `completed` |
| `409` | `REVIEW_SESSION_EXPIRED` | reviews |
| `409` | `REVIEW_CARD_NOT_IN_SESSION` | reviews |
| `409` | `REVIEW_CARD_ALREADY_REVIEWED` | reviews |
| `409` | `REVIEW_CARD_UNAVAILABLE` | reviews |
| `429` | `TOO_MANY_REQUESTS` | mọi route, theo bảng throttle |

### A.7d Sổ lỗi sai — học viên (M3.6)

Envelope §1, `JwtAuthGuard`, `Cache-Control: no-store`. Hai route **chỉ đọc**: không ghi
dòng nào, không sửa hay xoá attempt (R8, ADR-001); "đã sửa" được suy ra mỗi lần đọc. Chỉ
đọc attempt của chính người gọi. Không nằm trong allowlist consent (A.3b): người học
`blocked` nhận `403 CONSENT_REQUIRED` như các route học khác.

| Method | Path | Query | `data` | Thành công | Throttle (cố định ở mọi môi trường) |
| --- | --- | --- | --- | --- | --- |
| `GET` | `/learning/mistakes` | `page?` (mặc định 1), `limit?` 1–50 (mặc định 20), `source?` `lesson\|exam`, `status?` `open\|fixed\|all` (mặc định `open`), `lessonId?` số nguyên 1–2147483647, `levelCode?` `HSK1`…`HSK6`, `HSK7_9` | `MistakeItem[]`, `meta.pagination` | `200` | 60/phút/user (`mistakesReadLimit`) |
| `GET` | `/learning/mistakes/summary` | `source?`, `status?` như trên | `MistakeSummary` | `200` | 60/phút/user (`mistakesReadLimit`) |

**Câu sai của bài tập bài học (Pha 1a).** Một mục là một `LessonExercise`: mỗi
`LessonExerciseAttempt` chấm cả bài tập, không có id cho từng ý. Mục vào sổ khi người gọi
có ít nhất một attempt đã nộp với `isCorrect = false` (Q453). Chỉ hiện bài tập còn công
khai: `PUBLIC_LESSON_EXERCISE_WHERE` và bài học sẵn sàng theo `buildAnyLessonReadyWhere()`
(có hoặc không có Level); bài tập hay bài học bị bỏ xuất bản, lưu trữ hoặc xoá mềm thì mục
biến mất, lịch sử attempt giữ nguyên. Bài có loại hiện tại là `speaking_repeat` cũng không hiện:
bài đổi sang loại này không còn được chấm nên lỗi cũ không bao giờ sửa được (Q531).

- `wrongCount`: số attempt sai. `lastWrongAt`: `submittedAt` của attempt sai mới nhất (theo
  `attemptNumber`).
- `fixed` (R8, Q454): attempt đúng mới nhất có `attemptNumber` lớn hơn attempt sai mới nhất.
  Đúng rồi sai lại thì mục mở lại. Lần làm lại chấm theo phiên bản bài tập hiện tại, nên sai
  ở bản cũ rồi đúng ở bản đã sửa vẫn tính là đã sửa.
- `status=open` (mặc định) chỉ trả mục chưa sửa, `fixed` chỉ mục đã sửa, `all` cả hai.
- `levelCode`: `Level.code` của bài học, nếu bài không có Level thì của đơn vị khoá học
  (`CourseUnit.levelId`); không có cả hai thì `null`. Lọc `levelCode` bỏ qua mục `null`.
- `lessonId` không tồn tại hoặc không công khai → danh sách rỗng, không `404`.
- `preview` là `prompt` công khai của bài tập. Không trả `content`, `answer` hay bất kỳ phần
  nào của đáp án (thứ tự token của `arrange_sentence`, cặp của `matching` cũng không).
- `ai.attemptId` là attempt sai mới nhất, dùng làm `context: { type: "exercise_attempt",
  attemptId }` của `POST /ai/chat` (A.14).
- Thứ tự: `wrongCount` giảm dần, `lastWrongAt` giảm dần, `source`, rồi `id` tăng dần. Thứ tự
  không phụ thuộc trang nên phân trang ổn định khi dữ liệu không đổi.

**Câu sai của đề thi (Pha 1b, Q453, Q454).** Một mục là một câu hỏi theo `questionId` trong
bản chụp đề (`ExamAttemptSnapshot.payload`), gộp qua mọi lượt thi **đã chấm** của người gọi
(lượt có `Result`: `submitted`, hoặc `timed_out` đã mở trang kết quả; route không chấm lười
và không ghi). Lần trả lời sai = `Result.detailJson.questions[].isCorrect = false` **và** có
`ExamAnswer` với `answer` khác `null`; câu bỏ trống không vào sổ và không tính là đã sửa
(Q453). Thứ tự các lần trả lời theo `ExamAttempt.submittedAt` rồi id lượt thi.

- `fixed` (phương án A): lần trả lời đúng mới nhất của cùng `questionId` ở một lượt thi sau
  lần sai mới nhất. Không xét `questionVersion`: câu được sửa sau đó vẫn là cùng một câu.
- `type`, `skill`, `preview` (= `content` của câu), `levelCode`, `test` (`{ id, title }`)
  lấy từ bản chụp của lần sai mới nhất, không bao giờ từ `Question` hiện tại; không trả
  `answers`, `correctAnswer` hay `explanation`. Câu thi không có `lesson` (`null`), và lọc
  `lessonId` bỏ qua mọi câu thi.
- `ai` = `{ attemptId: <ExamAttempt.id>, questionKey }` của lần sai mới nhất, dùng làm
  `context: { type: "exam_question", attemptId, questionKey }` của `POST /ai/chat` và để mở
  `GET /exam/attempts/:attemptId/review` (A.9d). Câu thi chỉ xem lại, không làm lại (Q454).

```json
{ "source": "lesson", "id": 42, "type": "fill_blank", "skill": null,
  "preview": "我昨天在＿＿买了一件衣服。", "wrongCount": 3,
  "lastWrongAt": "2026-10-18T08:00:00.000Z", "fixed": false, "levelCode": "HSK3",
  "lesson": { "id": 7, "title": "Mua sắm", "orderIndex": 4 }, "test": null,
  "ai": { "attemptId": 913, "questionKey": null } }
```

`MistakeSummary` đếm đúng tập mà `GET /learning/mistakes` trả với cùng `source` và `status`
(cho chip lọc và bộ đếm):

```json
{ "total": 5,
  "lessons": [{ "id": 7, "title": "Mua sắm", "orderIndex": 4, "count": 3 }],
  "levels": [{ "levelCode": "HSK3", "count": 5 }] }
```

`lessons` sắp theo `orderIndex` rồi `id`; `levels` theo thứ tự cấp. Mục không có cấp có
trong `total` và `lessons` nhưng không có trong `levels`; câu thi có trong `total` và
`levels`, không có trong `lessons`.

Mã lỗi:

| HTTP | `error.code` | Khi nào |
| --- | --- | --- |
| `400` | `REQUEST_VALIDATION_FAILED` | query sai (`limit` > 50, `status`/`source`/`levelCode` lạ, `page`/`lessonId` không phải số nguyên dương) hoặc query không khai báo |
| `401` | `UNAUTHORIZED` | thiếu/sai token |
| `403` | `CONSENT_REQUIRED` | người học `blocked` (A.3b) |
| `429` | `TOO_MANY_REQUESTS` | quá 60/phút/user |

### A.8 Admin CMS — Lesson / Topic (admin)

Envelope §1 (list có `meta.pagination`). Mọi `POST` trả `201` kể cả `idempotent = true`.
State machine: draft revision → review (`approved | changes_requested | rejected`) → publish
revision đã approved mới nhất → archive. Revision/review/audit append-only.

| Method | Path | Query/Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/lessons` | `levelId?`, `courseId?`, `courseUnitId?`, `status?`, `search?` (1–200), `page`, `limit` | `[{ …LessonAdmin, latestRevision }]` + `meta` |
| `GET` | `/admin/cms/lessons/:lessonId` | — | `{ lesson, revisions, topics }` |
| `POST` | `/admin/cms/lessons` | `CreateLesson` | `{ lesson, revision, idempotent: false }` |
| `POST` | `/admin/cms/course-units/:unitId/lessons` | `LessonRevision` (không có `levelId`) | `{ lesson, revision, idempotent: false }` |
| `POST` | `/admin/cms/lessons/:lessonId/revisions` | `LessonRevision` | `{ lesson, revision, idempotent }` |
| `POST` | `/admin/cms/lessons/:lessonId/revisions/:revisionId/reviews` | `{ decision, note? ≤2000 }` | `{ revision, review, idempotent }` |
| `POST` | `/admin/cms/lessons/:lessonId/revisions/:revisionId/publish` | — | `{ lesson, revision, idempotent }` |
| `POST` | `/admin/cms/lessons/:lessonId/archive` | — | `{ lesson, idempotent }` |
| `PUT` | `/admin/cms/lessons/:lessonId/images` | `SetLessonImages` | `{ lesson, wordImages }` |
| `GET` | `/admin/cms/topics/:topicId` | — | `{ topic, revisions }` |
| `POST` | `/admin/cms/topics` | `CreateTopic` | `{ topic, revision, idempotent: false }` |
| `POST` | `/admin/cms/topics/:topicId/revisions` | `TopicRevision` | `{ topic, revision, idempotent }` |
| `POST` | `/admin/cms/topics/:topicId/revisions/:revisionId/reviews` | `{ decision, note? }` | `{ revision, review, idempotent }` |
| `POST` | `/admin/cms/topics/:topicId/revisions/:revisionId/publish` | — | `{ topic, revision, idempotent }` |
| `POST` | `/admin/cms/topics/:topicId/archive` | — | `{ topic, idempotent }` |

Không có `GET /admin/cms/topics` (list).

`LessonRevision`: `title` 1–200 · `description?` ≤2000 · `orderIndex` 1–1 000 000 · `slug`
1–160 kebab-case. `CreateLesson` = `LessonRevision` + `levelId`. Từ ADR-009 C4 (GĐ5 M2.12d,
runbook §44) bài tạo qua `POST /admin/cms/lessons` nằm ngay trong unit `HSK3_TOPIC` của Level đó
(trigger DB; thiếu khoá hay unit thì tạo như `content:course:backfill`), nên response có
`courseUnitId` khác `null`. Body không đổi.
`TopicRevision`: `title` 1–200 · `subtitle?` ≤500 · `type` (`TopicType`) · `content` JSON
≤100 000 byte, depth ≤20 · `orderIndex` · `isPremium`, `isLocked` boolean. `CreateTopic` =
`TopicRevision` + `lessonId`.

`POST /admin/cms/course-units/:unitId/lessons` (ADR-009 C3b-2): `levelId` của bài lấy từ
`unit.levelId` (có thể `null`); body có `levelId` → `400`. Unit không tồn tại hoặc đã xoá →
`404`; khoá của unit đã archive → `409 COURSE_ARCHIVED`; trùng `(courseUnitId, orderIndex)` →
`409 CONTENT_UNIQUE_CONFLICT`. Không có cách dời bài sang unit khác: `LessonRevision` không
nhận `courseUnitId` (`400`). `courseId` lọc bài qua unit của nó.

`LessonAdmin`: `{ id, levelId, courseUnitId, title, description, orderIndex, slug, status, createdById,
updatedById, publishedById, publishedAt, deletedAt, createdAt, updatedAt }`. Từ C4 `courseUnitId`
luôn là số; `levelId` bằng `levelId` của unit (khoá topic có, khoá khác `null`).

`PUT /admin/cms/lessons/:lessonId/images` (Q350): `{ coverImageId?: int|null, wordImages?: [{ wordId, imageId: int|null }] ≤200 }`;
trường bỏ trống thì giữ nguyên, `null` gỡ ảnh. Media phải `type: image`, chưa cách ly, chưa lưu trữ;
`wordId` phải thuộc bài (LessonWord), không lặp. Sai → `400` `LESSON_IMAGE_INVALID`
(`details: { media: [{ mediaId, reason }], wordsNotInLesson }`) hoặc `LESSON_IMAGE_DUPLICATE_WORD`;
bài đã lưu trữ → `409 CONTENT_ARCHIVED`. Ghi AuditLog `lesson.images_updated` kèm trước/sau.
Không qua revision: ảnh là gán tài sản, không phải nội dung có duyệt. `LessonAdmin` có thêm
`coverImageId`; `GET /admin/cms/lessons/:lessonId` có thêm `words: [{ wordId, hanzi, imageId }]`.

`GET /admin/cms/lessons/:lessonId` (M5.1a, B1): `topics` là mọi Topic của bài học (kể cả
archived), sắp xếp `orderIndex` asc rồi `id` asc, KHÔNG có trường `content`; mỗi phần tử kèm
`latestRevision` tóm tắt `{ id, revision, authorId, createdAt, reviews }` với `reviews` tối đa
1 bản mới nhất `{ decision, reviewerId, createdAt }` (không snapshot, không contentHash), hoặc
`null` khi chủ đề chưa có bản sửa. Không phân trang (một bài học có ít chủ đề).

Lỗi: `400` DTO; `403` role; `404` entity; `409` (mã máy trong `error.code`, bảng dưới);
`503` lock timeout. Lock order và hash: ADR-002, overview §3.4.

Mã `409` (M5.1a, B2 — message tiếng Anh giữ nguyên, client map `code` sang câu tiếng Việt):

| `error.code` | `error.message` | Khi nào |
| --- | --- | --- |
| `CONTENT_ARCHIVED` | `Archived content cannot be changed.` / `Archived <Lesson\|Topic> cannot be changed.` | Mutation vào content đã archived |
| `REVISION_NOT_LATEST` | `Only the latest content revision can be used for this action.` / `… can be published.` | Review/publish bản sửa không còn là mới nhất |
| `REVIEW_NOT_APPROVED` | `The latest review decision must approve this revision.` | Publish khi đánh giá mới nhất không phải approved |
| `LESSON_LEVEL_NOT_PUBLISHED` | `Lesson requires a published, non-deleted parent level.` | Publish lesson mà Level chưa published |
| `LESSON_UNIT_NOT_PUBLISHED` | `Lesson requires a published, non-deleted course unit.` | Publish lesson không có Level mà unit chưa published (C3b-2) |
| `LESSON_COURSE_NOT_PUBLISHED` | `Lesson requires a published, non-deleted course.` | Publish lesson không có Level mà khoá chưa published (C3b-2) |
| `LESSON_WORDS_NOT_PUBLISHED` | `Lesson requires every lesson word to be published.` | Publish lesson không có Level mà còn `LessonWord` trỏ tới Word chưa published hoặc đã xoá (M2.13a) |
| `COURSE_ARCHIVED` | `Lessons cannot be added to an archived course.` | Tạo bài trong unit của khoá đã archive (C3b-2) |
| `COURSE_TOPIC_REQUIRED` | `The HSK3_TOPIC course cannot be archived.` | `POST /admin/cms/courses/:courseId/archive` với khoá `HSK3_TOPIC` chưa archive: bài chỉ có `levelId` cần khoá này, nên CMS giữ nó, trả `400` (GĐ5-CLOSE R10) |
| `LESSON_TOPIC_COURSE_ARCHIVED` | `The topic course is archived; a lesson with only a Level has no unit to join.` | `POST /admin/cms/lessons` (bài chỉ có `levelId`) khi khoá `HSK3_TOPIC` đã archive: trigger C4 báo `check_violation` `Lesson_topic_course_live`, trả `409` (GĐ5-CLOSE F9) |
| `LESSON_NO_PUBLISHED_CHILD` | `Lesson requires at least one published Topic or Story.` | Publish lesson chưa có Topic/Story published |
| `CONTENT_UNIQUE_CONFLICT` | `Content conflicts with an existing slug or order.` | Trùng unique (ví dụ slug lesson) |
| `CONTENT_CONSTRAINT_CONFLICT` | `Content violates a database integrity constraint.` | Vi phạm ràng buộc FK/check |
| `CONTENT_CONCURRENT_UPDATE` | `Concurrent content update detected; retry the request.` | Race transaction, retry được |
| `CONTENT_REVISION_INVALID` | `Lesson revision snapshot is invalid.` / `Topic revision snapshot is invalid.` / `Content revision hash is missing.` | Snapshot/hash bản sửa không hợp lệ |

`REVISION_NOT_LATEST`/`REVIEW_NOT_APPROVED` từ `decidePublishAction` dùng chung, nên publish
LessonExercise (A.9) cũng trả hai mã này. M5.1b1 bổ sung mã máy cho mọi `409` riêng của
Exercise ở bảng A.9.

#### Block của `Topic.content`

`Topic.content` là mảng block JSON (không đổi schema DB). Các loại block:

| `type` | Hình dạng | Topic được phép |
| --- | --- | --- |
| `text` | `{ type, value: string, audioMediaId? }` | mọi loại; `audioMediaId` chỉ ở `key_text` (M2.13g) |
| `vocabulary_list` | `{ type, value: string }` | mọi loại |
| `grammar_point` | `{ type, title, formula[], explanation, examples[] }` | chỉ `grammar` |
| `dialogue` | `{ type, lines[], audioMediaId? }` | chỉ `key_text` |

`grammar_point`: `title` 1–120 · `formula` 1–12 chip `{ role: subj|verb|key|mw|other, zh 1–20,
vi 1–40 }` · `explanation` 1–600 · `examples` 1–5 câu `{ hanzi 1–120, pinyin 1–240, vi 1–240,
highlight? }`. `highlight` không có key hoặc `null`; nếu là string thì phải là chuỗi con không rỗng
của `hanzi`. `dialogue`: `lines` 1–40 dòng `{ speaker 1–40, hanzi 1–200, pinyin 1–400, vi 1–400 }`;
`audioMediaId` (M2.13d, tuỳ chọn) là số nguyên 1–2147483647, id Media audio của cả bài khoá; sai kiểu
→ `content[i].audioMediaId`. `text` (M2.13g, Q366): `audioMediaId` cùng luật, là audio của cả đoạn văn,
gắn vào block `text` đầu của đoạn; chỉ hợp lệ trong topic `key_text`, topic loại khác →
`topic_block_unknown_field` tại `content[i].audioMediaId`. Các field khác là string; độ dài tối thiểu tính sau trim, tối đa tính trên chuỗi gốc. Key lạ bị từ chối
ở mọi cấp (block, chip, câu ví dụ, dòng thoại).

CMS kiểm `grammar_point`/`dialogue` và `audioMediaId` của block `text` (M2.13g) khi `POST /admin/cms/topics`, `POST …/topics/:topicId/revisions`
và khi publish (kiểm lại snapshot của bản sửa, chặn cả bản sửa lưu trước khi có luật). Lỗi đầu tiên
→ `422` `error.code = topic_content_invalid`, `error.details.path` (ví dụ
`content[2].formula[0].role`, `content[0].examples[1].highlight`, `content[1].lines[3].speaker`;
block đặt sai loại topic → `content[i].type`). Block khác (`text` ngoài `audioMediaId`, `vocabulary_list`, `image`/`audio`
cũ, loại lạ) và `content` không phải mảng **không** bị module này kiểm (tương thích ngược).
Mã nội bộ của module dùng chung (`backend/src/common/validation/topic-content-blocks.ts`, cũng dùng
cho validator nạp pilot): `topic_block_type_mismatch`, `topic_block_unknown_field`,
`topic_block_field_invalid`, `topic_block_array_size`, `topic_block_highlight_not_in_hanzi`.

`GET /learning/lessons/:lessonId/activity` (A.7) trả `topics[].content` như đã publish, trừ block
`dialogue` (M2.13d): learner không bao giờ nhận `audioMediaId`; mỗi block `dialogue` có
`audio: { mediaId, mimeType, duration }` khi Media là `audio`, `ready`, chưa xoá, ngược lại `null`
(schema `TopicDialogueBlockDto`). Block `text` có `audioMediaId` (M2.13g) được chiếu cùng cách:
bỏ `audioMediaId`, thêm `audio` (object như trên hoặc `null`); block `text` không có key này giữ
nguyên `{ type, value }`. Cùng dạng ở `GET /lessons/:id`, `/learning/lessons/:id`, `GET /topics` và
`/learning/topics`; media của mọi block lấy bằng một truy vấn. File phát qua `GET /media/:mediaId/access`.

### A.8b Admin CMS — Course / CourseUnit (ADR-009 C3b-2)

Guard như A.8 (admin, throttle mặc định toàn cục, không `@Throttle` riêng). Mọi `POST` trả `201`.
PATCH bắt buộc `expectedUpdatedAt` (ISO, lấy từ `updatedAt` vừa đọc); lệch → `409
CONTENT_CONCURRENT_UPDATE`. Publish/archive idempotent (`data.idempotent`); publish một bản đã
archive → `409 CONTENT_ARCHIVED`. Publish khoá không đòi có bài.

| Method | Path | Query/Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/courses` | `kind?`, `status?`, `curriculumVersion?` (`HSK_2_0`\|`HSK_3_0`), `page`, `limit` | `[CourseAdmin]` + `meta` |
| `GET` | `/admin/cms/courses/:courseId` | — | `CourseAdmin & { units: [UnitAdmin] }` |
| `POST` | `/admin/cms/courses` | `{ code, kind, curriculumVersion?, title, description?, orderIndex, keyTextVisible? }` | `CourseAdmin` (`draft`) |
| `PATCH` | `/admin/cms/courses/:courseId` | `{ expectedUpdatedAt, title?, description?, orderIndex?, keyTextVisible? }` | `CourseAdmin` |
| `POST` | `/admin/cms/courses/:courseId/publish` · `/archive` | — | `{ course, idempotent }`; archive khoá `HSK3_TOPIC` → `400 COURSE_TOPIC_REQUIRED` (GĐ5-CLOSE R10) |
| `GET` | `/admin/cms/course-units` | `courseId` (bắt buộc), `page`, `limit` | `[UnitAdmin]` + `meta` |
| `POST` | `/admin/cms/course-units` | `{ courseId, orderIndex, title, gradeNumber?, volume?, levelId? }` | `UnitAdmin` (`draft`) |
| `PATCH` | `/admin/cms/course-units/:unitId` | `{ expectedUpdatedAt, orderIndex?, title?, gradeNumber?, volume?, levelId? }` | `UnitAdmin` |
| `POST` | `/admin/cms/course-units/:unitId/publish` · `/archive` | — | `{ unit, idempotent }` |

`CourseAdmin`: `{ id, code, kind, curriculumVersion, title, description, orderIndex, status,
keyTextVisible, publishedAt, deletedAt, createdAt, updatedAt }`. `UnitAdmin`: `{ id, courseId,
orderIndex, gradeNumber, volume, title, levelId, status, deletedAt, createdAt, updatedAt }`.

Validate theo CHECK của migration: `code` `^[A-Z0-9_]{3,40}$`; `orderIndex` ≥ 1; `gradeNumber`
1–9; `volume` (`upper`\|`lower`) cần `gradeNumber` (`400 COURSE_UNIT_VOLUME_REQUIRES_GRADE`);
unit của khoá `topic` phải có `levelId` (`400 COURSE_UNIT_LEVEL_REQUIRED`); unit của khoá
`textbook`/`specialty` không được có `levelId`, ở cả POST và PATCH (`400
COURSE_UNIT_LEVEL_NOT_ALLOWED`, GĐ5 M2.12c: bài có Level luôn thuộc khoá topic và mở khoá theo
Level); `levelId` không tồn tại → `404`. PATCH không nhận `code`, `kind` (`400`). Tạo khoá `topic`
khi đã có một khoá `topic` chưa archive → `400 COURSE_TOPIC_EXISTS` (GĐ5-CLOSE F5: một khoá topic
đang dùng, index `Course_one_topic_key`; hai lệnh tạo cùng lúc thì lệnh sau gặp index và nhận
`409 CONTENT_UNIQUE_CONFLICT`). Archive khoá `HSK3_TOPIC` → `400 COURSE_TOPIC_REQUIRED`, khoá vẫn
chạy (GĐ5-CLOSE R10: bài chỉ có `levelId` vào unit của khoá này qua trigger C4; khoá đã archive thì
mọi bài như vậy bị từ chối `409 LESSON_TOPIC_COURSE_ARCHIVED`). Unit đã có bài không đổi được `levelId` →
`409 COURSE_UNIT_HAS_LESSONS`. Trùng `code`, `Course.orderIndex` hay `(courseId, orderIndex)` →
`409 CONTENT_UNIQUE_CONFLICT`.

AuditLog (`targetType` `course` | `course_unit`): `course.created`, `course.updated`,
`course.key_text_visibility_changed` (thay `course.updated` khi PATCH đổi `keyTextVisible`;
`beforeSummary`/`afterSummary` chứa giá trị cũ/mới), `course.published`, `course.archived`,
`course_unit.created|updated|published|archived`. PATCH không đổi giá trị nào không ghi log.

Tác dụng của `keyTextVisible` với người học (Q363): `false` ẩn topic `key_text` của khoá ở A.4,
A.7, A.7c và chặn grant audio bài khoá (A.11) ngay ở request kế tiếp. Không chặn publish
(A.8), không đổi nội dung hay Progress; `true` hiện lại.

### A.8j Admin CMS — Cấp độ (Level) và Truyện (Story) (M5.4, Q458)

Guard như A.8 (admin). Mọi `POST` trả `201`. Mutation khoá actor (`lockActiveCmsActor`: admin bị
hạ quyền/khoá → `401`, không ghi gì).

**Level** (không revision, không có route tạo/xoá; `code`, `minBand`, `maxBand`,
`curriculumVersion` khoá cứng, gửi lên → `400`):

| Method | Path | Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/levels` | — | `[LevelAdmin & { counts }]` (Level chưa xoá, theo `orderIndex`) |
| `GET` | `/admin/cms/levels/:levelId` | — | `LevelAdmin` |
| `PATCH` | `/admin/cms/levels/:levelId` | `{ expectedUpdatedAt, name?, orderIndex? }` | `LevelAdmin` |
| `POST` | `/admin/cms/levels/:levelId/publish` · `/archive` | — | `{ level, idempotent }` |

`LevelAdmin`: `{ id, name, code, orderIndex, minBand, maxBand, curriculumVersion, status,
publishedAt, publishedById, updatedById, deletedAt, createdAt, updatedAt }`. `counts`: `{ words,
wordsWithAudio, lessons, publishedLessons, tests, publishedTests, stories, publishedStories }`
(`words` đếm `WordLevel`; `lessons`/`tests`/`stories` đếm bản chưa xoá; `published*` đếm bản
`published` chưa xoá). PATCH lệch `expectedUpdatedAt` → `409 CONTENT_CONCURRENT_UPDATE`; trùng
`name`/`orderIndex` → `409 CONTENT_UNIQUE_CONFLICT`; Level đã archive → `409 CONTENT_ARCHIVED`
(cả publish). Archive là xoá mềm (`status = archived`, `deletedAt`); còn Lesson/Story/Test/
CourseUnit/Video/Question `published` chưa xoá, GrammarPoint/ExamBlueprint/QuestionSet
`published`, hoặc Word `published` chưa xoá gắn `WordLevel` của Level → `409 LEVEL_HAS_PUBLISHED_CHILDREN`,
`details.children = { lessons, stories, tests, courseUnits, videos, questions, grammarPoints,
examBlueprints, questionSets, words }`. Level archive biến khỏi danh sách và khỏi A.4.

**Story** (mẫu revision → review → publish như Topic, A.8):

| Method | Path | Query/Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/stories` | `levelId?`, `status?`, `q?` (tìm `title`/`slug`), `page`, `limit` | `[StoryListItem]` + `meta` |
| `GET` | `/admin/cms/stories/:storyId` | — | `{ story, revisions }` (`revisions[].reviews`) |
| `POST` | `/admin/cms/stories` | `StoryRevision` | `{ story, revision, idempotent: false }` (`draft`, revision 1) |
| `POST` | `/admin/cms/stories/:storyId/revisions` | `StoryRevision` | `{ story, revision, idempotent }` |
| `POST` | `/admin/cms/stories/:storyId/revisions/:revisionId/reviews` | `{ decision, note? }` | `{ revision, review, idempotent }` |
| `POST` | `/admin/cms/stories/:storyId/revisions/:revisionId/publish` | — | `{ story, revision, idempotent }` |
| `POST` | `/admin/cms/stories/:storyId/archive` | — | `{ story, idempotent }` |

`StoryRevision` (cũng là snapshot): `{ levelId, lessonId?, title (1–200), slug (kebab, ≤160),
orderIndex (0–1.000.000), content }`. `content`: 1–200 block, mỗi block `{ type: 'text', value }`
(1–10.000 ký tự) hoặc `{ type: 'paragraph', hanzi (1–2.000, bắt buộc), pinyin? (≤2.000),
meaningVi? (≤2.000) }`; field lạ hay sai → `400 REQUEST_VALIDATION_FAILED`. `StoryListItem` không
có `content`, kèm `latestRevision` tóm tắt `{ id, entityId, revision, authorId, createdAt,
reviews: [lần duyệt mới nhất] }` hoặc `null`.

Revision trùng hash bản mới nhất → `idempotent: true`; chỉ ghi vào dòng Story khi còn `draft`.
Duyệt/xuất bản chỉ bản mới nhất (`409 REVISION_NOT_LATEST`); tự duyệt được (Q89). Publish cần
duyệt `approved` (`409 REVIEW_NOT_APPROVED`) và Level cha `published` chưa xoá (`409
STORY_LEVEL_NOT_PUBLISHED`). `levelId` không tồn tại/đã xoá → `404`; `lessonId` phải là bài
chưa xoá (`404`) cùng Level (`409 STORY_LESSON_LEVEL_MISMATCH`). Trùng `slug` → `409
CONTENT_UNIQUE_CONFLICT`. Story archive → `409 CONTENT_ARCHIVED` khi sửa/duyệt/xuất bản.

AuditLog: `targetType = level`: `level.updated` (`beforeSummary`/`afterSummary` giá trị cũ/mới),
`level.published`, `level.archived`; `targetType = story`: `story.created`,
`story.revision_created`, `story.reviewed`, `story.published`, `story.archived` (`afterSummary`
`{ entityType, entityId, revision, status, contentHash }`). Thao tác idempotent không ghi log.

### A.8f Admin CMS — Từ vựng (Word) (M5.4)

Guard như A.8 (admin). Mọi `POST` trả `201`. Mutation khoá actor (`lockActiveCmsActor`: admin bị
hạ quyền/khoá → `401`, không ghi gì). Mẫu revision → review → publish như Story (A.8j). Q460:
nghĩa không có trạng thái riêng; duyệt nghĩa theo lô là M1.2a (A.8g).

| Method | Path | Query/Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/words` | `q?` (1–64), `levelId?`, `status?`, `hasMeaningVi?` (`true`/`false`), `page`, `limit` (≤50) | `[WordListItem]` + `meta` |
| `GET` | `/admin/cms/words/:wordId` | — | `{ word, meanings, levels, revisions, currentSnapshot }` |
| `POST` | `/admin/cms/words` | `WordRevision` | `{ word, revision, idempotent: false }` (`draft`, revision 1) |
| `POST` | `/admin/cms/words/:wordId/revisions` | `WordRevision` | `{ word, revision, idempotent }` |
| `POST` | `/admin/cms/words/:wordId/revisions/:revisionId/reviews` | `{ decision, note? }` | `{ revision, review, idempotent }` |
| `POST` | `/admin/cms/words/:wordId/revisions/:revisionId/publish` | — | `{ word, revision, idempotent }` |
| `POST` | `/admin/cms/words/:wordId/archive` | — | `{ word, idempotent }` |

`WordRevision` (cũng là snapshot): `{ hanzi (1–32), traditional? (≤32), pinyin (1–200), pinyinTone?
(số thanh kiểu CC-CEDICT `xue2 sheng5`), hanViet? (≤200, lưu chữ thường), levelIds: number[] (≤20),
meanings: [{ meaningVi?, meaningEn?, partOfSpeech? }] (0–20, mỗi dòng phải có `meaningVi` hoặc
`meaningEn`, ≤500 ký tự) }`. Chuỗi rỗng ở trường tuỳ chọn = `null`. `pinyin` lưu dạng không dấu
(`normalizePinyin`, như dữ liệu CC-CEDICT); thanh điệu nằm ở `pinyinTone`. Field lạ hay sai → `400
REQUEST_VALIDATION_FAILED`. `levelId` không tồn tại/đã xoá → `404`. Trùng `(hanzi, pinyin,
pinyinTone)` → `409 CONTENT_UNIQUE_CONFLICT`.

`q` khớp `hanzi` (chứa), `pinyinNormalized` (tiền tố, không dấu) hoặc nghĩa chuẩn hoá
(`normalizeMeaning`, chứa, mọi nguồn). `WordListItem`: `{ id, hanzi, pinyin, pinyinTone, status,
updatedAt, meaningVi, meaningEn (nghĩa đầu tiên có giá trị, mọi nguồn), levels: [code], hasAudio,
latestRevision }` (`latestRevision` như Story hoặc `null`).

Chi tiết: `meanings[]` mọi nguồn `{ id, meaningOrder, meaningVi, meaningEn, partOfSpeech,
dataSourceId, source }` (`source` = `DataSource.code`, `null` = nghĩa admin soạn); `levels[]` `{
levelId, dataSourceId, code, source }`; `currentSnapshot` = trạng thái hiện tại dưới dạng
`WordRevision` (nghĩa/cấp admin sở hữu, cộng cấp nguồn mà revision mới nhất có chọn) để điền sẵn
khi từ chưa có revision (từ CC-CEDICT/giáo trình).

**Quyền sở hữu nghĩa/cấp.** Nghĩa admin = `WordMeaning.dataSourceId IS NULL`; cấp admin =
`WordLevel.dataSourceId IS NULL`. Khi còn `draft`, revision cập nhật dòng `Word` (hanzi, pinyin…)
nhưng nghĩa/cấp chỉ ghi khi publish. Publish: xoá các nghĩa admin cũ rồi chèn lại theo snapshot,
`meaningOrder` nối sau mọi nghĩa nguồn; đặt tập cấp admin = `levelIds`. Cấp trong `levelIds` mà
nguồn đã gán thì không chèn dòng admin (`@@unique([wordId, levelId])`) nhưng vẫn tính là đã có khi so
idempotent, nên publish lại cùng revision → `idempotent: true`. Nếu sau đó lô nguồn bị rollback (xoá
`WordLevel` theo `dataSourceId`) thì cấp đó mất theo; publish lại revision sẽ không còn idempotent và
chèn cấp đó thành dòng admin. Dòng có `dataSourceId` (CC-CEDICT, lô M1.2a, giáo trình) không bao giờ bị sửa/xoá.
Xoá dòng `WordMeaning` admin là chấp nhận được (không phải dữ kiện bất biến/sự kiện); nghĩa admin
đang có `WordExample` trỏ tới → `409 CONTENT_CONSTRAINT_CONFLICT`. `Word` không bị xoá cứng:
archive = `status = archived` + `deletedAt`.

Duyệt/xuất bản chỉ bản mới nhất (`409 REVISION_NOT_LATEST`); tự duyệt được (Q89). Publish cần
duyệt `approved` (`409 REVIEW_NOT_APPROVED`); sau publish từ phải có ≥1 nghĩa (mọi nguồn), nếu
không → `409 WORD_NO_MEANING`. Snapshot đã lưu không hợp lệ → `409 CONTENT_REVISION_INVALID`. Từ
archive → `409 CONTENT_ARCHIVED` khi sửa/duyệt/xuất bản. Public (A.5 từ điển) không đổi query: chỉ
thấy từ `published`, chưa xoá, `isPure`, có ≥1 nghĩa.

AuditLog `targetType = word`: `word.created`, `word.revision_created`, `word.reviewed`,
`word.published`, `word.archived` (`afterSummary` `{ entityType, entityId, revision, status,
contentHash }`). Thao tác idempotent không ghi log.

### A.8g Admin CMS — Duyệt lô nghĩa tiếng Việt (M1.2a, Q460)

Guard như A.8 (admin). Mọi `POST` trả `201`. Mutation khoá actor (`lockActiveCmsActor`: admin bị
hạ quyền/khoá → `401`, không ghi gì) rồi một advisory lock chung cho mọi mutation lô nghĩa (tải lên,
duyệt, từ chối, hoàn tác không chen nhau). Duyệt **cả lô** đúng luật CLI `content:import:meanings`
(Q460): cùng `validateMeaningBatch`, `meaningBatchContentSha256` (không gồm `review`),
`importMeaningBatch`, `rollbackMeaningBatch`; không duyệt từng từ, `WordMeaning` không có trạng thái.
Người duyệt luôn là admin đang đăng nhập (Q185, AI không bao giờ duyệt); tự duyệt lô mình tải lên
được nhưng trả `selfApproved: true` để UI cảnh báo (Q89). Từ điển tra theo DB (Word HSK1 `published`
chưa xoá có `pinyinTone`; âm tiết từ mọi `Word.pinyinTone`), vì image Docker không có
`final_words.json`; CLI vẫn đọc file.

| Method | Path | Query/Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/meaning-batches` | `status?` (`ready`, `failed`, `completed`, `cancelled`, `rolled_back`, `approved`), `page`, `limit` (≤100) | `[MeaningBatchRow]` + `meta` |
| `POST` | `/admin/cms/meaning-batches` | header `Idempotency-Key` (bắt buộc, 8–128 ký tự `[A-Za-z0-9._:-]`, như A.8 import bài tập); `{ fileName (1–255), batch }` | `MeaningBatchRow` + `{ contentSha256, issues, idempotent }` |
| `GET` | `/admin/cms/meaning-batches/:id` | — | `MeaningBatchRow` + `{ contentSha256, issues, lastError, rejection, rollback, reviewedBy, batch, plan, planError, diff }` |
| `POST` | `/admin/cms/meaning-batches/:id/approve` | `{ contentSha256, confirmed: true }` | `{ id, plan, reviewer, reviewedAt, selfApproved }` |
| `POST` | `/admin/cms/meaning-batches/:id/reject` | `{ note (3–500) }` | `{ id, status: 'cancelled', rejection }` |
| `POST` | `/admin/cms/meaning-batches/rollback` | `{ dataSourceCode (HSK30_VI_HSK1_BNN), reason (3–500) }` | `{ dataSourceCode, importJobId, counts: { examples, meanings } }` |

**Tải lên.** `batch` đúng shape file `backend/content/hsk1/meanings/batch-NN.json` (1–200 `entries`;
shape sai → `400 REQUEST_VALIDATION_FAILED`; body tối đa theo giới hạn JSON mặc định của app).
Lô của cấp khác HSK1 → `400 MEANING_BATCH_LEVEL_MISMATCH`, không tạo `ImportJob` (nạp bằng CLI `content:import:meanings`).
`review` trong body bị bỏ qua, luôn lưu `pending`. Lô lưu thành `ImportJob` (`entityType = word`,
`fileChecksum = contentSha256`, `summary = { batch, contentSha256, issues, ... }`): `ready` khi không
có lỗi, `failed` kèm `issues[{ code, path, message }]` (mã lỗi như `content:check:meanings`, gồm
`example_duplicate` khi câu ví dụ trùng câu của lô `HSK30_VI_HSK1_B*` khác đang nạp; kiểm lại lúc duyệt). Lặp lại
cùng key, cùng người, cùng nội dung → trả lại lô cũ `idempotent: true`; key đã dùng cho lô khác →
`409 IDEMPOTENCY_KEY_REUSED`; key thiếu/sai → `422`. Lô hợp lệ trùng `contentSha256` với lô đang
`ready` hoặc với `DataSource` đang nạp (`contentHash` bằng hash) → `409 MEANING_BATCH_DUPLICATE`.

**Danh sách** gộp job CMS (`origin: 'cms'`) và `DataSource` `HSK30_VI_*` mà job CMS không giải thích
được trạng thái hiện tại: chưa có job nào, hoặc đang nạp (`contentHash` có) mà không job `completed`
nào có `fileChecksum = contentHash` (ví dụ admin hoàn tác rồi CLI nạp lại) (`origin: 'cli'`, `id: null`, `status` `approved` khi `contentHash` có, `rolled_back` khi `null`;
`reviewer`, `reviewedAt` đọc từ `DataSource.notes`; `entries` = số `WordMeaning` còn của nguồn).
`MeaningBatchRow`: `{ id, batchId, dataSourceCode, fileName, entries, createdBy: { id, name } | null,
createdAt, status, reviewer, reviewedAt (YYYY-MM-DD), origin }`, mới nhất trước.

**Chi tiết** tính lúc đọc: `plan` = `importMeaningBatch` dry-run (`{ dataSourceCode, contentSha256,
exampleStatus, meaningsToCreate, meaningsExisting, examplesToCreate, examplesExisting }`, `null` khi
lô có lỗi; lỗi nạp như "đã nạp nội dung khác" ở `planError`). `diff[]` theo thứ tự `entries`:
`{ hanzi, pinyin, wordId | null, current: [{ order, meaningVi, meaningEn, source }], proposed: {
meaningVi, partOfSpeech }, change: 'new' | 'same-source-exists' | 'unresolved', examples }`
(`source` = `DataSource.code`, `null` = nghĩa admin/CC-CEDICT cũ không nguồn).

**Duyệt.** `contentSha256` phải bằng hash của lô đang xem (`409 MEANING_BATCH_HASH_MISMATCH`); chỉ
job `ready` (`409 MEANING_BATCH_NOT_READY` cho `completed`, `failed`, `cancelled`, `rolled_back` hoặc
khi một lượt duyệt khác đã nhận job: chuyển `ready → importing` bằng update có điều kiện trong cùng
transaction). Server điền `review = { status: 'approved', reviewer: <tên, không có thì 'admin #<id>', không bao giờ là email>,
reviewedAt: <ngày Asia/Ho_Chi_Minh>, contentSha256 }`, nạp như CLI (nghĩa mới sau các nghĩa sẵn có,
`WordExample` `published`, `DataSource.notes` ghi người duyệt/ngày/hash) rồi job → `completed`
(`reviewedById`, `reviewedAt`, `importedRows`, `dataSourceId`). Nạp lỗi (từ không resolve, nguồn đã nạp
nội dung khác…) → `409 MEANING_BATCH_IMPORT_FAILED`, không ghi gì, job vẫn `ready` với
`summary.lastError`.

**Từ chối** job `ready`/`failed` → `cancelled` (`summary.rejection { by, at, note }`); trạng thái
khác → `409 MEANING_BATCH_NOT_READY`.

**Hoàn tác** theo `DataSource.code` nên gỡ được cả lô CLI: `rollbackMeaningBatch` xoá `WordExample`
rồi `WordMeaning` của nguồn, đặt `contentHash = null` (giữ `DataSource` làm dấu vết); job CMS
`completed` của nguồn (mọi job, có thể nhiều khi CLI `--rollback` rồi admin duyệt lại) → `rolled_back`
(`summary.rollback { by, at, reason, counts }`; `importJobId` = job mới nhất). Nguồn không có
hoặc chưa nạp → `409 MEANING_BATCH_NOT_LOADED`. Lô đã hoàn tác **không duyệt lại được**: tải lô lên lại
(`POST /admin/cms/meaning-batches`, key mới) rồi duyệt; CLI nạp lại như cũ.

AuditLog `targetType = meaning_batch` (`targetId` = id job, hoặc `dataSourceCode` khi hoàn tác lô CLI):
`meaning_batch.uploaded`, `meaning_batch.approved` (người duyệt, ngày, hash, `selfApproved`, số nghĩa/ví
dụ tạo), `meaning_batch.rejected`, `meaning_batch.rolled_back` (lý do, số dòng gỡ). Lượt idempotent
không ghi log.

**Quan hệ với CLI.** CLI (`npm run content:import:meanings`) giữ nguyên hành vi: đọc file đã duyệt
(`review` trong file), lexicon từ `final_words.json`, không tạo `ImportJob`. Hai đường dùng chung
`DataSource` theo `code`, nên lô CLI hiện trong danh sách và hoàn tác được ở admin; lô nạp qua admin
cũng gỡ được bằng `--rollback <code>` (khi đó job CMS vẫn `completed` tới khi có thao tác admin).

### A.8h Admin CMS — Hẹn giờ xuất bản (M5.4)

Guard như A.8 (admin). `POST` trả `201`, `PATCH` trả `200`. Mutation khoá actor (`lockActiveCmsActor`:
admin bị hạ quyền/khoá → `401`, không ghi gì) và ghi AuditLog. Lịch lưu ở bảng `ScheduledPublish`;
job pg-boss `cms.scheduled-publish` (worker, ADR-008, không thêm queue/Redis) gửi trong **cùng
transaction** với dòng lịch (`startAfter = publishAt`, `singletonKey =
cms-scheduled-publish:<id>:<updatedAt ms>`). Job gọi lại **đúng** đường publish hiện có
(`publishLessonRevision`, `publishTopicRevision`, `publishExerciseRevision`, `publishQuestionRevision`,
`publishStoryRevision`, `publishWordRevision`, `publishTest`) với actor là người hẹn và
`correlationId = scheduled-publish:<id>`, nên mọi kiểm tra (khoá actor, review, readiness, cha đã xuất
bản) và audit `<entity>.published` vẫn áp dụng. **Public chỉ đổi khi job chạy**; trước giờ hẹn nội dung
giữ nguyên trạng thái.

| Method | Path | Query/Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/scheduled-publishes` | `entityType?`, `entityId?`, `status?` (`pending`, `done`, `failed`, `cancelled`) | `[ScheduledPublish]` (lịch `pending` trước, theo `publishAt` tăng dần; sau đó lịch đã kết thúc, mới nhất trước; tối đa 200) |
| `POST` | `/admin/cms/scheduled-publishes` | `{ entityType, entityId, revisionId?, expectedUpdatedAt?, publishAt }` | `ScheduledPublish` |
| `PATCH` | `/admin/cms/scheduled-publishes/:id` | `{ publishAt }` | `ScheduledPublish` |
| `POST` | `/admin/cms/scheduled-publishes/:id/cancel` | — | `ScheduledPublish` (`status: 'cancelled'`) |

`ScheduledPublish`: `{ id, entityType, entityId, revisionId, expectedUpdatedAt, publishAt, status,
requestedById, lastError: { status, code, message } | null, attempts, completedAt, cancelledAt, createdAt, updatedAt }`.

**Tạo.** `entityType` ∈ `lesson`, `topic`, `lesson_exercise`, `question`, `story`, `word`, `test`.
`publishAt` (ISO 8601) từ 1 phút tới 366 ngày kể từ bây giờ, ngoài khoảng → `400
PUBLISH_AT_OUT_OF_RANGE`. Nội dung có revision bắt buộc `revisionId` (`400 REQUEST_VALIDATION_FAILED`
nếu thiếu), kiểm sớm bằng cùng luật publish: revision không thuộc nội dung → `404`, không phải mới nhất →
`409 REVISION_NOT_LATEST`, chưa duyệt → `409 REVIEW_NOT_APPROVED`. `test` bắt buộc
`expectedUpdatedAt` = `updatedAt` của đề lúc hẹn (đề không có/đã lưu trữ → `404`, lệch → `409
TEST_CONCURRENT_UPDATE`). Mỗi nội dung chỉ một lịch `pending` (partial unique index) → `409
SCHEDULE_ALREADY_PENDING`.

**Đổi giờ / huỷ** chỉ với lịch `pending` (khác → `409 SCHEDULE_NOT_PENDING`, không có → `404`). Đổi giờ
cập nhật dòng và gửi job mới (key mới); job cũ vẫn chạy nhưng no-op vì `now < publishAt` hoặc lịch
không còn `pending`. Huỷ → `cancelled` + `cancelledAt`; job cũ no-op.

**Khi job chạy** (khoá dòng lịch `FOR UPDATE`, nên không chen với đổi giờ/huỷ/job trùng): lịch không
còn `pending` hoặc chưa tới giờ → no-op. Publish thành công (kể cả publish idempotent) → `done` +
`completedAt`. Nếu đã có audit `<entity>.published` cùng `correlationId = scheduled-publish:<id>` (publish
đã commit nhưng job chết trước khi ghi `done`) → không gọi publish lại, ghi `done` (quan trọng với
`test`, vì `updatedAt` đã đổi). Lỗi nghiệp vụ (HTTP 4xx, trừ `CONTENT_CONCURRENT_UPDATE`: deadlock/serialization của mọi loại nội dung, thử lại như
lỗi hạ tầng) → `failed` + `lastError`,
**không thử lại**:
- **Nội dung bị sửa sau khi hẹn**: revision mới hơn → `409 REVISION_NOT_LATEST` → `failed`, nội dung
  public không đổi; admin duyệt revision mới rồi hẹn lại. Với `test`, đề đổi sau khi hẹn → `409
  TEST_CONCURRENT_UPDATE` → `failed`.
- **Người hẹn bị hạ quyền/khoá/xoá** trước giờ: hàm publish tự khoá actor → `401` → `failed`; admin
  khác tạo lịch mới.
- Readiness/cha chưa xuất bản (`409`/`422` của đường publish) → `failed` với đúng mã đó.

Lỗi hạ tầng (5xx, DB, lỗi không phải HTTP) ném lại để pg-boss thử lại (`retryLimit 3`, backoff); mỗi
lượt tăng `attempts`, tới lượt thứ 5 → `failed` + `lastError { status: 500, code:
SCHEDULE_PUBLISH_ERROR }` + audit `scheduled_publish.failed`, không chạy lại nữa. Lưới an toàn: cron
`cms.scheduled-publish-sweep` mỗi phút gửi lại job cho lịch `pending` quá giờ hơn 2 phút, giữ nguyên
`singletonKey` (queue policy `short`) nên không nhân bản job đang chờ.

AuditLog `targetType = scheduled_publish` (`targetId` = id lịch): `scheduled_publish.created`,
`scheduled_publish.rescheduled` (giờ cũ), `scheduled_publish.cancelled` (actor = admin thao tác,
`correlationId` của request); `scheduled_publish.done`, `scheduled_publish.failed` (kèm `error`;
actor = người hẹn, `correlationId = scheduled-publish:<id>`).

### A.8i Admin CMS — Nhập câu hỏi (M5.4, Q99/Q114)

Nhập câu hỏi là **một loại dữ liệu ở trang "Nhập dữ liệu"** (Q99, Q114); trang Câu hỏi chỉ có link
"Nhập câu hỏi" mở trang đó với `?type=question` (mockup question-bank.html). Cùng khuôn nhập bài tập: guard như A.8 (admin), tối đa **150 dòng** mỗi lần, preview không ghi gì,
commit là **một transaction all-or-nothing**. Câu nhập vào ở **`draft`** (revision 1 chưa duyệt), không
xuất bản; public (đề thi, placement) chỉ thấy câu `published`. Duyệt/xuất bản theo đường câu hỏi hiện có.

| Method | Path | Header | Body | `data` |
| --- | --- | --- | --- | --- |
| `POST` | `/admin/cms/question-imports/preview` | — | `{ dataSourceId, fileName, rows }` | `{ totalRows, validRows, invalidRows, errors: [{ rowNumber, code, path }], previewHash }` |
| `POST` | `/admin/cms/question-imports` | `Idempotency-Key` (bắt buộc) | `{ dataSourceId, fileName, rows, previewHash }` | `{ importJob, questions: [{ id, sourceKey, status }], importedRows, idempotent }` |

- `dataSourceId` int dương (không có → `404`), `fileName` 1–255 ký tự, `rows` 1–150 object (ngoài khoảng →
  `400`). Mỗi dòng: `{ sourceKey, type, skill, levelId, content, answers, correctAnswer, explanation?,
  objective?, difficulty?, audioId?, imageId?, tags? }` — các trường như `POST /admin/cms/questions`, kiểm
  bằng cùng validator câu hỏi (A.8 câu hỏi, M4.1a). `sourceKey` 1–128 ký tự, bắt đầu bằng chữ/số, chỉ
  chữ, số, `.`, `_`, `:`, `-`.
- Lỗi dòng (`code` viết hoa): mã của validator câu hỏi (ví dụ `INVALID_QUESTION_TYPE`, `REQUIRED_FIELD`),
  `UNEXPECTED_FIELD` (trường lạ), `INVALID_SOURCE_KEY`, `DUPLICATE_SOURCE_KEY_IN_BATCH` (trùng trong
  file, mọi dòng trùng đều lỗi), `SOURCE_KEY_ALREADY_EXISTS` (đã có trong cùng DataSource),
  `LEVEL_NOT_FOUND` (Level không có hoặc đã lưu trữ), `MEDIA_NOT_USABLE` (`audioId`/`imageId` không có, sai loại, đã lưu trữ hoặc cách ly).
- `previewHash` = sha256 canonical JSON của `{ contractVersion: 'question-import-v1', dataSourceId,
  fileName, rows đã chuẩn hoá, lỗi cấu trúc }`. Commit tính lại: lệch → `409` (payload đổi sau preview).
- Commit: thiếu/sai `Idempotency-Key` (8–128 ký tự `[A-Za-z0-9._:-]`) → `422`; có dòng lỗi → `422
  IMPORT_VALIDATION_FAILED` kèm `errors`, không ghi gì. Trong transaction: khoá actor
  (`lockActiveCmsActor`, admin bị hạ quyền/khoá → `401`), khoá `DataSource` `FOR UPDATE` (hai lần nhập
  cùng nguồn chạy lần lượt), tạo `ImportJob` (`entityType: question`, `status: completed`,
  `summary { contractVersion, atomicity: all_or_nothing, duplicatePolicy: reject, sourceKeys }`), mỗi dòng
  một `Question` draft có `dataSourceId` + `sourceKey` + `ContentRevision` 1 + tag, và **một** AuditLog
  `question.import_completed` (`targetType = question_import_job`).
- Gửi lại cùng key + cùng payload → `201`, `idempotent: true`, không tạo thêm; cùng key, payload khác →
  `409`. Unique `(dataSourceId, sourceKey)` ở DB chặn câu trùng khi chạy đồng thời (→ `409`/`422`).

### A.8k Admin CMS — Nhập từ vựng (M5.4, Q99)

Loại "Từ vựng" ở trang "Nhập dữ liệu" (`?type=word`). Cùng khuôn nhập câu hỏi (A.8i): guard admin, tối đa **150 dòng**, preview
không ghi gì, commit là **một transaction all-or-nothing**. Chỉ tạo bản nháp; duyệt và xuất bản theo A.8f, route public vẫn chỉ
trả từ `published`.

| Method | Path | Header | Body | `data` |
| --- | --- | --- | --- | --- |
| `POST` | `/admin/cms/word-imports/preview` | — | `{ dataSourceId, fileName, rows }` | `{ totalRows, validRows, invalidRows, errors: [{ rowNumber, code, path }], newWords, updatedWords, unchangedWords, hanVietKept, previewHash }` |
| `POST` | `/admin/cms/word-imports` | `Idempotency-Key` (bắt buộc) | `{ dataSourceId, fileName, rows, previewHash }` | `{ importJob, words: [{ id, hanzi, pinyin, status, revisionId, action }], importedRows, idempotent }` |

- Mỗi dòng như body `POST /admin/cms/words` (A.8f): `{ hanzi, pinyin, pinyinTone?, traditional?, hanViet?, levelIds?, meanings? }`.
- Khoá là `hanzi + pinyin + pinyinTone`, không phân biệt khoảng trắng (`xuesheng` = `xue sheng`) và cách gõ thanh: `nü3`, `nv3`
  = `nu:3`, âm tiết thiếu số = thanh nhẹ (`xue2 sheng` = `xue2 sheng5`). `pinyinTone` không có số nào (`xue sheng`) tính như bỏ trống. `pinyinTone` được lưu theo dạng CC-CEDICT đó. Chưa có từ → từ mới ở `draft`
  kèm revision 1 (`action: created`). Đã có → thêm một revision nháp (`updated`), kể cả khi từ đang `published`: người học vẫn thấy
  bản cũ tới khi duyệt và xuất bản. Nội dung giống bản mới nhất → `unchanged`, không thêm revision. `importedRows` = created + updated.
- Với từ đã có, trường **bỏ trống giữ giá trị** của revision mới nhất. Riêng khoá (`hanzi`, `pinyin`, `pinyinTone`) luôn là của từ
  đang chạy, và `traditional`, `hanViet` lấy từ từ đang chạy trừ khi có revision đang chờ xuất bản (script nạp sửa thẳng từ, không
  tạo revision); trường có trong dòng
  thay **cả trường** (`meanings`, `levelIds` thay cả danh sách, như A.8f).
- **Âm Hán Việt:** khi đã có revision CMS mang `hanViet` thì tệp không ghi đè (cùng luật với lô M3.4d); số từ được giữ ở
  `hanVietKept`. Sửa thì dùng form soạn từ. Vì revision do lần nhập tạo ra cũng là revision CMS, nhập lại không sửa được âm Hán Việt
  của lần nhập trước.
- Lỗi dòng: `OBJECT_REQUIRED`, `REQUIRED_FIELD`, `INVALID_VALUE`, `UNEXPECTED_FIELD`, `DUPLICATE_WORD_IN_BATCH` (mọi dòng trùng),
  `LEVEL_NOT_FOUND`, `WORD_ARCHIVED`, `WORD_MATCH_AMBIGUOUS` (đã có nhiều từ đang dùng trùng khoá), `WORD_TONE_AMBIGUOUS` (đã có từ cùng chữ và pinyin nhưng một trong hai bên thiếu
  `pinyinTone`: không đoán, để khỏi tạo từ trùng).
- `previewHash`, `409` khi payload đổi, `422` khi thiếu `Idempotency-Key` hoặc có dòng lỗi (`IMPORT_VALIDATION_FAILED`), gửi lại cùng
  key: như A.8i. `contractVersion: 'word-import-v1'`.
- Thứ tự khoá: actor → `DataSource` `FOR UPDATE` → Level `FOR SHARE` → Word `FOR UPDATE`. Một `ImportJob` (`entityType: word`,
  `summary { contractVersion, atomicity, duplicatePolicy: 'revision', words }`) và một AuditLog `word.import_completed`
  (`targetType = word_import_job`). `DataSource` đã chọn chỉ nằm ở `ImportJob`: nghĩa nhập vào là nghĩa do admin sở hữu
  (`WordMeaning.dataSourceId` NULL khi xuất bản). Lô nghĩa (A.8g) cũng dùng `entityType: word`; màn Duyệt nghĩa chỉ lấy job có
  `summary.batch`.

### A.8c Admin CMS — Video YouTube: phụ đề (M3.8a Pha A1)

Ba route chỉ đọc cho màn soạn video: kiểm phụ đề, tách từ theo từ điển, **không ghi gì**.
Guard và throttler như A.8 (`admin`, mặc định 120/phút); riêng `draft-from-youtube` là 10/giờ. CRUD, duyệt và xuất bản video ở
Pha A2; API người học ở Pha A3.

| Method | Path | Body | `data` |
| --- | --- | --- | --- |
| `POST` | `/admin/cms/videos/subtitles/parse` | `{ srt }`: chuỗi SRT dán từ ô "Dán SRT", 1–90 000 byte UTF-8 (Q425) | `VideoSubtitlesResult` |
| `POST` | `/admin/cms/videos/subtitles/preview` | `{ lines: [{ startMs, endMs, hanzi, pinyin?, meaningVi? }] }` 1–400 dòng (Q425) | `VideoSubtitlesResult` |
| `POST` | `/admin/cms/videos/subtitles/draft-from-youtube` | `{ youtubeUrl }`: 1–2 048 ký tự, cùng dạng link như A.8d (M3.8d, Q561) | `VideoSubtitlesResult` + `issues: [{ line, code }]` |

`VideoSubtitlesResult`: `{ lines: [{ lineIndex, startMs, endMs, hanzi, pinyin, meaningVi }],
words: [{ hanzi, wordId, levelId, levelCode, pinyin, meaningVi, occurrences, status }],
subtitleDurationMs }`. `lineIndex` đếm từ 1 theo thứ tự gửi. `subtitleDurationMs` là `endMs` của
dòng cuối ("thời lượng phụ đề", Q424); hệ thống không gọi YouTube nên không có thời lượng thật
hay lượt xem.

Dòng nhập tay: `startMs`, `endMs` là số nguyên mili giây 0–359 999 999 (`99:59:59,999`);
`hanzi` trim, 1–500 ký tự; `pinyin`, `meaningVi` tuỳ chọn, trim, tối đa 1 000 ký tự, chuỗi
rỗng thành `null`. Dòng từ SRT có `pinyin`, `meaningVi` là `null`.

SRT: bỏ BOM; nhận CRLF, CR, LF; dòng chỉ có khoảng trắng là dòng phân cách. Mỗi khối gồm số
thứ tự (tuỳ chọn), dòng thời gian đúng dạng `hh:mm:ss,mmm --> hh:mm:ss,mmm` (phút, giây < 60;
dấu chấm thay dấu phẩy là sai) và ít nhất một dòng chữ. Khối có nhiều dòng chữ: trim từng
dòng rồi nối; hai bên chỗ nối có một ký tự chữ Hán hoặc dấu câu CJK thì nối liền, còn lại
nối bằng một dấu cách (`我想` + `预订房间。` → `我想预订房间。`, `Hello` + `world` → `Hello world`).
Thẻ định dạng (`<i>`…) không được gỡ.

Luật dòng (cả SRT và nhập tay): `endMs > startMs`; dòng sau bắt đầu không sớm hơn dòng trước
và không trước `endMs` của dòng trước (bằng nhau được); `hanzi` không rỗng; tối đa 400 dòng.
Giới hạn theo route (Q425):

| Route | Giới hạn | Lớp kiểm | Mã |
| --- | --- | --- | --- |
| `/parse` | `srt` 1–90 000 byte UTF-8, UTF-16 hợp lệ (surrogate lẻ là sai) | DTO | `400`, `$.srt` `isByteLength` |
| `/parse` | 90 000 byte (lớp thứ hai, không tới được khi DTO đã chặn) | parser | `422` `SRT_TOO_LARGE` |
| `/parse` | tối đa 400 cue | parser | `422` `TOO_MANY_LINES` |
| `/preview` | 1–400 dòng | DTO | `400`, `$.lines` `arrayMaxSize`/`arrayMinSize` |
| `/preview` | — (không có giới hạn byte của SRT; body JSON chung 100 KB → `413`) | — | — |

Lỗi:
- `400 REQUEST_VALIDATION_FAILED`: DTO, ví dụ `srt` quá 90 000 byte hoặc có surrogate lẻ (`$.srt`,
  `isByteLength`), hơn 400 dòng nhập tay, mốc thời gian không phải số nguyên.
- `422 VIDEO_SUBTITLES_INVALID`, `details: { errors: [{ line, code }], errorsTotal }`: tối đa 100
  lỗi đầu, sắp theo `line`. Với SRT, `line` là số dòng vật lý trong chuỗi (dòng thời gian của
  khối); với nhập tay là `lineIndex`; `null` khi lỗi không thuộc dòng nào. `code`:
  `SRT_TOO_LARGE`, `SRT_TIMING_INVALID`, `NO_LINES`, `TOO_MANY_LINES` (ở dòng thứ 401),
  `LINE_TIME_OUT_OF_RANGE`, `LINE_END_NOT_AFTER_START`, `LINE_OUT_OF_ORDER`, `LINE_OVERLAP`,
  `LINE_TEXT_EMPTY`, `LINE_TEXT_TOO_LONG`.

Bản nháp từ YouTube (`draft-from-youtube`, M3.8d, Q561): backend gọi `rag-api`, `rag-api` gửi link cho
Gemini và nhận về chữ Hán, pinyin, nghĩa Việt kèm mốc thời gian. Kết quả là bản nháp để điền vào bảng;
không tạo bản sửa, không gửi duyệt, không xuất bản.
- Dòng sai luật **vẫn nằm trong `lines`** và được nêu ở `issues` (cùng `code` với
  `VIDEO_SUBTITLES_INVALID`, `line` là `lineIndex`), trả `201`. Khác SRT (`422`, không trả dòng): nội dung
  SRT còn trong ô dán, còn bản nháp mất 1–2 phút để tạo nên không bỏ đi. Hơn 400 dòng: trả đủ dòng, kèm
  `TOO_MANY_LINES`. Gửi duyệt vẫn chặn mọi dòng sai như A.8d.
- Cờ `VIDEO_SUBTITLE_DRAFT_ENABLED` (mặc định `false`) độc lập với `AI_CHAT_ENABLED`; dùng chung
  `AI_RAG_URL`, `AI_RAG_SHARED_SECRET`.
- Hạn mức **10 lượt/giờ/admin** (throttler PostgreSQL, mọi request được tính, kể cả lượt lỗi).
- Số lượt gọi Gemini mỗi bản nháp: một lượt cho mỗi 5 phút video, chạy tối đa 4 lượt cùng lúc, cộng 1–4
  lượt bị từ chối ngay để tìm cuối video; lượt lỗi tạm thời được thử lại một lần. Video 20 phút là
  khoảng 5–8 lượt. Hạn mức mỗi phút của free tier xem ở AI Studio.
- Thời hạn: `rag-api` cho Gemini 170 giây (gồm lần thử lại), backend 180 giây, BFF 190 giây. Các đoạn
  chạy song song nên video 20 phút dự tính mất cỡ thời gian của một đoạn (**chưa đo với Gemini thật**).
  Proxy đứng trước có thể cắt sớm hơn: Cloudflare mặc định 125 giây (`524`), dễ gặp ở video trên 20 phút.
- Video dài hơn 60 phút, hoặc một đoạn chạm trần 65 536 token, là `VIDEO_UNSUPPORTED`.
- Dòng bắt đầu ngoài video bị `rag-api` loại, không có trong `lines` và `issues`; số dòng bị loại nằm trong
  log của `rag-api` (`dropped=`). Mốc thời gian chính xác tới giây.
- Chỉ video YouTube công khai; video riêng tư hoặc không công khai (unlisted) không đọc được.

| HTTP | `error.code` | Khi nào |
| --- | --- | --- |
| 422 | `VIDEO_URL_INVALID` | link không đúng dạng; không gọi `rag-api` |
| 422 | `VIDEO_UNSUPPORTED` | Gemini từ chối video: riêng tư, không còn, bị chặn hoặc quá dài. Đoán theo lời lỗi (ADR-010 mục 8); mọi video đều nhận mã này thì xem `upstream` trong log của `rag-api` |
| 422 | `VIDEO_SUBTITLES_INVALID` (`NO_LINES`) | không có lời tiếng Trung |
| 429 | `TOO_MANY_REQUESTS` | quá 10 lượt/giờ |
| 503 | `VIDEO_SUBTITLE_DRAFT_DISABLED` | cờ tắt |
| 503 | `AI_PROVIDER_BUSY` | provider bận, hết hạn mức hoặc không gọi được `rag-api`; có thể kèm `details.retryAfterSeconds` |
| 503 | `AI_DISABLED` | key hoặc model cấu hình sai |
| 504 | `VIDEO_SUBTITLE_DRAFT_TIMEOUT` | quá thời hạn |

Tách từ (`words`): từ điển là `Word` `published`, chưa xoá. Từ có `WordLevel` (Level chưa xoá)
tạo lexicon HSK; `segmentForLevel` tách từng cụm chữ Hán với đích HSK 7–9. Từ điển không cấp
chỉ góp các chuỗi con 2…`maxLength` ký tự của chính cụm đang tách. Kết quả theo thứ tự xuất hiện,
gộp theo `hanzi`, `occurrences` là số lần gặp:
- có cấp HSK → `status: "linked"` ("Đã gắn"), kèm `wordId`, `levelId`, `levelCode`, `pinyin`,
  `meaningVi` (nghĩa Việt đầu tiên theo `meaningOrder`);
- từ nhiều chữ có trong từ điển nhưng không có cấp → `pending` ("Chờ gắn"), vẫn kèm `wordId`,
  `pinyin`, `meaningVi` gợi ý;
- chữ đơn không có cấp (đứng một mình, hoặc liền nhau như tên riêng) thành một từ `pending`,
  `wordId: null`, không tự gắn và không có gợi ý pinyin, nghĩa (chuỗi con một ký tự không được tra);
- `儿` ngay sau một từ đã nhận ra (儿化) bị bỏ.
Nhiều `Word` cùng `hanzi` (đa âm): chọn cấp thấp nhất, rồi `id` nhỏ nhất. Gắn tay ở Pha B (Q427).
Mỗi request: 1 truy vấn lexicon, 1 truy vấn mỗi lô 10 000 chuỗi con, 1 truy vấn chi tiết mỗi lô
10 000 từ; không cache.

URL YouTube (`youtubeUrl` của A.8d): chỉ `https`, không user/pass, cổng mặc định; host
`www.youtube.com`, `m.youtube.com`, `youtube.com` với `/watch` và đúng một `v`, hoặc
`youtu.be/<id>` (cho phép `/` cuối); id 11 ký tự `[A-Za-z0-9_-]`; URL tối đa 2 048 ký tự.
Không nhận `/playlist`, `/shorts`, `/embed`, host khác. Hệ thống không gọi mạng nên **không
kiểm được** video có công khai hay nhúng được không.

### A.8d Admin CMS — Video YouTube: vòng đời (M3.8a Pha A2)

Cùng guard, throttler và envelope như A.8. Luồng giống Topic: tạo (bản nháp, chưa có bản sửa) → sửa
metadata khi **chưa có bản sửa nào** → "Gửi duyệt" = tạo bản sửa (Q426, không có "Lưu nháp") →
duyệt → xuất bản bản sửa mới nhất đã được duyệt → lưu trữ. Bản sửa, đánh giá và audit chỉ thêm;
audit `video.created|updated|revision_created|reviewed|published|archived`, `targetType: "video"`.

| Method | Path | Query/Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/videos` | `levelId?`, `status?`, `reviewState?` (`draft` = chưa có bản sửa, `pending`, `approved`, `changes_requested`, `rejected`), `search?` (tiêu đề hoặc kênh, 1–200), `page`, `limit` | `[{ …VideoAdmin, …VideoStats, reviewState, latestRevision }]` + `meta`; sort `levelId`, `orderIndex`, `id` |
| `GET` | `/admin/cms/videos/:videoId` | — | `{ video: { …VideoAdmin, …VideoStats, reviewState }, lines, words, revisions, wordTags }` |
| `POST` | `/admin/cms/videos` | `CreateVideo` | `{ video }` |
| `PATCH` | `/admin/cms/videos/:videoId` | `CreateVideo` một phần | `{ video }`; `200` |
| `POST` | `/admin/cms/videos/:videoId/revisions` | `CreateVideo` + `lines` (1–400, như A.8c) + `wordTags?` | `{ video, revision, idempotent }` |
| `POST` | `/admin/cms/videos/:videoId/revisions/:revisionId/reviews` | `{ decision, note? ≤2000 }` | `{ revision, review, idempotent }` |
| `POST` | `/admin/cms/videos/:videoId/revisions/:revisionId/publish` | — | `{ video, revision, idempotent }` |
| `POST` | `/admin/cms/videos/:videoId/archive` | — | `{ video, idempotent }` |

`CreateVideo`: `youtubeUrl` (luật ở A.8c; chỉ lưu `youtubeVideoId`) · `title` 1–200 (trim) · `channel?` ≤120 ·
`description?` ≤2000 (`channel`, `description` trim, chuỗi rỗng thành `null`) · `levelId` (Level có thật, chưa xoá; HSK 7–9 là Level
`HSK7_9`) · `orderIndex` 1–1 000 000.

`VideoAdmin`: `{ id, levelId, youtubeVideoId, title, channel, description, orderIndex, status, createdById,
updatedById, publishedById, publishedAt, deletedAt, createdAt, updatedAt }`. `VideoStats` tính trên dòng
live: `lineCount` (y), `completeLineCount` (x: dòng có đủ chữ Hán, pinyin, nghĩa Việt), `subtitleDurationMs`
(`endMs` dòng cuối, Q424, `null` khi chưa có dòng), `wordCount`, `linkedWordCount` (từ có cấp). Nhãn của
mockup: y = 0 → "Chưa có", x < y → "Đang tách", x = y → "Đã tách". `words[]` của chi tiết:
`{ hanzi, wordId, levelId, levelCode, pinyin, meaningVi, occurrences, status }`, pinyin/nghĩa đọc từ
`Word` lúc trả.

Gửi duyệt: kiểm dòng như A.8c (`422 VIDEO_SUBTITLES_INVALID`), cần ít nhất một dòng có chữ Hán và nghĩa
Việt (`422 VIDEO_SUBMIT_REQUIREMENTS`), tách từ theo từ điển lúc gửi và lưu vào bản sửa. Bản sửa giống
hệt bản mới nhất (cùng `contentHash` của metadata, dòng và từ đã tách) → `idempotent: true`, không tạo bản
mới. Video còn bản nháp thì bản sửa thay luôn metadata, dòng và từ live (để danh sách và màn soạn thấy
bản mới nhất); video đã xuất bản chỉ đổi live khi xuất bản.

Xuất bản là `POST …/revisions/:revisionId/publish` (theo khuôn Topic, không phải `POST :videoId/publish`;
TL chấp nhận ở A2), một transaction, khoá `FOR UPDATE` dòng `Video`: chỉ bản sửa mới nhất, đánh giá mới nhất phải là
`approved`; kiểm lại snapshot (luật dòng và điều kiện gửi duyệt); Level phải `published` và chưa xoá; thay
toàn bộ dòng và từ live. Xuất bản lại đúng bản đang live → `idempotent: true`.

Lỗi: `400` DTO; `403` không phải admin; `404` video hoặc bản sửa không có; `503` khi tra từ điển hết
thời gian chờ hoặc mất kết nối (cả `subtitles/parse|preview|draft-from-youtube` ở A.8c); `422 VIDEO_URL_INVALID`,
`VIDEO_LEVEL_INVALID`, `VIDEO_SUBMIT_REQUIREMENTS`, `VIDEO_SUBTITLES_INVALID`; `409`:

| `error.code` | Khi nào |
| --- | --- |
| `VIDEO_HAS_REVISION` | `PATCH` khi video đã có bản sửa |
| `CONTENT_ARCHIVED` | Sửa, gửi duyệt, duyệt hoặc xuất bản video đã lưu trữ |
| `REVISION_NOT_LATEST` | Duyệt hoặc xuất bản bản sửa không còn là mới nhất |
| `REVIEW_NOT_APPROVED` | Xuất bản khi đánh giá mới nhất không phải `approved` |
| `VIDEO_LEVEL_NOT_PUBLISHED` | Xuất bản khi Level chưa `published` hoặc đã xoá |
| `CONTENT_REVISION_INVALID` | Snapshot hỏng hoặc không có dòng nào có nghĩa Việt |
| `CONTENT_CONSTRAINT_CONFLICT`, `CONTENT_CONCURRENT_UPDATE` | Như A.8 |

**Gắn tay (Q427, Q467, M3.8a Pha B1)** đi qua bản sửa, không sửa thẳng từ live. `wordTags?`: tối đa 5 000 phần
tử `{ hanzi, wordId?, levelId? }`, cần ít nhất một trong `wordId`/`levelId` (`400` DTO nếu thiếu cả hai). Server
tách từ như cũ rồi áp từng thẻ đè lên đúng `hanzi` trong `snapshot.words`:

- `wordId`: một `Word` công khai (như từ điển người học: published, chưa xoá, `isPure`, có nghĩa); pinyin và
  nghĩa lấy từ `Word` đó, không gõ riêng. Không gửi `levelId` thì lấy cấp `published` thấp nhất của `Word`.
- Chỉ `levelId`: Level `published`, chưa xoá; giữ `Word` mà bước tách từ đã khớp, `Word` đó cũng phải công khai
  (bước tách từ khớp mọi `Word` published, kể cả không `isPure` hay chưa có nghĩa). Từ không khớp `Word` nào thì
  không gắn cấp được (CHECK `VideoWord_level_requires_word_check` cấm cấp không có từ, Q467 "không đổi schema"),
  từ đó giữ "Chờ gắn".

Từ được gắn tay mang `tagged: true` trong `snapshot.words` (không có cột live tương ứng). `wordTags` của chi tiết
là các thẻ của **bản sửa mới nhất** `[{ hanzi, wordId, levelId, levelCode, pinyin, meaningVi }]` (đã giải cấp),
theo thứ tự từ; `levelCode` lấy từ Level khi còn `published`, `pinyin`/`meaningVi` (nghĩa Việt đầu tiên) từ `Word` khi
còn công khai, không thì `null` (M3.8b C0 V3: màn soạn hiện đúng thẻ sẽ gửi sau khi nạp lại); màn soạn gửi lại
chúng mỗi lần "Gửi duyệt" để tách từ lại không mất phần gắn tay. Cùng dòng, metadata và thẻ (sau khi giải cấp) →
`idempotent: true`; khác thẻ → bản sửa mới. Xuất bản chép nguyên `snapshot.words` nên phần gắn tay cũng qua duyệt.

`400 VIDEO_WORD_TAGS_INVALID`, `error.details = { errors: [{ index, hanzi, code }], errorsTotal }` (`index` tính từ 0
trong `wordTags`, tối đa 100 lỗi), không tạo bản sửa:

| `code` | Khi nào |
| --- | --- |
| `HANZI_DUPLICATE` | `hanzi` đã có ở thẻ trước |
| `HANZI_NOT_SEGMENTED` | `hanzi` không có trong kết quả tách từ của lần gửi này |
| `WORD_NOT_PUBLIC` | `wordId` (hoặc `Word` tách từ khớp, với thẻ chỉ có `levelId`) không phải `Word` công khai |
| `LEVEL_NOT_PUBLISHED` | `levelId` không phải Level `published` chưa xoá |
| `WORD_REQUIRED` | Chỉ có `levelId` mà từ không khớp `Word` nào |
| `LEVEL_REQUIRED` | `wordId` không có cấp `published` nào và không gửi `levelId` |

API người học ở A.8e.

### A.8e Video YouTube — người học (M3.8a Pha A3)

Hai route chỉ đọc, JWT (mọi vai trò; admin đọc đúng như người học, không có biến thể admin), throttle riêng
60 lượt/phút mỗi người học cho từng route; riêng `NODE_ENV=test` là 1.000 (M3.8b V3, `VIDEO_READ_LIMIT_PER_MINUTE`, như
`COURSE_READ_LIMIT_PER_MINUTE`); quá hạn mức → `429`. Nằm sau consent gate như các route học khác (A.3b): người học `blocked` nhận `403
CONSENT_REQUIRED`; không thuộc allowlist. Không ghi `LearningEvent` hay tiến độ. Hệ thống không gọi
YouTube: không có thời lượng thật, lượt xem (Q424) hay URL thumbnail; client dựng URL nhúng/ảnh từ
`youtubeVideoId`.

| Method | Path | Query | `data` |
| --- | --- | --- | --- |
| `GET` | `/learning/videos` | `levelId?` (≥1), `page`, `limit` (§1) | `[LearnerVideo]` + `meta`; sort Level `orderIndex`, video `orderIndex`, `id` |
| `GET` | `/learning/videos/:videoId` | — | `LearnerVideo` + `lines`, `words` |

Chỉ video `published`, `deletedAt IS NULL`, trên Level `published` chưa xoá. Video không tồn tại, bản
nháp, đã lưu trữ hay thuộc Level ẩn đều trả **cùng một** `404` (`error.code = NOT_FOUND`, `"Video not
found."`). `:videoId` không phải số nguyên dương → `400`.

`LearnerVideo`: `{ id, title, channel, description, youtubeVideoId, level: { id, code, name },
subtitleDurationMs, lineCount }`; `subtitleDurationMs` là `endMs` của dòng cuối (Q424), `null` khi chưa
có dòng.

Chi tiết (một truy vấn SQL): `lines: [{ startMs, endMs, hanzi, pinyin, meaningVi }]` là dòng **live**
(bản đã xuất bản, không phải bản sửa), sắp theo `startMs`. `words: [{ hanzi, wordId, levelCode, pinyin,
meaningVi, occurrences, saved }]` theo thứ tự xuất hiện: `wordId`, `levelCode` (Level published), `pinyin`,
`meaningVi` chỉ có khi từ trỏ tới Word công khai (`PUBLIC_WORD_WHERE`: published, chưa xoá, `isPure`,
có nghĩa); từ "Chờ gắn" hoặc Word không công khai chỉ trả `hanzi` và `occurrences`, các trường khác
`null`. Người học vẫn thấy từ chưa có cấp trong mục "Tất cả" (Q427).
`saved` (M3.8b C1, Q473): người đang đọc đã lưu Word công khai đó để ôn, tức có dòng `UserWord` (bảng mà
`POST`/`DELETE /dictionary/words/:id/save` ghi, A.5), đọc bằng một `EXISTS` trong cùng câu truy vấn; từ không
có `wordId` luôn `false`, kể cả khi người học từng lưu Word đó lúc nó còn công khai. Vì `saved` theo người đọc,
admin và người học có thể nhận `saved` khác nhau cho cùng video.

Client (M3.8b): web đọc hai route này bằng Server Component (`frontend/src/features/learner-videos/video-service.ts`,
allowlist `backend-client.ts`), **không thêm route BFF**; "Lưu để ôn"/"Đã lưu" gọi BFF learner sẵn có
`POST`/`DELETE /api/learner/dictionary/words/:wordId/save` (403 consent → trang đồng ý, 401 → đăng nhập). Chỉ
document `/learn/videos/<id>` có thêm CSP `frame-src https://www.youtube-nocookie.com`; script
`https://www.youtube.com/iframe_api` được chèn khi bấm "Phát video", tin cậy qua `'strict-dynamic'`, không thêm host
vào `script-src`. Thẻ ở danh sách là `<a>` (tải lại cả document) để trang trình xem nhận đúng CSP của nó. Mobile
gọi thẳng backend; trình phát chạy trong `react-native-webview` với `baseUrl` = `https://<bundle id>` (Referer
YouTube đòi), điều hướng do `decideWebViewNavigation` quyết (`mobile/src/video/webview-navigation.ts`).

### A.9 Admin CMS — Exercise và Import (admin)

| Method | Path | Query/Body/Header | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/data-sources` | `page`, `limit` (1–100, mặc định 20), `eligibleFor?` (chỉ `media`: giữ nguồn mà finalize ingestion chấp nhận — code, version, license không rỗng; field tuỳ chọn nếu có thì không rỗng; giá trị khác → `400`); chỉ đọc, dùng cho trang Nhập dữ liệu và Tải media | `[{ id, code, name, version }]` + `meta`; sort `name ASC, version DESC, id ASC` |
| `GET` | `/admin/cms/exercises` | `lessonId?`, `topicId?`, `type?`, `status?`, `page`, `limit` | `[{ …ExerciseAdmin, latestRevision }]` + `meta` |
| `GET` | `/admin/cms/exercises/:exerciseId` | — | `{ …ExerciseAdmin, revisions }` |
| `POST` | `/admin/cms/exercises` | `CreateExercise` | `{ exercise, revision, idempotent: false }` |
| `POST` | `/admin/cms/exercises/:exerciseId/revisions` | `ExerciseRevision` | `{ exercise, revision, idempotent }` |
| `POST` | `/admin/cms/exercises/:exerciseId/revisions/:revisionId/reviews` | `{ decision, note? }` | `{ revision, review, idempotent }` |
| `POST` | `/admin/cms/exercises/:exerciseId/revisions/:revisionId/publish` | — | `{ exercise, revision, idempotent }` |
| `POST` | `/admin/cms/exercises/:exerciseId/archive` | — | `{ exercise, idempotent }` |
| `POST` | `/admin/cms/exercise-imports/preview` | `ImportBody` | `{ totalRows, validRows, invalidRows, errors: [{ rowNumber, code, path }], previewHash }` (không ghi DB) |
| `POST` | `/admin/cms/exercise-imports` | `ImportBody` + `previewHash`; header `Idempotency-Key` 8–128 (thiếu → `422`) | `{ importJob, exercises, importedRows, idempotent }` (all-or-nothing) |

`ExerciseRevision`: `type` ∈ `mcq | fill_blank | listening_choice | arrange_sentence |
speaking_repeat | matching | dictation` · `prompt` 1–4096 · `content`, `answer` JSON ≤100 000 byte/depth 20 ·
`explanation?` ≤4096 · `orderIndex` · `mediaId?`. Shared validator sau DTO áp thêm giới hạn
canonical 65 536 byte/depth 8/string 4096/array 100 và exact-key theo type. `listening_choice`,
`dictation` và `speaking_repeat` publish cần audio `ready`.
`CreateExercise` = + `lessonId`, `topicId?`. `ImportBody`: `dataSourceId`, `fileName` 1–255,
`rows` 1–150 (`LESSON_EXERCISE_IMPORT_MAX_ROWS`, PO 30/11/2026; trước đó 1–100).

Import bài tập (M5.1b2) chạy hai bước trên cùng payload: `preview` chỉ kiểm và trả
`previewHash` (sha256 canonical của `dataSourceId`, `fileName` đã chuẩn hoá, các dòng hợp lệ
và danh sách lỗi; không ghi DB); `commit` bắt buộc `previewHash` khớp payload hiện tại và
header `Idempotency-Key` 8–128 ký tự `[A-Za-z0-9][A-Za-z0-9._:-]*` — replay cùng key với
cùng payload trả lại kết quả cũ (`idempotent: true`), thiếu key → `422`
(`error.code = UNPROCESSABLE_ENTITY`, không có mã riêng). Commit all-or-nothing: chỉ cần một
dòng lỗi thì không ghi gì.

Giới hạn body: JSON mặc định của backend là 100 KB (không cấu hình riêng cho route này);
body lớn hơn → `413` (`error.code = PAYLOAD_TOO_LARGE`, message không lặp lại body); JSON
hỏng → `400` (`error.code = MALFORMED_REQUEST`). Client chặn sớm ở 90 000 byte, BFF chặn
102 400 byte (A.12).

Lỗi `422` khi commit gặp dòng không hợp lệ (`error.code = IMPORT_VALIDATION_FAILED`,
`error.message = Exercise import contains invalid rows.`): `details.errors` là mảng
`{ rowNumber (1-based), code, path }` đã sắp theo `rowNumber`, `path`, `code`. Preview trả
cùng shape lỗi trong `data.errors` (không phải 422). `code` là mã public viết HOA: các mã
riêng của import là `SOURCE_KEY_ALREADY_EXISTS`, `DUPLICATE_SOURCE_KEY_IN_BATCH`,
`UNEXPECTED_FIELD`, `OPTION_ID_NOT_FOUND`, `PARENT_LESSON_NOT_FOUND`,
`TOPIC_LESSON_MISMATCH`, `MEDIA_NOT_FOUND`, `INVALID_SOURCE_KEY`, `INVALID_ROW`; các mã
validator bài tập khác lấy nguyên mã viết HOA (vd `REQUIRED_FIELD`, `PAYLOAD_TOO_LARGE`).
`path` dùng `$` cho cả dòng (`object_required`), `$.$unknown` cho trường lạ và tên trường
cho lỗi từng ô (`sourceKey`, `lessonId`, `topicId`, `mediaId`, `content.options[0].id`…).

Lỗi `409` của import chỉ có `error.message` tiếng Anh, KHÔNG có mã máy riêng
(`error.code = CONFLICT`): preview hash không khớp payload (`Preview hash does not match; the
import payload changed.`), replay `Idempotency-Key` với payload khác, hoặc bản ghi import cũ
không đầy đủ (`… manual review is required.`). Race/timeout hạ tầng → `503` message
`Exercise import is temporarily unavailable; retry the request.` (retry được với cùng key).

`ExerciseAdmin`: `{ id, lessonId, topicId, mediaId, type, prompt, content, answer,
explanation, version, orderIndex, status, dataSourceId, sourceKey, createdById, updatedById,
publishedById, publishedAt, deletedAt, createdAt, updatedAt, media: { id, url, type,
mimeType, duration, processingStatus, deletedAt } | null, lesson: { id, title, slug },
topic | null, dataSource | null }`.

Hình dạng `content`/`answer` theo từng loại (canonical sau validator; `id` ổn định 1–128 ký
tự, không khoảng trắng; `text` 1–4096; `prompt` 1–4096; `explanation` ≤4096; `orderIndex`
1–1 000 000):

| `type` | `content` | `answer` |
| --- | --- | --- |
| `mcq`, `listening_choice` | `{ options: [{ id, text }] }`, 2–100 phần tử, `id` không trùng | `{ optionId }`, phải là một `id` trong `content.options` |
| `fill_blank` | `{}` | `{ acceptedTexts: string[] }` 1–100 phần tử + `caseSensitive?` boolean |
| `arrange_sentence` | `{ tokens: [{ id, text }] }`, 2–100 phần tử, `id` không trùng | `{ tokenIds: string[] }` đủ mọi token, không trùng, **thứ tự = đáp án đúng** |
| `speaking_repeat` | `{ referenceText? }`; audio câu mẫu là `mediaId` | `{}`: không chấm (Q531) |
| `dictation` | `{ inputMode: "hanzi" \| "pinyin" }` (thiếu hoặc lạ → `dictation_input_mode_required`; không key nào khác, bản ghi âm không bao giờ nằm ở `content`) | `{ acceptedTexts: string[] }` 1–100 câu, mỗi câu có chữ Hán (`hanzi_required`) + `pinyin?`: bắt buộc khi `inputMode = pinyin` (`dictation_pinyin_required`); khi có thì phải tách được đúng một cách thành đúng một âm tiết cho mỗi chữ Hán của `acceptedTexts[0]`, không thì `dictation_pinyin_invalid` (thêm khoảng trắng hoặc `'` để tách rõ, ví dụ `fāng'àn`). Nên ghi thanh gốc (`yī gè`, `bù shì`, `nǐ hǎo`). Pinyin đọc được 儿化 dính liền (`nǎr`) và `n`/`m`/`ng` có thanh (`ńg`), như importer giáo trình. Đáp án người học không gõ vừa 512 ký tự → `dictation_answer_too_long`: một câu `acceptedTexts[i]` dài hơn 512 ký tự (path `answer.acceptedTexts[i]`), hoặc pinyin viết bằng số thanh có dấu cách (`ni3 hao3`) dài hơn 512 ký tự (path `answer.pinyin`) |
| `matching` | `{ pairs: [{ id, left, leftReading?, right }] }`, 3–5 cặp (`invalid_pair_count`); `left` ≤ 32 ký tự, `leftReading` ≤ 64, `right` ≤ 80 (`string_too_long`); `left` không trùng nhau, `right` không trùng nhau sau NFKC/trim/không phân biệt hoa thường (`duplicate_pair_text`) | `{}`: cặp chính là nội dung |

Canonical payload ≤ 65 536 byte, depth ≤ 8. `mediaId` chỉ dùng cho `listening_choice`, `dictation` và `speaking_repeat`; publish
cần Media `audio`, `processingStatus = ready`, chưa xoá.

Lỗi `409` (mã máy trong `error.code`; message tiếng Anh giữ nguyên từng chữ):

| `error.code` | `error.message` | Khi nào |
| --- | --- | --- |
| `TOPIC_LESSON_MISMATCH` | `Topic must belong to the exercise parent lesson.` / `Topic must be live and belong to the exercise parent lesson.` | `topicId` không thuộc `lessonId` hoặc Topic không live |
| `CONTENT_ARCHIVED` | `Archived LessonExercise cannot be changed.` | Mutation vào bài tập đã archived |
| `REVISION_NOT_LATEST` | `Only the latest content revision can be used for this action.` / `… can be published.` | Review/publish bản sửa không còn mới nhất (dùng chung A.8) |
| `REVIEW_NOT_APPROVED` | `The latest review decision must approve this revision.` | Publish khi đánh giá mới nhất không phải approved (dùng chung A.8) |
| `CONTENT_UNIQUE_CONFLICT` | `LessonExercise content conflicts.` | Trùng unique của LessonExercise |
| `CONTENT_CONSTRAINT_CONFLICT` | `LessonExercise violates a database integrity constraint.` | Vi phạm FK/check (ví dụ `mediaId` không tồn tại) |
| `CONTENT_CONCURRENT_UPDATE` | `Concurrent LessonExercise update detected; retry the request.` | Race transaction, retry được |
| `CONTENT_REVISION_INVALID` | `LessonExercise revision snapshot is invalid.` / `LessonExercise revision snapshot integrity check failed.` / `Content revision hash is missing.` | Snapshot/hash bản sửa không hợp lệ |

Lỗi `422` (mã máy trong `error.code`; `details.path` là vị trí lỗi để client hiện đúng ô):

| `error.code` | `error.message` / `details` | Khi nào |
| --- | --- | --- |
| `media_required` | `LessonExercise validation failed at mediaId.`, `details.path = "mediaId"` | Publish `listening_choice`, `dictation` hoặc `speaking_repeat` khi bản sửa không có `mediaId` |
| `listening_media_not_ready` | `Listening audio media must be ready and live.`, `details.path = "mediaId"` | Publish `listening_choice`, `dictation` hoặc `speaking_repeat` khi audio chưa ready/đã xoá (giữ tên mã cũ) |
| mã validator bảng dưới | `LessonExercise validation failed at <path>.`, `details.path` = đường dẫn | Payload sai shape/giới hạn theo từng loại |

Mã validator của `lesson-exercise-authoring.validator.ts` (422, kèm `details.path`): `required_field`,
`invalid_exercise_type`, `unsupported_publish_type`, `object_required`, `unknown_field`,
`array_required`, `array_too_small`, `array_too_large`, `duplicate_stable_id`,
`invalid_stable_id`, `authoritative_option_not_found`, `accepted_texts_required`,
`boolean_required`, `invalid_token_set`, `invalid_pair_count`, `duplicate_pair_text`,
`media_not_allowed`, `media_required`,
`positive_safe_integer_required`, `max_depth_exceeded`, `invalid_json`, `payload_too_large`,
`string_required`, `non_empty_string_required`, `string_too_long`.

### A.9b Admin CMS — Ngân hàng câu hỏi (admin, M4.1a)

Envelope §1. Danh sách có `meta.pagination`; mọi response có `Cache-Control: no-store`.
Mọi `POST` trả `201` kể cả `idempotent = true`. State machine giống bài tập: bản sửa nháp →
review (`approved | changes_requested | rejected`) → publish bản sửa mới nhất đã approved →
archive; revision/review/audit append-only. Row `Question` khoá `FOR UPDATE` sau
`lockActiveCmsActor` trong mọi mutation (TL-85).

| Method | Path | Query/Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/questions` | `levelId?`, `skill?` (4 kỹ năng), `type?` (4 dạng M4.1a), `difficulty?` (1–3), `status?`, `tag?` (1–5 slug, lặp lại `?tag=a&tag=b`, OR), `q?` (1–100, ILIKE trên `content`, ký tự `%`/`_` là literal), `page`, `limit` | `[{ …QuestionAdmin, latestRevision }]` + `meta`; sort `updatedAt desc, id desc` |
| `GET` | `/admin/cms/questions/counts` | — | `{ total, bySkill: { listening, reading, writing, speaking }, vocabularyGrammar }`; không tính câu archived/`deletedAt`; `vocabularyGrammar` = số câu có tag `tu-vung` hoặc `ngu-phap` |
| `GET` | `/admin/cms/questions/:questionId` | — | `{ …QuestionAdmin, revisions[] }`, revisions mới nhất trước |
| `POST` | `/admin/cms/questions` | `QuestionRevision` | `{ question, revision, idempotent: false }` |
| `POST` | `/admin/cms/questions/:questionId/revisions` | `QuestionRevision` | `{ question, revision, idempotent }`; snapshot trùng bản mới nhất → `idempotent: true` |
| `POST` | `/admin/cms/questions/:questionId/revisions/:revisionId/reviews` | `{ decision, note? ≤2000 }` | `{ revision, review, idempotent }` |
| `POST` | `/admin/cms/questions/:questionId/revisions/:revisionId/publish` | — | `{ question, revision, idempotent }` |
| `POST` | `/admin/cms/questions/:questionId/archive` | — | `{ question, idempotent }` |
| `GET` | `/admin/cms/tags` | `q?` (1–40, ILIKE trên `name`, `%`/`_` literal), `limit` (1–100, mặc định 50) | `[{ slug, name, questionCount }]`; sort `name asc, id asc`; `questionCount` chỉ đếm câu chưa archived |

`QuestionRevision` (body tạo bản sửa): `type` ∈ `mcq | true_false | fill_blank |
arrange_sentence` (bốn giá trị `listening | reading | writing | speaking` bị từ chối `400`) ·
`skill` ∈ 4 kỹ năng · `levelId` · `content` = đề bài 1–4096 · `answers`, `correctAnswer` JSON
≤100 000 byte/depth 20 (validator sau DTO áp canonical ≤65 536 byte/depth 8) · `explanation?`
≤4096 · `objective?` ≤500 · `difficulty?` 1–3 hoặc `null` · `audioId?`, `imageId?` · `tags?`
≤10 tên, mỗi tên 1–40 ký tự, không trùng slug. `tags` được chuẩn hoá thành slug (bỏ dấu tiếng
Việt, chữ thường, nối `-`), sắp xếp, dedupe theo slug (trùng slug → `422 duplicate_tag`).

Hình dạng `answers`/`correctAnswer` theo từng loại (`content` của row = đề bài, không phải
object):

| `type` | `answers` (cột `Question.answers`) | `correctAnswer` |
| --- | --- | --- |
| `mcq` | `{ options: [{ id, text }] }`, 2–100 phần tử, `id` không trùng | `{ optionId }`, phải là `id` trong `answers.options` |
| `true_false` | `{}` | `{ value: boolean }` |
| `fill_blank` | `{}` | `{ acceptedTexts: string[] }` 1–100 + `caseSensitive?` boolean |
| `arrange_sentence` | `{ tokens: [{ id, text }] }`, 2–100 phần tử | `{ tokenIds: string[] }`, đủ mọi token, **thứ tự = đáp án đúng** |

`QuestionAdmin`: `{ id, content, type, skill, audioId, imageId, answers, correctAnswer,
explanation, objective, levelId, difficulty, version, contentHash, status, dataSourceId,
createdById, updatedById, publishedById, publishedAt, deletedAt, createdAt, updatedAt,
level: { id, code }, tags: [{ slug, name }] }`. TL-82a: danh sách **mặc định chỉ gồm câu
chưa lưu trữ** (`status <> 'archived'` và `deletedAt IS NULL`), nên `meta.total` bằng
`counts.total` khi không lọc; truyền `status=archived` mới trả câu đã lưu trữ. TL-82b: `tag`
nhận 1–5 slug lặp lại và kết hợp OR. `latestRevision` = `{ id, revision, decision }` hoặc
`null`.
`revisions[]` = `{ id, revision, contentHash, createdAt, author: { id, name } | null,
changedFields: string[], reviews: [{ decision, note, reviewer: { id, name } | null,
createdAt }] }`. `changedFields` so snapshot với bản liền trước trên đúng 12 field
`type, skill, levelId, content, answers, correctAnswer, explanation, objective, difficulty,
audioId, imageId, tags`; revision 1 trả `[]`.

Snapshot của revision gồm đúng 12 field trên (không có `id`/`version`/`status`), `tags` là
slug đã sort, `contentHash` = sha256 canonical JSON của snapshot. Câu `draft` materialize
row `Question` ngay khi tạo bản sửa; câu `published` chỉ materialize khi publish.

Tag: upsert `Tag` theo `slug` (`ON CONFLICT DO NOTHING`, an toàn khi 2 transaction tạo cùng
slug); tên hiển thị lấy từ lần tạo đầu tiên; liên kết `QuestionTag` thừa bị xoá, thiếu được
thêm trong cùng transaction. Tag row không bị xoá khi bỏ liên kết.

`GET /admin/cms/tags` (TL-93) là danh sách gợi ý tag cho form soạn câu hỏi: admin-only,
`no-store`, không phân trang. `questionCount` đếm câu có tag đó mà `status <> 'archived'` và
`deletedAt IS NULL`, nên tag chỉ còn gắn với câu lưu trữ trả `0` nhưng vẫn xuất hiện trong gợi
ý. Không có route `:param` ở cấp đầu nên `tags` không xung đột route; vẫn khai báo trước mọi
route tham số hoá.

Media (TL-81, TL-81a): `audioId` phải là Media `audio`, `imageId` phải là Media `image`; kiểm
trong transaction với `FOR SHARE`. Hai mức kiểm:
- **Lưu câu hỏi / lưu bản sửa:** chỉ chặn tham chiếu không thể dùng được — `not_found`,
  `wrong_type`, `quarantined`, `archived` (đã xoá) → `409 MEDIA_NOT_USABLE` với `details.field`
  và `details.reason`. Media `pending`/`processing` **được phép lưu** để tác giả soạn câu hỏi
  trong lúc tệp đang xử lý.
- **Publish:** media phải `processingStatus = ready` và chưa `deletedAt`; mọi trạng thái khác
  → `409 QUESTION_NOT_PUBLISHABLE` với `details.reasons` chứa `audio_not_ready` (audio) hoặc
  `image_not_ready` (ảnh).

Publish (TL-83) chỉ áp dụng cho bản sửa mới nhất đã `approved`; vi phạm điều kiện →
`409 QUESTION_NOT_PUBLISHABLE` với `details.reasons[]` = `{ code, field }`:
`explanation_required` (`explanation`), `audio_required` (`audioId`, khi `skill = listening`; trừ
câu có tag `hsk30` của đề mẫu nhập, vì mp3 gắn ở section của đề, Q387),
`level_not_found` (`levelId`), `audio_not_ready` (`audioId`), `image_not_ready` (`imageId`).
`audio_not_ready`/`image_not_ready` áp cho mọi trạng thái media không phải `ready` (kể cả
`pending`/`processing`/`quarantined`/đã xoá/không tồn tại).
Câu đã archived không sửa/publish được. Archive bị chặn khi câu nằm trong `Test` đang
`published` (TL-84).

Lỗi `409` (mã máy trong `error.code`; message tiếng Anh giữ nguyên):

| `error.code` | `error.message` | Khi nào |
| --- | --- | --- |
| `QUESTION_ARCHIVED` | `Archived Question cannot be changed.` | Mutation/review/publish câu đã archived |
| `QUESTION_NOT_PUBLISHABLE` | `Question does not meet the publish requirements.`, `details.reasons` | Publish thiếu điều kiện TL-83 |
| `QUESTION_IN_PUBLISHED_TEST` | `Question belongs to a published test and cannot be archived.` | Archive câu đang thuộc `Test` published (TL-84) |
| `QUESTION_IN_PUBLISHED_TEST` | `A published test uses this question; level, skill and type cannot change.`, `details.field` ∈ `levelId \| skill \| type` | Publish bản sửa đổi levelId/skill/type của câu đang nằm trong đề đã xuất bản (Q116, TL-99) |
| `MEDIA_NOT_USABLE` | `Question media must exist, be live and of the right type.`, `details.field`, `details.reason` ∈ `not_found \| wrong_type \| quarantined \| archived` | Lưu bản sửa với media không tồn tại/sai loại/bị cách ly/đã xoá |
| `REVISION_NOT_LATEST` | `Only the latest content revision can be used for this action.` | Review/publish bản sửa không còn mới nhất (dùng chung A.8) |
| `REVIEW_NOT_APPROVED` | `The latest review decision must approve this revision.` | Publish khi đánh giá mới nhất không phải approved (dùng chung A.8) |
| `QUESTION_UNIQUE_CONFLICT` | `Question content conflicts.` | Trùng unique của Question/Tag |
| `QUESTION_CONSTRAINT_CONFLICT` | `Question violates a database integrity constraint.` | Vi phạm FK/check |
| `CONTENT_CONCURRENT_UPDATE` | `Concurrent Question update detected; retry the request.` | Race transaction, retry được (trước 14/12/2026 là `QUESTION_CONCURRENT_UPDATE`) |
| `CONTENT_REVISION_INVALID` | `Question revision snapshot is invalid.` / `Question revision snapshot integrity check failed.` / `Content revision hash is missing.` | Snapshot/hash bản sửa không hợp lệ |

Lỗi `422`: `Question validation failed at <path>.` với `error.code` là mã validator và
`details.path` là vị trí lỗi (client hiện đúng ô). Mã dùng chung với bài tập cho
`mcq`/`fill_blank`/`arrange_sentence`; `true_false` thêm `boolean_required`. Mã riêng của
ngân hàng câu hỏi: `invalid_question_type`, `invalid_skill`, `invalid_difficulty`,
`invalid_tag`, `duplicate_tag`.

Audit trong cùng transaction (TL-86): `question.created`, `question.revision_created`,
`question.reviewed`, `question.published`, `question.archived`; `targetType = "question"`,
`afterSummary = { entityType, entityId, revision, status, contentHash, decision? }`.

### A.9c Admin CMS — Đề thi (admin, M4.1b)

Envelope §1. Danh sách có `meta.pagination`; mọi response có `Cache-Control: no-store`.
8 endpoint admin-only (`JwtAuthGuard` + `RolesGuard` với `role = admin`), route tĩnh `tests`
khai báo trước `tests/:testId`, `:testId` qua `ParsePositiveIntPipe` (không phải số nguyên
dương `1..2147483647` → `400`). Mọi `POST` trả `201`. Đề `draft` sửa trực tiếp (kèm
`expectedUpdatedAt`) và publish thẳng khi qua bộ kiểm tra; đề `published` chỉ đọc, muốn sửa
phải archive rồi duplicate (Q117). `Test.duration` là **số phút** cho **cả đề** (một đồng hồ,
1–300, Q118); `TestSection.duration` để trống, không dùng. Mọi mutation khoá actor
(`lockActiveCmsActor`) rồi khoá row `Test` bằng `FOR UPDATE` và đọc lại trong cùng
transaction (TL-97). Thứ tự khoá của mọi mutation: actor → row `Test` (`FOR UPDATE`) →
các row `Question` được tham chiếu (`FOR SHARE`, theo `id` tăng dần) → các row `Media` của
nhóm (`FOR SHARE`). `PUT structure` cũng khoá câu theo thứ tự này trước khi kiểm câu dùng
được (H3), nên archive/publish một câu không chen được giữa bước kiểm và bước ghi.

| Method | Path | Query/Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/cms/tests` | `levelId?`, `status?` (`draft \| published \| archived`), `q?` (1–100, ILIKE trên `title`, `%`/`_` là literal), `page`, `limit` | `TestAdmin[]` + `meta`; sort `updatedAt desc, id desc`; mặc định ẩn đề đã lưu trữ (`status <> 'archived'` và `deletedAt IS NULL`), truyền `status=archived` mới thấy đề archived |
| `GET` | `/admin/cms/tests/:testId` | — | `TestDetail`; id không tồn tại → `404` message `Test not found.`; vẫn trả được đề đã archive |
| `POST` | `/admin/cms/tests` | `CreateTest` | `TestDetail`; tạo đề `draft` chưa có section |
| `PATCH` | `/admin/cms/tests/:testId` | `UpdateTest` | `TestDetail`; chỉ đề `draft` |
| `PUT` | `/admin/cms/tests/:testId/structure` | `ReplaceTestStructure` | `TestDetail`; thay toàn bộ cây section/group/câu, chỉ đề `draft` |
| `POST` | `/admin/cms/tests/:testId/publish` | `PublishTest` = `{ expectedUpdatedAt }` | `TestDetail`; chỉ đề `draft` |
| `POST` | `/admin/cms/tests/:testId/archive` | — | `TestDetail`; archive được từ `draft` hoặc `published` |
| `POST` | `/admin/cms/tests/:testId/duplicate` | — | `TestDetail`; nhân bản mọi trạng thái thành đề `draft` mới |

`CreateTest` (body tạo đề nháp, TL-100): `levelId` (level phải tồn tại, không → `422`
`level_not_found`) · `title` trim 1–200 · `instruction?` trim ≤2000 (rỗng → `null`) ·
`duration` nguyên 1–300 phút (Q118) · `passScore?` nguyên ≥ 0 hoặc `null`. `passScore` chỉ
được so với `maxScore` khi publish, nên tạo/sửa vẫn lưu được giá trị ngoài khoảng.

`UpdateTest` (body PATCH meta): bắt buộc `expectedUpdatedAt` (ISO8601, echo `updatedAt` của
lần đọc gần nhất) + các field optional như `CreateTest`; `passScore: null` xoá điểm đỗ;
`instruction: null` xoá hướng dẫn. `levelId`, `title`, `duration` **không nhận `null`** —
gửi `null` (khác với bỏ trống field) trả `400 REQUEST_VALIDATION_FAILED` và đề không đổi
(H1). Body chỉ có `expectedUpdatedAt` vẫn hợp lệ (chỉ chạm `updatedAt`). Chỉ áp dụng khi đề
`draft`.

`ReplaceTestStructure` (body PUT, TL-96): bắt buộc `expectedUpdatedAt` + `sections[]` 0–10
phần (đề nháp được phép rỗng để dựng dần). Mỗi phần: `skill` ∈ `listening | reading |
writing | speaking`, `title` trim 1–100, `instruction?` ≤1000, `audioId?` (Q387, chỉ ở section
`listening`), `groups[]` 1–20 nhóm. Mỗi
nhóm: `title?` ≤100, `instruction?` ≤1000, `audioId?`/`imageId?`, `questionIds[]` 1–50 id
câu; tổng ≤ 200 câu/đề. Câu "không nhóm" là group không có `title`.

```json
{
  "expectedUpdatedAt": "2026-10-25T07:30:00.000Z",
  "sections": [
    {
      "skill": "listening",
      "title": "Phần 1 — Nghe",
      "instruction": "Chọn đáp án đúng.",
      "groups": [
        {
          "title": "Hội thoại 1",
          "instruction": "Nghe hội thoại và chọn đáp án.",
          "audioId": 42,
          "imageId": null,
          "questionIds": [101, 102, 103]
        }
      ]
    }
  ]
}
```

- **Thay toàn bộ cây trong một transaction:** xoá placement → `TestQuestion` → `QuestionGroup`
  → `TestSection` rồi tạo lại theo đúng thứ tự mảng. **Id section và group đổi sau mọi lần
  PUT structure** (client phải `GET /admin/cms/tests/:testId` lại, không cache id).
- **`orderIndex`:** section `1..N` liên tục theo thứ tự mảng (không sắp theo `skill`); group
  `1..M` liên tục trong từng section; `TestQuestion.orderIndex` = `placement.orderIndex` =
  thứ tự liên tục `1..N` trên toàn đề, không reset theo section/group; mọi placement đều có
  `groupId` (câu "không nhóm" là group không có title).
- **Lưu không kiểm level/skill/published của câu** — đó là việc của publish. Chỉ chặn tham
  chiếu không thể dùng: câu không tồn tại/đã soft-delete/`archived` → `409
  TEST_QUESTION_NOT_USABLE` với `details.field` = vị trí
  (`sections[i].groups[j].questionIds[k]`) và `details.reason` ∈ `not_found | archived`;
  media nhóm kiểm ở mức lưu theo TL-81a (`audioId` phải là Media `audio`, `imageId` là Media
  `image`, khoá `FOR SHARE`) → `409 MEDIA_NOT_USABLE` với `details.field` ∈
  `sections[i].groups[j].audioId | sections[i].groups[j].imageId` và `details.reason` ∈
  `not_found | wrong_type | quarantined | archived`. Media `pending`/`processing` **được phép
  lưu**; publish mới đòi `ready`.
- **Audio của phần Nghe (Q387):** `sections[i].audioId` là một mp3/wav cho cả phần. Khác loại
  section → `422 TEST_STRUCTURE_INVALID`, `details.path = "sections[i].audioId"`. Media kiểm như
  media nhóm (`409 MEDIA_NOT_USABLE`, `details.field = "sections[i].audioId"`). **Bỏ khoá** ở
  section `listening` = giữ audio phần Nghe đang có, ghép theo thứ tự các phần Nghe (client cũ không
  làm mất mp3); `null` = gỡ. Audio đã gắn từ trước không bị kiểm lại khi lưu; cổng xuất bản kiểm.
- Trước khi kiểm câu dùng được, service khoá các câu bằng `FOR SHARE` theo `id` tăng dần
  (cùng thứ tự như publish), rồi mới kiểm (H3).
- Archive được từ `draft` hoặc `published`, sau đó mọi mutation trả `TEST_ARCHIVED`. Duplicate
  giữ nguyên level và cấu trúc section/group/placement cùng tham chiếu câu, bỏ kết quả thi,
  luôn tạo đề `draft` mới với title `"<title> (bản sao)"`; tiêu đề nguồn được cắt theo code
  point để tổng ≤200 ký tự (không tách đôi cặp surrogate của emoji, H6).

`TestAdmin`: `{ id, levelId, levelCode, title, instruction, duration, passScore, maxScore,
status, version, sectionCount, questionCount, skills, createdAt, updatedAt, publishedAt }`;
`duration` tính bằng phút; `maxScore = 100 × sectionCount` (Q118 — mỗi câu điểm như nhau, mỗi
phần 100 điểm); `skills` = các `skill` khác nhau của section theo thứ tự phần. `TestDetail` =
`TestAdmin` + `sections[]`: section = `{ id, skill, title, instruction, orderIndex,
audioId, questionCount, groups[] }`; group = `{ id, title, instruction, audioId, imageId, orderIndex,
questions[] }`; question = `{ questionId, orderIndex, type, skill, levelId, difficulty,
status, content }`. `GET tests` trả `TestAdmin` (không `sections`), `GET tests/:testId` và
mọi mutation trả `TestDetail`. **Id section/group chỉ sống trong một lần đọc**: mỗi `PUT
structure` tạo id mới.

Publish (TL-98) chỉ áp dụng cho đề `draft`; mọi vi phạm gom vào một `409 TEST_NOT_PUBLISHABLE`
với `details.reasons[]` = `{ code, field }`, tối đa 20 reason. Một câu có thể sinh **nhiều**
reason cùng `field` (ví dụ vừa chưa xuất bản, vừa khác cấp, vừa khác kỹ năng) để tác giả sửa
hết trong một vòng (H2); chỉ câu không còn tồn tại mới dừng ở `question_not_published`:

| `reason.code` | `field` | Khi nào |
| --- | --- | --- |
| `level_not_found` | `levelId` | Level của đề không còn tồn tại |
| `sections_required` | `sections` | Đề chưa có section nào |
| `section_empty` | `sections[i]` | Section không có group nào |
| `group_empty` | `sections[i].groups[j]` | Group không có câu nào |
| `question_not_published` | `sections[i].groups[j].questionIds[k]` | Câu không tồn tại, đã soft-delete/archived hoặc chưa `published` |
| `question_level_mismatch` | `sections[i].groups[j].questionIds[k]` | `levelId` của câu khác `levelId` của đề |
| `question_skill_mismatch` | `sections[i].groups[j].questionIds[k]` | `skill` của câu khác `skill` của section |
| `section_audio_required` | `sections[i].audioId` | Section `listening` chưa gắn audio và có câu không có audio riêng (câu hoặc nhóm) (Q387, Q459) |
| `section_audio_not_ready` | `sections[i].audioId` | Audio của phần Nghe không `ready`/không phải audio/không dùng được |
| `section_audio_not_allowed` | `sections[i].audioId` | Section khác `listening` mang `audioId` |
| `pass_score_required` | `passScore` | `passScore = null` |
| `pass_score_out_of_range` | `passScore` | Ngoài khoảng `0..maxScore` |
| `audio_not_ready` | `sections[i].groups[j].audioId` | Media audio của group không `ready`/không dùng được |
| `image_not_ready` | `sections[i].groups[j].imageId` | Media ảnh của group không `ready`/không dùng được |
| `question_audio_not_ready` | `sections[i].groups[j].questionIds[k]` | Media audio của câu không `ready`/không dùng được (TL-129) |
| `question_image_not_ready` | `sections[i].groups[j].questionIds[k]` | Media ảnh của câu không `ready`/không dùng được (TL-129) |

Publish thành công: `status = published`, set `publishedAt`/`publishedById`, `version` và
`scoringVersion` giữ nguyên (TL-98). Đề đã publish chỉ đọc: `PATCH`/`PUT structure`/publish
lần nữa → `409 TEST_NOT_EDITABLE`; archive vẫn được.

Lỗi `409` (mã máy trong `error.code`; message tiếng Anh giữ nguyên):

| `error.code` | `error.message` | Khi nào |
| --- | --- | --- |
| `TEST_NOT_EDITABLE` | `Only a draft Test can be changed.` / `Only a draft Test can be published.` | `PATCH`/`PUT structure`/`publish` khi đề không còn `draft` |
| `TEST_ARCHIVED` | `Archived Test cannot be changed.` / `Archived Test cannot be published.` | Mutation/publish đề đã archive |
| `TEST_CONCURRENT_UPDATE` | `The Test changed since it was read; reload and retry.` | `expectedUpdatedAt` lệch `updatedAt` (đọc lại rồi retry) |
| `CONTENT_CONCURRENT_UPDATE` | `Concurrent Test update detected; retry the request.` | Race transaction, gửi lại được ngay (trước 14/12/2026 dùng chung mã `TEST_CONCURRENT_UPDATE`) |
| `TEST_NOT_PUBLISHABLE` | `Test does not meet the publish requirements.`, `details.reasons` | Publish thiếu điều kiện TL-98 |
| `TEST_QUESTION_NOT_USABLE` | `Test questions must exist and must not be soft-deleted or archived.`, `details.field`, `details.reason` ∈ `not_found \| archived` | `PUT structure` chứa câu không tồn tại/đã xoá/archived |
| `MEDIA_NOT_USABLE` | `Test media must exist, be live and of the right type.`, `details.field`, `details.reason` ∈ `not_found \| wrong_type \| quarantined \| archived` | `PUT structure` với media nhóm hoặc audio phần Nghe không dùng được |
| `TEST_UNIQUE_CONFLICT` | `Test content conflicts.` | Trùng unique của Test/TestSection/QuestionGroup |
| `TEST_CONSTRAINT_CONFLICT` | `Test violates a database integrity constraint.` | Vi phạm FK/check |

Timeout/connection hạ tầng → `503` message `Test operation is temporarily unavailable; retry
the request.` (retry được).

Lỗi body: DTO lồng nhau sai shape, field lạ (`whitelist` + `forbidNonWhitelisted` →
`$.$unknown`) hoặc vượt giới hạn mảng/độ dài → `400 REQUEST_VALIDATION_FAILED` với
`details.errors: [{ path, codes }]` (§1). Lỗi nghiệp vụ sau DTO là `422` với `details.path` =
vị trí để client focus đúng ô: trùng `questionId` trong cùng đề → `TEST_STRUCTURE_INVALID`
(`details.path` = vị trí lặp, vd `sections[0].groups[0].questionIds[1]`); tổng >200 câu →
`TEST_STRUCTURE_INVALID` với `details.path = "sections"`; `levelId` không tồn tại →
`level_not_found`, `details.path = "levelId"`, message `Test level does not exist.`.
`:testId` hoặc query sai → `400`.

Audit trong cùng transaction (TL-101): `test.created`, `test.updated`,
`test.structure_updated`, `test.published`, `test.archived`, `test.duplicated`;
`targetType = "test"`, `targetId` là chuỗi id; `afterSummary = { entityType: "test", entityId,
status, sectionCount, questionCount }`, riêng `test.duplicated` thêm `sourceTestId`;
`correlationId` = request id. Không ghi `beforeSummary`.

Q116 (TL-99): publish bản sửa đổi `levelId`, `skill` hoặc `type` của câu đang nằm trong đề
`published` → `409 QUESTION_IN_PUBLISHED_TEST` với `details.field` ∈ `levelId | skill | type`
(message `A published test uses this question; level, skill and type cannot change.`); sửa
`content`, `answers`, `correctAnswer`, `explanation`, `tags` hay media vẫn publish được. Lượt
thi cũ bảo vệ bằng snapshot (M4.2a), không cần migration. Chi tiết ở A.9b.

TL-129: cổng publish kiểm cả media **mức câu** (`Question.audioId`, `Question.imageId`) với
hai mã `question_audio_not_ready`/`question_image_not_ready`; bước bắt đầu thi chạy lại đúng
hàm `collectTestPublishBlockers` này, nên đề đã xuất bản mà media của câu hỏng thì
`POST /exam/tests/:testId/attempts` trả `409 EXAM_TEST_UNAVAILABLE` kèm vị trí câu. Bài đang
làm **không** bị ảnh hưởng: nội dung đã đóng băng trong snapshot (Q120/Q121).

#### A.9c-1 Sinh đề từ blueprint (Q357)

`POST /api/v1/admin/cms/tests/generate` (admin, `Cache-Control: no-store`) tạo một đề `draft` từ
`ExamBlueprint` và ngân hàng câu hỏi, trong **một transaction** với cùng kiểm tra như `POST tests` +
`PUT tests/:testId/structure` (khoá câu `FOR SHARE`, câu không archive, media nhóm dùng được).

Body `GenerateTestDto`: `blueprintCode` (slug, bắt buộc), `seed?` (`[A-Za-z0-9._:-]{1,64}`, bỏ trống thì
server tự tạo), `title?` (mặc định `<blueprint.title> · <seed>`), `includeDraft?` (mặc định `false`: chỉ
câu và bộ câu `published`), `excludeTestIds?` (≤ 50, không dùng lại câu của các đề này).

Quy tắc chọn (hàm thuần `planExam`, cùng seed + cùng ngân hàng → cùng đề):
- Pool loại câu có tag `hsk30` (câu nhập từ đề mẫu, Q369). Câu `listening` lẻ phải có `audioId` riêng
  (đề sinh không có mp3 chung; Q459).
- Phần thường: câu cùng cấp blueprint, đúng `skill`, `type`, có tag slug = `part.format`, không thuộc bộ
  câu nào; ưu tiên câu ít được đề chưa archive dùng, tránh trùng từ đích (`QuestionWord`) trong cùng đề,
  rồi xếp theo `difficulty` tăng dần.
- Phần `fromSet`: trọn một `QuestionSet` đúng `format` có đúng `questionCount` câu dùng được, giữ thứ
  tự trong bộ; `imageId`/`audioId` của bộ thành media của nhóm.
- Mỗi phần thành một group (title/instruction của phần), mỗi section của blueprint thành một section.

`201` → `GeneratedTestDto { blueprintCode, seed, parts[{ key, setId, questionIds }], test: AdminTestDetailDto }`;
`Test.blueprintId`/`generationSeed` lưu lại để tái lập. Lỗi: blueprint không có → `404 BLUEPRINT_NOT_FOUND`;
blueprint archived → `409 BLUEPRINT_ARCHIVED`; thiếu câu/bộ câu → `422 BLUEPRINT_POOL_INSUFFICIENT`
`{ part, needed, available, fromSet }`; DTO sai → `400`. Audit `test.generated` (cùng `afterSummary`
như `test.created`).

Nạp blueprint và bộ câu: `npm run content:import:blueprint -- --file content/hsk1/exam/blueprint-hsk1.json
[--exam content/hsk1/exam/mock-01.json --ledger <ledger.json>]` (ghi trực tiếp qua Prisma, idempotent; blueprint
`published` không bị ghi đè; bộ câu `published` khi mọi câu đã published). Một file có thể chứa nhiều bộ cùng dạng: phần
khai `blueprintPart` (vd. `r2-s02` → `r2`). Kiểm file câu hỏi trước khi nạp: `npm run content:check:exam` (bộ dùng chung
phương án, đúng một phương án thừa, tag dạng câu, số âm tiết pinyin, không trùng sourceKey/đề bài giữa các file).

### A.9d Thi thử — học viên (M4.2a/M4.2b/M4.2c/M4.3)

Envelope §1. 10 endpoint learner (`JwtAuthGuard`, account `active` và chưa soft-delete); mọi
response 2xx có `Cache-Control: no-store`; `:testId`/`:attemptId` qua pipe số nguyên dương
`1..2147483647` (sai → `400`). Chỉ cần đăng nhập là bắt đầu được bài thi: không lọc theo cấp
của học viên, không chặn free/premium (Q119). "Đề thi được" = tồn tại, `status = published`,
chưa lưu trữ (`deletedAt IS NULL`), và `availableFrom ≤ now < availableTo` nếu hai trường này
có đặt (Q119); đề nháp/đã lưu trữ/ngoài cửa sổ đều trả cùng `404 EXAM_TEST_NOT_FOUND` để
không lộ đề nháp.

| Method | Path | Body | `data` |
| --- | --- | --- | --- |
| `GET` | `/exam/tests` | — | `ExamTestListPage` — danh sách đề được ở mọi cấp + trạng thái bài làm của chính người gọi, phân trang `page`/`limit` (B1, Q209–Q214) |
| `GET` | `/exam/tests/:testId` | — | `ExamTestIntro` — thông tin giới thiệu đề + bài đang làm của chính người gọi |
| `POST` | `/exam/tests/:testId/attempts` | `{ "idempotencyKey": "<uuid>" }` | `ExamAttemptView`; tạo bài mới → `201`, trả lại chính bài đang làm hoặc replay key → `200` |
| `GET` | `/exam/attempts` | — | `ExamHistoryItem[]` — lịch sử thi của chính người gọi, phân trang `page`/`limit` (`limit` tối đa 50), lọc `levelCode?`; **chỉ đọc** (M4.5 B3) |
| `GET` | `/exam/attempts/:attemptId` | — | `ExamAttemptView` của chính người gọi, đã bỏ đáp án; **route này có thể ghi** đúng một lần chuyển `timed_out` (TL-127) |
| `POST` | `/exam/attempts/:attemptId/submit` | `{ "idempotencyKey": "<uuid>" }` | `ExamSubmitView` — chốt bài đúng một lần; cùng key → `200` với `replayed: true`, key khác trên bài đã nộp → `409 EXAM_ATTEMPT_ALREADY_SUBMITTED` (TL-150/TL-151) |
| `GET` | `/exam/attempts/:attemptId/result` | — | `ExamResultView` — điểm + breakdown của bài đã terminal; **route này có thể ghi** (timeout lười ở lần đọc đầu, rồi chấm lười) (TL-165/Q147) |
| `GET` | `/exam/attempts/:attemptId/review` | — | `ExamReviewView` — toàn bộ câu theo thứ tự snapshot + `learnerAnswer`, `correctAnswer`, `explanation`, `isCorrect`, `isFlagged`, `sectionKey`/`groupKey` và tham chiếu media snapshot (`mediaId`/`kind`, không URL) (TL-166/Q148/Q158/Q217) |
| `PUT` | `/exam/attempts/:attemptId/answers/:questionKey` | `SaveExamAnswer` | `ExamAnswerSaveView` — lưu một câu (TL-121) |
| `PUT` | `/exam/attempts/:attemptId/answers` | `{ "items": [SaveExamAnswer & { questionKey }] }` 1–20 item | `{ results: [ExamAnswerBatchResult], serverNow, remainingSeconds }` (TL-124) |
| `GET` | `/exam/attempts/:attemptId/media-grants` | — | `{ grants: [{ mediaId, kind, url, expiresAt }], unavailable: [mediaId] }` (TL-128); attempt terminal (`submitted`/`timed_out`) cũng được cấp với TTL cố định 300 s (Q158/Q218) |

`GET /exam/tests` (B1, Q209–Q214): query `levelCode?` (một trong `HSK1`…`HSK6`, `HSK7_9` — tập
`Level.code` của chương trình HSK 3.0; giá trị khác → `400`), `skill?` (`Skill`), `sort?` (`newest` |
`oldest` | `score`, mặc định `newest`), `page?` (số nguyên ≥ 1) và `limit?` (1–100, mặc định 20).
Giá trị sai → `400 REQUEST_VALIDATION_FAILED`. Chỉ cần đăng nhập, cùng predicate hiển thị với màn
giới thiệu đề (Q119) và **không** lọc theo cấp của học viên — cấp chỉ là filter của query.

```json
[{ testId, title, levelCode, duration, questionCount, skills: [<Skill>], status: "not_started" | "in_progress" | "done", activeAttempt: null | { attemptId, expiresAt }, latestAttempt: null | { attemptId, status: "submitted" | "timed_out", score, maxScore, submittedAt, resultAvailable } }]
```

`meta.pagination` = `{ page, limit, total, totalPages }`. `duration` là thời gian làm bài của cả đề
(phút, Q118); `questionCount` đếm số câu theo cấu trúc; `skills` là các kỹ năng khác nhau của các
phần theo `TestSection.orderIndex` (Q210) — `skill=X` khớp đề có **ít nhất một** phần mang X.
`activeAttempt` chỉ có khi học viên đang có bài `in_progress` **còn hạn** (`expiresAt > now`); bài
quá hạn bị coi như không có và **không** bị chuyển `timed_out` ở route này (Q212). `latestAttempt`
là lần làm **đã xong** gần nhất theo `submittedAt` rồi `id`, chỉ `submitted`/`timed_out` —
`invalidated` bị bỏ qua (Q213). `score`/`maxScore` đọc từ row `Result` của lần đó; chưa có `Result`
→ `score: null`, `resultAvailable: false` và route **không** chấm lười (Q214). Chỉ attempt của user
trong token xuất hiện (owner-only).

`sort=newest`/`oldest` theo `publishedAt` rồi `id` (đề thiếu `publishedAt` xếp cuối);
`sort=score` theo điểm lần gần nhất giảm dần, đề chưa có điểm xếp cuối, hoà thì theo `newest`.
Đường `score` sắp xếp trong bộ nhớ: tối đa 500 đề được nạp (`EXAM_LIST_SCORE_SORT_MAX`), nâng cấp
khi catalogue vượt 500. Endpoint dùng số câu SQL cố định (không N+1).

`ExamTestIntro`:

```json
{ id, title, instruction, levelCode, durationMinutes, questionCount, sectionCount, maxScore, passScore, sections:[{orderIndex,title,skill,questionCount,maxScore}], activeAttempt: null | {id,startedAt,expiresAt,answeredCount,questionCount} }
```

`answeredCount` chỉ đếm câu có `answer` khác JSON `null`: câu mới đánh dấu (lưu `answer: null` với
`isFlagged: true`) không tính, và xoá đáp án làm giảm số đếm (F3).

`ExamAttemptView` (dùng cho cả `POST` và `GET` attempt):

```json
{ id, testId, status, startedAt, expiresAt, serverNow, remainingSeconds, maxScore, questionCount, test:{title,instruction,levelCode,durationMinutes,passScore}, sections:[{key,orderIndex,title,instruction,skill,groups:[{key,orderIndex,title,instruction,content,audio,image,questions:[{key,orderIndex,type,skill,content,answers,audio,image}]}]}], answers:[{questionKey,answer,isFlagged,version,answeredAt,lastSavedAt}] }
```

`ExamSubmitView` (200 của `POST /exam/attempts/:attemptId/submit`, TL-150):

```json
{ id, status: "submitted", submittedAt, serverNow, answeredCount, unansweredCount, flaggedCount, replayed }
```

`answeredCount` dùng đúng predicate của intro (F3: `answer` khác JSON `null`); `unansweredCount =
questionCount − answeredCount` với `questionCount` đếm từ snapshot đã đóng băng; `flaggedCount` là
số row `isFlagged = true`. `replayed: true` nghĩa là request này trả lại kết quả của một lần nộp
đã commit trước đó cùng `idempotencyKey` (không ghi thêm event, không đổi `submittedAt`).

`GET /exam/attempts` (M4.5 B3): query `page`, `limit` (1–50, mặc định 20), `levelCode?` (một trong
`HSK1`…`HSK6`, `HSK7_9`, so với level đã đóng băng trong snapshot); giá trị lạ trả `400
REQUEST_VALIDATION_FAILED`. Gồm attempt `submitted`, `timed_out` và `in_progress` đã tới `expiresAt +
5 s` (cùng ngưỡng timeout lười); không gồm `invalidated` và `in_progress` còn hạn. Sắp xếp `id` giảm
dần, `meta.pagination` như `GET /exam/tests`, `Cache-Control: no-store`, 60/phút/user. Route **không
ghi DB**: không chuyển trạng thái, không chấm; `in_progress` quá hạn chỉ được báo là `timed_out`
trong response.

```json
{ attemptId, testId, testTitle, levelCode, status, finishedAt, score, maxScore, passScore, passed, skills:[{skill,score,maxScore}] }
```

`testTitle`, `levelCode`, `passScore` lấy từ **snapshot đã đóng băng**. `status` chỉ là `submitted`
hoặc `timed_out`. `finishedAt` là `submittedAt`, nếu null thì `expiresAt`. Chưa có `Result` thì
`score`, `maxScore`, `passed` là null và `skills` rỗng; có `Result` với `maxScore` null thì fallback
`snapshot.test.maxScore` như `ExamResultView`. `passed: null` giữ nguyên. Không chứa `correctAnswer`,
`explanation` hay nội dung câu. Snapshot thiếu hoặc hỏng → `500` fail closed cho cả trang, cùng
message với `ExamResultView`.

`ExamResultView` (200 của `GET /exam/attempts/:attemptId/result`, TL-165/Q147/Q151):

```json
{ attemptId, testId, status, testTitle, startedAt, submittedAt, score, maxScore, passScore, passed, scoringVersion, gradedAt, counts:{answeredCount,correctCount,incorrectCount,unansweredCount}, sections:[{key,title,skill,questionCount,correctCount,score,maxScore}], skills:[{skill,score,maxScore}], weakAreas:[{slug,name,answered,correct,accuracy,level}] }
```

Response đọc lại `Result` đã lưu (không chấm lại): `score`/`passed`/`scoringVersion` lấy từ row
`Result`, `maxScore` lấy từ row `Result` và fallback `snapshot.test.maxScore` khi cột null,
`gradedAt = Result.publishedAt`, `counts`/`sections`/`weakAreas` đọc từ
`Result.detailJson` (`schemaVersion: 1`, validate chặt, sai shape → `500` fail closed),
`title` của section, `testTitle` và `passScore` lấy từ **snapshot đã đóng băng**, `skills` lấy
từ các row `ResultSkillScore` (`maxScore` = `total`); `passed: null` khi snapshot không có
`passScore` (Q145). `weakAreas` tối đa 5 tag, chỉ tag có ≥2 câu đã trả lời và độ chính xác
< 70% (Q154). Không phân trang (Q151 giới hạn đề ≤200 câu). Không chứa `correctAnswer`,
`explanation`, `optionId`, `acceptedTexts`, `tokenIds` hay nội dung câu (R11). `testId`
(TL-181) là id đề đã đóng băng trong snapshot, để màn kết quả quay lại đúng đề; trường này
additive, các field cũ giữ nguyên. Đúng **năm** nhánh `500` nội bộ của result/review — dữ
liệu terminal thiếu `submittedAt`, row `Result` mất, row `Result` thiếu, breakdown trỏ phần
lạ, review thiếu câu đã chấm — trả cùng message cố định `Exam result is unavailable.` và log
`exam.result.internal` kèm `attemptId` + mã lý do ngắn (`missing_submitted_at`,
`missing_result_row`, `incomplete_result_row`, `unknown_section`,
`missing_graded_question`), không kèm nội dung câu (TL-179). Hai nhánh `500` fail-closed khác
của cùng đường đọc **không** thuộc nhóm này và không log `exam.result.internal`: snapshot
thiếu → `Exam attempt snapshot is missing.`, payload snapshot hỏng →
`Exam snapshot payload is invalid.` (guard dữ liệu nền, không phải breakdown đã chấm). Riêng
`Result.detailJson` sai shape trả cùng message trên nhưng log `exam.result.detail.invalid`
kèm `field` (không có nội dung câu) — TL-186.

Chấm lười (Q147): `GET result` mở transaction, khoá `ExamAttempt FOR UPDATE` lọc `userId`
(không thuộc người gọi → `404 EXAM_ATTEMPT_NOT_FOUND`), áp timeout lười nếu attempt
`in_progress` đã quá `expiresAt + 5 s` (event `timed_out` reason `expired_on_read`), rồi mới
chấm nếu chưa có `Result`. Nhánh 409 `EXAM_RESULT_UNAVAILABLE` (Q156) commit cả phần timeout
lười vừa ghi; một `500` fail-closed vì `detailJson`/shape lưu hỏng thì rollback toàn transaction
(timeout lười được thử lại ở lần đọc sau, không mất dữ liệu). `in_progress` còn hạn → `409
EXAM_ATTEMPT_NOT_TERMINAL`; `invalidated` → `409 EXAM_ATTEMPT_CLOSED` (Q157, body không có nội
dung bài); chấm lỗi (shape đáp án lạ) → không ghi `Result`, log `exam.grading.failed` chỉ gồm
`attemptId` + tên lỗi (không nội dung), trả `409 EXAM_RESULT_UNAVAILABLE` và lần đọc sau chấm
lại (Q156). Lần đọc thứ hai trả đúng row đã lưu (không tạo thêm `Result`, không đổi
`publishedAt`).

`ExamReviewView` (200 của `GET /exam/attempts/:attemptId/review`, TL-166/Q148/Q158/Q217):

```json
{ attemptId, status, testTitle, startedAt, submittedAt, questions:[{key,orderIndex,type,skill,sectionKey,groupKey,content,answers:{options?,tokens?},learnerAnswer,correctAnswer,explanation,isCorrect,isFlagged,groupMedia:{audio,image},audio,image}] }
```

Cùng guard/khoá/timeout lười/404/409/Q156/Q157 và chấm lười như result. `questions` đúng thứ
tự snapshot (section → group → question), không phân trang. `learnerAnswer` là `answer` đã lưu
(`null` khi chưa trả lời hoặc đã xoá); `correctAnswer` và `explanation` lấy từ **snapshot**,
không phải câu live; `isCorrect` lấy từ `Result.detailJson.questions` theo `key` (một nguồn
duy nhất). Q217: `isFlagged` là cờ đã lưu của câu (`false` khi chưa có row), `sectionKey`/
`groupKey` là key đóng băng của snapshot (`s<orderIndex>`, `s<orderIndex>-g<orderIndex>`);
`audio`/`image` là tham chiếu media của **câu**, `groupMedia.audio`/`groupMedia.image` là tham
chiếu media của **nhóm** — tất cả lấy từ snapshot, chỉ gồm `mediaId`/`kind`/`mimeType`/
`durationMs`, `altText` (chỉ có khi media có alt, Q350), **không** có URL ký (client khớp `mediaId` với `GET .../media-grants`, Q158).
Với `arrange_sentence`, id trong `answers.tokens`, `learnerAnswer.order` và
`correctAnswer.tokenIds` cùng không gian id đã che của snapshot (TL-133), không lộ id soạn câu.

`ExamAnswerSaveView` = `ExamAnswerView` + `serverNow`, `remainingSeconds`; `ExamAnswerView` =
`{ questionKey, answer, isFlagged, version, answeredAt, lastSavedAt }` (TL-127). `questionKey`
chính là `ExamAnswer.snapshotQuestionKey` nội bộ (`q<orderIndex>`); `answer` là shape của
learner (`{choice}`, `{value}`, `{text}`, `{order}`) hoặc `null` khi đã xoá đáp án.
`answeredAt` là lần đầu lưu một đáp án khác `null`, giữ nguyên khi xoá đáp án.

`SaveExamAnswer` (body lưu một câu, TL-121):

```json
{ "answer": { "choice": "a" } | null, "isFlagged": false, "expectedVersion": null, "idempotencyKey": "<uuid>", "clientElapsedMs": 12345 }
```

`answer: null` xoá đáp án nhưng **giữ** `isFlagged`. Shape đáp án theo `snapshot.type` (TL-122):
`mcq` = `{ choice: <id option trong snapshot> }`; `true_false` = `{ value: boolean }`;
`fill_blank` = `{ text: string }` chuẩn hoá NFC, trim, 1–200 code point;
`arrange_sentence` = `{ order: [<hoán vị đủ mọi token id trong snapshot>] }`; các `id` này là
id **đã che riêng cho attempt** (TL-133), không phải id soạn câu hỏi. Sai shape/id →
`400 EXAM_ANSWER_INVALID` với `details.field` (`answer.choice`, `answer.value`, `answer.text`,
`answer.order`). Server **không** chấm đúng/sai ở bước này (M4.3).

`expectedVersion`: `null` nghĩa là "tạo mới" — nếu câu đã có row thì `409
EXAM_ANSWER_VERSION_CONFLICT`; khác `null` phải bằng `version` hiện tại, lưu thành công thì
`version` tăng 1. Conflict trả `details.current` = `ExamAnswerView` của row đang thắng hoặc
`null` khi câu chưa có row. Mỗi lần lưu thành công ghi đúng **một** event `autosaved`
(`idempotencyKey` = key của request, `metadata = { questionKey, version, clientElapsedMs,
bodySha256 }`, **không** chứa nội dung đáp án); trùng key + cùng câu + cùng body →
`200` trả lại row hiện tại (không tăng version, không thêm event), trùng key nhưng khác câu
hoặc khác body → `409 EXAM_IDEMPOTENCY_KEY_REUSED` (TL-123). Cột
`ExamAnswer.saveIdempotencyKey` chỉ giữ key mới nhất.

Batch (TL-124): chạy trong **một** transaction, mỗi item dùng đúng logic trên; lỗi từng item
không làm hỏng lô — **trừ** body chứa khoá `__proto__` (bị chặn ở tầng raw-body trước DTO và trả
`400 EXAM_ANSWER_INVALID` cho cả request, vì class-transformer sẽ làm mất dấu vết của khoá này).
`results[i].status` ∈ `saved | replayed | conflict | invalid | not_found`
kèm `answer` (saved/replayed), `code` (invalid; `EXAM_ANSWER_INVALID` hoặc
`EXAM_IDEMPOTENCY_KEY_REUSED`) hoặc `current` (conflict). 1–20 item, `questionKey` trùng
trong lô → `400 REQUEST_VALIDATION_FAILED`, `questionKey` không có trong snapshot →
`not_found` của riêng item. Attempt đã đóng/hết hạn thì **cả lô** `409` như dưới.

Lỗi (mã máy trong `error.code`; message tiếng Anh giữ nguyên):

| HTTP | `error.code` | Khi nào |
| --- | --- | --- |
| `401` | `UNAUTHORIZED` | Thiếu/sai token |
| `404` | `EXAM_TEST_NOT_FOUND` | Đề không tồn tại, đang nháp, đã lưu trữ hoặc ngoài cửa sổ `availableFrom`/`availableTo` — không lộ đề nháp |
| `409` | `EXAM_TEST_UNAVAILABLE` | Nội dung đề không còn hợp lệ lúc bắt đầu; `details.reasons` dùng cùng bộ mã với bước publish ở A.9c |
| `409` | `EXAM_IDEMPOTENCY_KEY_REUSED` | Cùng `idempotencyKey` đã dùng cho đề khác (`POST` start) hoặc cho câu/body khác (`PUT` answers) |
| `404` | `EXAM_ATTEMPT_NOT_FOUND` | Attempt không tồn tại hoặc không phải của người gọi |
| `404` | `EXAM_QUESTION_NOT_FOUND` | `:questionKey` không khớp `^q\d+$` hoặc không có trong snapshot của attempt (TL-121) |
| `400` | `EXAM_ANSWER_INVALID` | Sai kiểu hoặc sai shape với `snapshot.type`, hoặc sai id option/token: `details.field` theo type (`answer.choice`, `answer.value`, `answer.text`, `answer.order`); thiếu hẳn `answer` → `details.field = answer` |
| `409` | `EXAM_ANSWER_VERSION_CONFLICT` | `expectedVersion` lệch version hiện tại, hoặc `null` khi câu đã có row; `details.current` |
| `409` | `EXAM_ATTEMPT_EXPIRED` | `PUT` (một câu hoặc lô) **hoặc** `POST .../submit` trả mã này khi quá `expiresAt + 5 s` và chính request đó vừa chuyển attempt sang `timed_out`; `GET` cũng chuyển `timed_out` nhưng trả `200`; `media-grants` với attempt `in_progress` quá hạn trả mã này, chỉ đọc và không đổi status (không tự chuyển sang nhánh grant terminal) |
| `409` | `EXAM_ATTEMPT_CLOSED` | Attempt không còn `in_progress`. Với `PUT` (một câu hoặc lô) và `POST .../submit`: `timed_out` hoặc `invalidated` (submit trên bài đã `submitted` → `EXAM_ATTEMPT_ALREADY_SUBMITTED`); với `GET result`/`GET review`: **chỉ** `invalidated` (Q157); với `GET media-grants`: **chỉ** `invalidated` (Q158/Q218 — `submitted`/`timed_out` được cấp grant review). `details.status` |
| `409` | `EXAM_ATTEMPT_ALREADY_SUBMITTED` | Chỉ `POST .../submit`: attempt đã `submitted` và request mang `idempotencyKey` khác; `details.status = "submitted"` (TL-151) |
| `409` | `EXAM_ATTEMPT_NOT_TERMINAL` | Chỉ `GET result`/`GET review`: attempt còn `in_progress` và chưa quá `expiresAt + 5 s`; body chỉ `{code, message}`, không có nội dung bài (Q147) |
| `409` | `EXAM_RESULT_UNAVAILABLE` | Chỉ `GET result`/`GET review`: chấm lỗi (shape đáp án lạ) nên không ghi `Result`; phần timeout lười vừa ghi vẫn commit, lần đọc sau chấm lại. Log `exam.grading.failed` chỉ gồm `attemptId` + tên lỗi (Q156) |
| `400` | `REQUEST_VALIDATION_FAILED` | Body sai: thiếu `isFlagged`/`expectedVersion`/`idempotencyKey`, key không phải UUID, `items` ngoài 1–20 hoặc trùng `questionKey`, hoặc có field thừa; hoặc query của `GET /exam/tests` sai (`levelCode` ngoài 7 mã, `skill`/`sort` lạ, `page`/`limit` ngoài biên), hoặc query của `GET /exam/attempts` sai (`levelCode` ngoài 7 mã, `limit` ngoài 1–50) |

Hành vi Q120: mỗi học viên có **tối đa 1 bài `in_progress` trên mỗi đề** (partial unique index
ở `docs/database/P0_DATA_DICTIONARY.md`); bấm "Bắt đầu" khi đang có bài dở trả lại chính bài
đó (`200`, đồng hồ vẫn chạy tiếp). Bài đang làm còn hạn được trả lại ngay cả khi nội dung đề
đã đổi sau khi bắt đầu (Q121); cổng publish chỉ chạy khi tạo bài mới. Bài `in_progress` đã quá
hạn bị chuyển `timed_out` (event `timed_out`, `metadata.reason = 'expired_on_start'`) rồi tạo
bài mới (`201`); `GET` intro coi bài quá hạn là `activeAttempt: null` và **không** đổi dữ liệu.

Đồng hồ và timeout lười (TL-126/TL-127, F1/F4): thời điểm hiện tại lấy bằng `clock_timestamp()`
của PostgreSQL **sau khi** transaction đã giữ khoá `ExamAttempt` (start: sau khoá User và khoá
attempt ở nhánh đóng; save/GET/media-grants: sau khoá attempt), nên ân hạn được xét đúng lúc
khoá đã nằm trong tay (một save đang chờ khoá sẽ bị xét theo đồng hồ sau khi khoá về tay nó).
Lưu được chấp nhận khi `now < expiresAt + 5 s` (hằng `EXAM_SAVE_GRACE_SECONDS`); quá ngưỡng đó
mà status còn `in_progress` thì `PUT`/`GET` áp dụng timeout lười: `status = timed_out`,
`submittedAt = expiresAt`, `remainingSeconds = 0`, ghi đúng **một** event `timed_out` với
`metadata.reason = 'expired_on_save'` (PUT) hoặc `'expired_on_read'` (GET), rồi PUT trả
`409 EXAM_ATTEMPT_EXPIRED` (lần lưu sau thấy `timed_out` nên trả `409 EXAM_ATTEMPT_CLOSED`).
Riêng start **không** áp ân hạn: qua `expiresAt` là đóng attempt ngay
(`reason = 'expired_on_start'`); ân hạn 5 s chỉ dành cho save đang bay, và save đang giữ khoá
commit trước nên start thấy attempt đã đóng và bỏ qua bước đóng. Mọi chuyển
`in_progress → timed_out` là update có điều kiện `status = 'in_progress'` và chỉ transaction
thắng mới ghi event, nên một attempt có **đúng một** event `timed_out`. `GET` trả `200` với
`status = timed_out`; lần đọc thứ hai không ghi thêm event. `remainingSeconds` không bao giờ âm.

Nộp bài (TL-150…TL-156, Q133/Q134): `POST /exam/attempts/:attemptId/submit` chạy trong **một**
transaction, sau `ExamAttempt FOR UPDATE` lọc `userId` (không thuộc người gọi → `404`). Thứ tự:
(1) replay ledger — event `(attemptId, idempotencyKey)` đã có: type `submitted` → `200` với
`replayed: true` và các con số lấy từ `metadata` của event đó; type khác (`started`/`autosaved`)
→ `409 EXAM_IDEMPOTENCY_KEY_REUSED`; (2) attempt đã `submitted` → `409
EXAM_ATTEMPT_ALREADY_SUBMITTED`; (3) `timed_out`/`invalidated` → `409 EXAM_ATTEMPT_CLOSED`;
(4) quá `expiresAt + 5 s` → timeout lười với `metadata.reason = 'expired_on_submit'`, commit rồi
trả `409 EXAM_ATTEMPT_EXPIRED`; (5) còn lại → update có điều kiện `status = 'in_progress'` sang
`submitted`, set `submittedAt = now`, `remainingSeconds = max(0, floor((expiresAt − now)/1000))`
(Q133: nộp trong 5 s ân hạn vẫn là `submitted`), ghi đúng **một** event `submitted` với
`metadata = { reason: 'user_submit', answeredCount, unansweredCount, flaggedCount }` (không có nội
dung đáp án, điểm hay result — R11). Lần nộp thứ hai với key khác nhận
`EXAM_ATTEMPT_ALREADY_SUBMITTED`; hai request song song tranh khoá attempt nên chỉ một request
đổi được status và ghi event. A2/TL-164: submit **có** chấm điểm — sau event `submitted`, trong
cùng transaction, server ghi đúng một `Result` (`detailJson` + `ResultSkillScore`) và cập nhật
`ExamAttempt.score` (chỉ khi `ExamAttempt.maxScore` khác null); nếu chấm lỗi (shape đáp án lạ)
thì transaction vẫn commit phần chốt bài, **không** ghi `Result`, log `exam.grading.failed` và
để `GET result`/`GET review` chấm lười (Q147/Q156). Với
attempt đã terminal, mọi `PUT` answer tiếp theo (một câu, lô) và `GET media-grants` trả `409
EXAM_ATTEMPT_CLOSED`, còn start tạo attempt mới như Q120. `submittedAt` của bài nộp trong
ân hạn có thể muộn hơn `expiresAt` tối đa 5 s (Q133).

Rate limit của submit (TL-153): `POST /exam/attempts/:attemptId/submit` 10/phút/user, nâng lên
1.000 khi `NODE_ENV=test`; các route exam khác giữ nguyên như §1.

Khoá khi lưu (TL-125, F8d): `ExamAttempt FOR UPDATE` theo `id` đã lọc `userId` (không thuộc
người gọi → `404`), rồi row `ExamAnswer`; đường lưu **không** khoá User/Test/Media. Lần insert
đầu tiên của một câu có FK `questionId` nên PostgreSQL ngầm lấy `FOR KEY SHARE` trên row
`Question` tương ứng, vì vậy lượt lưu đầu tiên của câu đó có thể phải chờ transaction admin
đang sửa câu (`Question FOR UPDATE`). Không có vòng deadlock: start giữ `Question FOR SHARE`,
tương thích với `FOR KEY SHARE`, nên save đang giữ khoá attempt không phải chờ start; còn
admin không bao giờ chờ `ExamAttempt`. Thứ tự hiệu dụng: start = User → Test/Question/Media
(`FOR SHARE`) → ExamAttempt (`FOR UPDATE`, chỉ ở nhánh đóng attempt hết hạn); save/GET =
ExamAttempt (`FOR UPDATE`) → (chỉ lần insert đầu) Question `FOR KEY SHARE`.

Audio phần Nghe (Q387): mỗi section trong `ExamAttemptView.sections[]` có thêm khoá `audio`
`{ mediaId, kind, mimeType, durationMs }` **chỉ khi** là phần Nghe có audio (đóng băng trong
snapshot; lượt cũ và phần khác không có khoá). URL lấy ở `media-grants` như mọi media của bài thi;
không có URL công khai, không lộ storage key. **Mốc phát là `startedAt` của lượt** (đồng hồ
server): vị trí = `serverNow − startedAt`; quá độ dài file thì phần Nghe đã hết. Tải lại trang hay
gọi lại `POST attempts` trả cùng lượt, cùng `startedAt`, nên không phát lại từ đầu. Client lấy độ
dài từ metadata của file. `durationMs` của mọi media trong snapshot là mili giây từ M4.6c Pha B;
lượt thi tạo trước đó còn giữ giá trị **giây**. Server không chặn được việc tải lại byte của file đã cấp quyền trong lúc đang thi; luật
không tua, không nghe lại do player thực thi. Câu Nghe của đề mẫu không có lời thoại trong đề bài;
lời thoại nằm trong `explanation`, chỉ thấy ở review.

Media của bài thi (TL-128/Q158/Q218): `GET /exam/attempts/:attemptId/media-grants` cấp cho
attempt của chính người gọi. Với attempt `in_progress` còn trong cửa sổ `expiresAt + 5 s`,
TTL = `min(remainingSeconds + 60, 300)` giây như cũ; gọi khi đã quá hạn trả `409
EXAM_ATTEMPT_EXPIRED` và **không** đổi status (route chỉ đọc, không áp dụng timeout lười, nên
không tự chuyển sang nhánh terminal trong cùng request). Với attempt đã kết thúc
(`submitted`/`timed_out`), route cấp mọi `mediaId` trong snapshot với **TTL cố định 300 s**
(Q158/Q218), không phụ thuộc đồng hồ; `invalidated` trả `409 EXAM_ATTEMPT_CLOSED`. `grants` dùng
`url` đúng định dạng `/api/v1/media/:id/content?expires&signature` của signer hiện có; media
không còn dùng được thì bỏ khỏi `grants` và chỉ nêu `mediaId` ở `unavailable`. Không mở rộng
`GET /media/:id/access` cho exam.

R11: response dựng theo allowlist từng trường; khi đang thi không bao giờ trả `correctAnswer`,
`explanation`, `acceptedTexts`, `caseSensitive`, `tokenIds`, `optionId`, `isCorrect`,
`contentHash`, `questionId`, `questionVersion`. Sau khi terminal, `GET
/exam/attempts/:attemptId/review` trả `correctAnswer` + `explanation` cho mọi câu (Q148) qua
allowlist riêng của review; result/submit/attempt vẫn không chứa các key đó. Đáp án/giải thích
chỉ có trong snapshot nội bộ (A.9c nói về snapshot của đề; payload snapshot ghi ở
`docs/database/P0_DATA_DICTIONARY.md`).

Token của `arrange_sentence` được xáo (Fisher–Yates, không trùng thứ tự câu đúng) và đánh lại
id `t1…tn` theo vị trí hiển thị **riêng cho từng attempt** ngay khi dựng snapshot (TL-133); id
chỉ có nghĩa trong attempt đó, `correctAnswer.tokenIds` được viết lại theo map id cũ → mới, và
`contentHash` vì thế khác nhau giữa các attempt. Snapshot của attempt đã tạo trước đó giữ
nguyên, không backfill.

Ghi chú: `remainingSeconds = max(0, expiresAt − now)` khi `status = in_progress`; với mọi status
khác (`submitted`, `timed_out`, `invalidated`) trường này luôn `0` (TL-152). `serverNow` theo giờ
server (đồng hồ tính bằng giờ server, Q122); `maxScore = 100 × số phần` (Q118); key câu dạng `q<orderIndex>`
chính là `ExamAnswer.snapshotQuestionKey` (đổi tên thành `questionKey` trong response từ
M4.2b). Rate limit (TL-130): `PUT` một câu 240/phút (môi trường test 1 000), `PUT` lô 60/phút,
`GET` attempt/result/review 60/phút, media-grants 30/phút.

BFF routes của learner exam trên Next.js (`/api/learner/exam/*`, TL-190; tất cả trả `Cache-Control: no-store`, đọc cookie `hsk_learner_session` HttpOnly và xoá cookie khi thiếu phiên hoặc backend trả `401`/`403`, trừ `403 CONSENT_REQUIRED` giữ cookie, M1.7b2 B2a):

| Method | Path BFF | `Origin` same-origin | Mã lỗi chính (`error.code`) |
| --- | --- | --- | --- |
| `POST` | `/api/learner/exam/tests/:testId/attempts` | Bắt buộc (`403 FORBIDDEN` nếu thiếu/lệch) | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 EXAM_TEST_NOT_FOUND`, `409 EXAM_TEST_UNAVAILABLE` \| `EXAM_IDEMPOTENCY_KEY_REUSED` \| `EXAM_ATTEMPT_CLOSED`, `429 RATE_LIMITED`, `503 UPSTREAM_UNAVAILABLE` |
| `GET` | `/api/learner/exam/attempts/:attemptId` | Không bắt buộc | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 EXAM_ATTEMPT_NOT_FOUND`, `429 RATE_LIMITED`, `503 UPSTREAM_UNAVAILABLE` |
| `GET` | `/api/learner/exam/attempts/:attemptId/media-grants` | Không bắt buộc | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 EXAM_ATTEMPT_NOT_FOUND`, `409 EXAM_ATTEMPT_EXPIRED` \| `EXAM_ATTEMPT_CLOSED`, `429 RATE_LIMITED`, `503 UPSTREAM_UNAVAILABLE` (viết lại `grants[].url` thành `src = /api/learner/media/:id/content?expires=...&signature=...`) |
| `PUT` | `/api/learner/exam/attempts/:attemptId/answers/:questionKey` | Bắt buộc (`403 FORBIDDEN`) | `400 VALIDATION_ERROR` \| `EXAM_ANSWER_INVALID` \| `REQUEST_VALIDATION_FAILED`, `401 UNAUTHORIZED`, `404 EXAM_ATTEMPT_NOT_FOUND` \| `EXAM_QUESTION_NOT_FOUND`, `409 EXAM_ANSWER_VERSION_CONFLICT` (`details.current`) \| `EXAM_IDEMPOTENCY_KEY_REUSED` \| `EXAM_ATTEMPT_EXPIRED` \| `EXAM_ATTEMPT_CLOSED`, `429 RATE_LIMITED`, `503 UPSTREAM_UNAVAILABLE` |
| `PUT` | `/api/learner/exam/attempts/:attemptId/answers` | Bắt buộc (`403 FORBIDDEN`) | `400 VALIDATION_ERROR` \| `EXAM_ANSWER_INVALID` \| `REQUEST_VALIDATION_FAILED`, `401 UNAUTHORIZED`, `404 EXAM_ATTEMPT_NOT_FOUND`, `409 EXAM_ATTEMPT_EXPIRED` \| `EXAM_ATTEMPT_CLOSED`, `429 RATE_LIMITED`, `503 UPSTREAM_UNAVAILABLE` |
| `POST` | `/api/learner/exam/attempts/:attemptId/submit` | Bắt buộc (`403 FORBIDDEN`) | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 EXAM_ATTEMPT_NOT_FOUND`, `409 EXAM_ATTEMPT_ALREADY_SUBMITTED` \| `EXAM_IDEMPOTENCY_KEY_REUSED` \| `EXAM_ATTEMPT_EXPIRED` \| `EXAM_ATTEMPT_CLOSED`, `429 RATE_LIMITED`, `503 UPSTREAM_UNAVAILABLE` |
| `GET` | `/api/learner/exam/attempts/:attemptId/result` | Không bắt buộc | `400 VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 EXAM_ATTEMPT_NOT_FOUND`, `409 EXAM_ATTEMPT_NOT_TERMINAL` \| `EXAM_ATTEMPT_CLOSED` \| `EXAM_RESULT_UNAVAILABLE`, `429 RATE_LIMITED`, `503 UPSTREAM_UNAVAILABLE` |

Ghi chú BFF: danh sách đề (`/learn/exam` → `GET /exam/tests`), giới thiệu đề (`/learn/exam/:testId` → `GET /exam/tests/:testId`), lịch sử thi (`/learn/exam/history` → `GET /exam/attempts`), xem lại bài (`/learn/exam/attempts/:attemptId/review` → `GET /exam/attempts/:attemptId/review`) và trang kết quả SSR (`/learn/exam/attempts/:attemptId/result` → `GET /exam/attempts/:attemptId/result` + `GET /exam/attempts/:attemptId/review`) đọc trực tiếp từ backend ở phía server, không qua route BFF.

### A.10 Admin Media Library và Ingestion (admin)

Response có `Cache-Control: no-store`.

| Method | Path | Input | `data` | Status |
| --- | --- | --- | --- | --- |
| `GET` | `/admin/cms/media` | `type?` (audio/image/pdf/video), `processingStatus?`, `lifecycle?` (active/archived), `dataSourceId?`, `page`, `limit` | `MediaAdmin[]` + `meta` (thêm `meta.ingestionEnabled: boolean` = `MEDIA_INGESTION_ENABLED`, không lộ cấu hình khác); sort `updatedAt DESC, id DESC` | 200 |
| `GET` | `/admin/cms/media/:mediaId` | — | `MediaAdmin` + `usage: { lessonExercises: [{ id, lessonId, topicId, prompt, status }] (≤50), counts: { lessonExercises, otherContent } }` | 200 |
| `POST` | `/admin/cms/media/:mediaId/quarantine` | — | `{ idempotent, media }`; đã archived → `409` | 201 |
| `POST` | `/admin/cms/media/:mediaId/archive` | — | `{ idempotent, media }` | 201 |
| `POST` | `/admin/cms/media/ingestions?dataSourceId=[&altText=]` | `multipart/form-data`, đúng một field `file` ≤10 MiB (JPEG/PNG/MP3/WAV); header `Idempotency-Key` 32–128; `altText` tuỳ chọn ≤1000 ký tự, không rỗng, lưu vào `Media.metadata.altText` (bất biến, nằm trong fingerprint idempotency; Q350) | `{ idempotent, media: { id, type, mimeType, size, processingStatus } }` | 201 |
| `GET` | `/admin/cms/media/ingestions` | `page`, `limit` (mặc định 20, ≤100) | `MediaIngestionAdmin[]` + `meta` phân trang; sort `startedAt DESC, id DESC` | 200 |
| `POST` | `/admin/cms/media/ingestions/:ingestionId/cleanup` | — | `{ ingestionId, cleanupCompleted: true }` hoặc `{ ingestionId, cleanupCompleted: false, settling: true }` | 201 |

`MediaAdmin`: `{ id, filename, type, mimeType, size, duration, processingStatus, lifecycle,
usageCount, dataSourceId, uploadedById, updatedById, deletedAt, createdAt, updatedAt,
dataSource: { id, code, name, version } }` — không URL, storageKey, checksum.

`MediaIngestionAdmin` (M5.2b, TL-46/TL-47): `{ id, status, failureCode, filename, size,
dataSource: { id, code, name, version }, startedAt, processingStartedAt, cleanupRequiredAt,
cleanupAttempts, cleanupLastAttemptAt, cleanupAvailable }`. Chỉ liệt kê lượt cần đối soát:
`status = 'cleanup_required'`, hoặc `status = 'processing'` có `processingStartedAt` cũ hơn
15 phút (cùng điều kiện với metric `hsk_media_stuck_processing`, hằng
`MEDIA_INGESTION_STUCK_PROCESSING_SQL`); `failed`/`rejected`/`completed` không hiện.
`cleanupAvailable` = `cleanup_required` và provider storage của bản ghi trùng adapter hiện tại.
Không trả `storageKey`, `processingToken`, `idempotencyKeyHash`, `requestFingerprint`,
`checksum`, `storageProvider`, `source*Snapshot`, `cleanupAbsentObservedAt`, `actorId`,
`mediaId`, `declaredMimeType`, `validatedMimeType`. Không gắn cờ ingestion: danh sách và
cleanup vẫn chạy khi `MEDIA_INGESTION_ENABLED=false` (ADR-005). Route khai báo trước
`/admin/cms/media/:mediaId`.

Ingestion: `MEDIA_INGESTION_ENABLED=false` → từ chối; giới hạn concurrency trong
process qua `MEDIA_INGESTION_MAX_CONCURRENCY` (1–16, mặc định 4): khi đầy slot → drain
có giới hạn; quá giới hạn hoặc quá hạn thì trả `503` rồi đóng; request không có body
thì trả `503`. `503` có `error.code` `MEDIA_INGESTION_BUSY`, `Retry-After: 1` và
`Connection: close`; 5 request/admin/phút → `429`; quá size → `413` `error.code`
`UPLOAD_TOO_LARGE`; multipart hỏng → `400` `error.code` `MULTIPART_INVALID`; client
ngắt trong khi upload body → client không nhận được response (kết nối đã đóng); không tạo
bản ghi ingestion; upload timeout → `408` `MEDIA_UPLOAD_TIMEOUT`; file bị reject →
`400/422` (nguồn thiếu giấy phép → `422` `MEDIA_SOURCE_NOT_APPROVED`); `409` có `error.code`:
`IDEMPOTENCY_KEY_IN_USE` (cùng key khác request), `MEDIA_INGESTION_IN_PROGRESS` (đang xử lý),
`IDEMPOTENCY_KEY_RENEWAL_REQUIRED` (key đã qua dọn dẹp storage, cần key mới),
`MEDIA_STORAGE_PROVIDER_MISMATCH` (provider storage của bản ghi khác adapter); message tiếng Anh
giữ nguyên; scanner/storage timeout →
`503`. Sau khi đã nhận đủ body, client ngắt kết nối không huỷ công việc (việc tiếp tục
hoàn tất trong nền và retry với cùng `Idempotency-Key` được replay `201` với
`idempotent: true`). Pipeline: claim → sharp/music-metadata → ClamAV → reserve → put →
finalize. Chi tiết ADR-005 và runbook.

### A.11 Media signed access

| Method | Path | Auth | Response |
| --- | --- | --- | --- |
| `GET` | `/media/:mediaId/access` | JWT (admin, hoặc learner khi media được một exercise public tham chiếu: cùng điều kiện với route attempts, xem dưới bảng; hoặc media `image` là ảnh bìa của bài ready, hay ảnh của Word published thuộc một bài ready, Q350; hoặc media `audio` là audio của Word public trong từ điển hay Word published thuộc một bài ready, M2.13c2; hoặc media `audio` là `audioMediaId` của một block `dialogue` trong Topic published, chưa xoá, thuộc bài ready, M2.13d, hay của một block `text` trong Topic `key_text` cùng điều kiện, M2.13g; hoặc media `image` của câu placement của chính learner khi flag `PLACEMENT_ENABLED` bật: câu đang chờ của bài `in_progress` còn hạn, hay câu bất kỳ của bài `completed`, M2.3a Pha B, A.6b); 120/phút/user | `200` `data: { expiresAt, url }`; `url` tương đối `/api/v1/media/:id/content?expires=&signature=`; không đủ quyền → `403`; media không ready → `404` |
| `GET` | `/media/:mediaId/content?expires=<unix>&signature=<64 hex>` | public (capability URL; TTL learner cố định 300 giây, admin theo `MEDIA_ACCESS_TTL_SECONDS` 60–600 giây, mặc định 300); 60/phút/grant và 600/phút/IP | bytes thô, không envelope, với `Content-Type`, `Content-Length`, `Accept-Ranges: bytes`, `Content-Disposition: inline`, `Cache-Control: private, no-store`, `nosniff`, `X-Request-ID`. Một range `bytes` hợp lệ → `206` với `Content-Range: bytes s-e/size`; range ngoài kích thước → `416` envelope JSON (`error.code` `MEDIA_RANGE_NOT_SATISFIABLE`) kèm `Content-Range: bytes */size`; header hỏng, nhiều range hoặc unit khác → `200` cả file. Lỗi khác vẫn là envelope JSON: grant sai/hết hạn → `403` (xét trước Range); `429` của backend; `503` với `error.code` `MEDIA_STORAGE_UNAVAILABLE` / `MEDIA_STORAGE_PROVIDER_MISMATCH` / `MEDIA_STORAGE_INTEGRITY_ERROR` |

Learner chỉ nhận grant khi có ít nhất một `LessonExercise` dùng media thoả đúng predicate
của route attempts (`PUBLIC_LESSON_EXERCISE_WHERE` + `buildAnyLessonReadyWhere()`): exercise
published, chưa soft-delete, loại public (listening_choice, dictation, speaking_repeat thì media audio ready), topic
(nếu có) published; lesson published, chưa soft-delete, có ít nhất một topic hoặc story
published, và có Level published chưa xoá, hoặc không có Level mà unit và course đều
published, chưa xoá (ADR-009). Ảnh bìa, ảnh của Word, audio của Word thuộc bài và audio
bài khoá dùng cùng điều kiện "bài ready" này (M2.13e), như `GET /learning/lessons/:id` và
route activity. Audio bài khoá chỉ cấp khi topic chứa nó còn hiện: khoá tắt `keyTextVisible` →
`403` (Q363), trừ khi cùng media còn được một topic hiện khác dùng. Grant đã cấp trước khi tắt
vẫn dùng được tới hết TTL (tối đa 5 phút). Bài tập gắn topic bị ẩn cũng không còn cấp grant.
Admin không đổi.

Rate limit route content: bucket `default` khoá theo `grant:<sha256(mediaId:expires:signature)>`
(không chứa chữ ký gốc) khi `mediaId`, `expires`, `signature` đúng dạng và
`now ≤ expires ≤ now + max(TTL learner, TTL admin) + 60`; ngược lại khoá theo IP. Throttler
riêng `mediaContentIp` giữ trần 600/phút/IP chỉ cho route này. Ở edge, nginx thêm
`limit_req` 20 req/giây/địa chỉ, burst 200, trả `429` có `Cache-Control: private, no-store`; body
429 của edge là trang lỗi HTML của nginx, không phải envelope JSON.

Signature = HMAC-SHA256 trên `method`, canonical path, `expiresAt`, checksum; so sánh
timing-safe; body được hash lại trước khi trả. Grant luôn ký bằng `MEDIA_SIGNING_SECRET`;
khi xoay secret, đặt secret cũ vào `MEDIA_SIGNING_SECRET_PREVIOUS` (chỉ dùng để verify)
cho tới khi hết TTL dài nhất rồi gỡ, nên URL đã phát không gãy giữa chừng. Grant vẫn chưa
gắn user (phần còn lại của finding B-07).

### A.12 Frontend BFF (same-origin Next.js)

Không thay base URL backend, không phải generic proxy. Mọi route mutation kiểm exact
`Origin`. Cookie `hsk_admin_session`: HttpOnly, SameSite=Lax, Path=/, Secure ở
production, `Max-Age ≤ JWT exp`. Fetch tới backend `no-store`, timeout 8 giây, chỉ trả
safe error kind/message/requestId. BFF parse envelope §1 của backend bằng zod
(`frontend/src/lib/api/backend-envelope.ts`; thiếu `meta.requestId` hay sai shape thì
request thất bại an toàn: route admin `503`, session login `500` và không set cookie) rồi trả browser shape riêng không đổi: `{ success: true, data }`, list
thêm `meta` là object phân trang; `meta` của backend không ra browser.

| Route | Method | Mục đích |
| --- | --- | --- |
| `/api/session/login` | `POST` | Origin + credentials → backend login → set cookie; response không có token |
| `/api/session/logout` | `POST` | Origin → xoá cookie |
| `/api/session/recover` | `POST` | Xoá cookie khi backend trả 401/403 (fail-closed) |
| `/api/session/me` | `GET` | Đối chiếu cookie với `/auth/me`. Chỉ xoá cookie khi backend trả 401/403; 5xx, timeout hay body sai giữ cookie và trả `503` (502/503/504) hoặc `500` (E-01). Không có UI consumer; Playwright dùng để kiểm header bảo mật |
| `/api/admin/media/:id/quarantine`, `/archive` | `POST` | Mutation an toàn có Origin check; UI dùng |
| `/api/admin/media/ingestions/:ingestionId/cleanup` | `POST` | Dọn dẹp lượt tải (M5.2b, TL-50): kiểm `Origin` → 403, id `^[1-9]\d{0,9}$` và ≤ 2 147 483 647 → 400, cookie admin → 401 rồi `POST` không body tới backend; thành công trả `201` + `no-store`; giữ status và `code` lỗi của backend (`503` `MEDIA_CLEANUP_REQUIRED`/`MEDIA_CLEANUP_OUTCOME_UNKNOWN`, `409`); lỗi khác hay phản hồi lệch shape → `503` |
| `/api/admin/media/:id/access`, `/content` | `GET` | Xem trước media ở trang chi tiết (TL-54): cùng handler với `/api/learner/media/:id/*` nhưng đọc cookie `hsk_admin_session` và trả `src` `/api/admin/media/:id/content?expires=&signature=`; TTL grant admin = `MEDIA_ACCESS_TTL_SECONDS` |
| `/api/admin/exercise-imports/preview` | `POST` | Preview nhập bài tập (M5.1b2): kiểm `Origin` → 403, cookie admin → 401, body > 102 400 byte → 413, JSON hỏng → 400 rồi chuyển tiếp `/admin/cms/exercise-imports/preview`; giữ `code`/`details` của backend |
| `/api/admin/videos`, `/api/admin/videos/:videoId` (`PATCH`), `/subtitles/parse`, `/subtitles/preview`, `/subtitles/draft-from-youtube`, `/:videoId/revisions`, `/:videoId/revisions/:revisionId/reviews`, `/:videoId/revisions/:revisionId/publish`, `/:videoId/archive` | `POST`/`PATCH` | Video CMS (M3.8a Pha B, A.8c/A.8d): kiểm `Origin` → 403, id `^[1-9]\d{0,9}$` và ≤ 2 147 483 647 → 400, cookie admin → 401, body > 102 400 byte (như giới hạn JSON của backend; `Content-Length` khai báo hoặc đọc thật) → `413 PAYLOAD_TOO_LARGE` (M3.8b C0 V1), JSON hỏng hay Zod strict sai → 400, rồi chuyển tiếp. Trả `{ videoId, revisionId?, idempotent }`, `{ idempotent }` (đánh giá) hoặc `{ lines, words }` (tách SRT/xem trước; bản nháp YouTube thêm `issues`, BFF chờ tối đa 190 giây); giữ status và `code` của backend. Màn soạn đo `TextEncoder` trên đúng JSON sẽ gửi (gửi duyệt, xem trước, tách SRT) và chặn trước với câu "Bản sửa vượt 100 KB. Hãy rút gọn nghĩa hoặc chia video thành nhiều phần." |
| `/api/admin/videos/dictionary?q=` | `GET` | Bộ chọn gắn tay (Q467): cookie admin → 401, `q` 1–64 ký tự sau trim → 400, rồi `GET /dictionary?query=`; trả `[{ wordId, hanzi, pinyin, meaningVi, levelCode }]` (chỉ từ công khai) |
| `/api/admin/exercise-imports` | `POST` | Commit nhập bài tập: như route preview, thêm header `Idempotency-Key` bắt buộc đúng `IDEMPOTENCY_KEY_PATTERN` (sai/thiếu → 400) và body > 102 400 byte → 413; chuyển key qua `RequestOptions.idempotencyKey` |
| `/api/admin/word-imports/preview`, `/api/admin/word-imports` | `POST` | Nhập từ vựng (M5.4, A.8k): như hai route nhập bài tập; preview chuyển thêm `newWords`, `updatedWords`, `unchangedWords`, `hanVietKept` |
| `/api/learner/content-reports` | `GET`, `POST` | M5.6 (Q519): cookie học viên. `GET ?page=` trả `{ items, total }`, 10 dòng mỗi trang; `POST` kiểm Origin, body và cặp loại lỗi × nội dung, rồi gọi A.16. Giữ mã `CONTENT_REPORT_DAILY_LIMIT` để phân biệt với throttle (cùng `429`) |
| `/api/learner/content-reports/:id/appeal` | `POST` | M5.7: gửi khiếu nại; giữ các mã `409` của A.16 |
| `/api/admin/content-reports/:id/status`, `…/:id/appeal/status` | `PATCH` | M5.6, M5.7: cookie admin, Origin; body dựng lại từ `status`, `outcome`, `reply`; giữ mã lỗi của backend. Danh sách và chi tiết đọc bằng Server Component |
| `/api/admin/dashboard/export?from=&to=` | `GET` | "Xuất báo cáo" (M5.5): cookie admin → 401, chỉ chuyển `from`/`to` tới `/admin/dashboard`, giữ `400`/`403` của backend. Trả CSV UTF-8 có BOM, `attachment`, `no-store`: cùng các số của trang, không có bảng hoạt động. Ô chữ mở đầu bằng `=`, `+`, `-`, `@` được thêm dấu nháy đơn |
| `/api/admin/users/:id/role` | `PATCH` | Đổi vai trò (M5.3, TL-70): kiểm `Origin` → 403, id `^[1-9]\d{0,9}$` và ≤ 2 147 483 647 → 400, cookie admin → 401, JSON body 400 nếu không phải object có `role` là `user`/`admin`; chỉ chuyển tiếp đúng `{ role }`, trả `200` + `no-store`, giữ `code` lỗi backend |
| `/api/admin/users/:id/suspend` | `POST` | Khoá tài khoản (M5.3): như route role, body phải có `reason` là string (backend tự trim/kiểm 1–500 → 400); chỉ chuyển tiếp đúng `{ reason }`, trả `201` + `no-store`, giữ `code` lỗi backend |
| `/api/admin/users/:id/unsuspend` | `POST` | Mở khoá (M5.3): như route role nhưng không đọc body, chuyển tiếp `POST /admin/users/:id/unsuspend`, trả `201` + `no-store`, giữ `code` lỗi backend |
| `/api/admin/users/:id/deletion-request` | `POST` | Xoá tài khoản dưới 16 tuổi (M1.7d, Q203–Q208): kiểm `Origin` → 403, id `^[1-9]\d{0,9}$` và ≤ 2 147 483 647 → 400, cookie admin → 401, body phải đúng object một khoá `{ reason: 'under_age' }` (body khác → 400 và **không** gọi backend); chỉ chuyển tiếp đúng `{ reason: 'under_age' }`, trả `201` + `no-store`, giữ `code` lỗi backend (`ADMIN_SELF_ACTION_FORBIDDEN`, `LAST_ADMIN_REQUIRED`, `USER_NOT_FOUND`, `USER_NOT_MODIFIABLE`, `USER_DELETION_ALREADY_DUE`); `data` trả `{ requestId, scheduledAt, initiatedBy: 'admin' }` kể cả replay/escalate |

Trang admin đọc dữ liệu bằng Server Component gọi thẳng backend (`exercise-service.ts`,
`media-service.ts`), không qua BFF route. Bốn route `GET` `/api/admin/exercises`,
`/api/admin/exercises/:id`, `/api/admin/media`, `/api/admin/media/:id` không có consumer
nên đã bị xoá (H.14, E-01) để thu hẹp bề mặt tấn công; thêm lại route đọc cho client
component phải kèm redact `answer`/snapshot và `media.url` cùng test. Layout admin không
render lại khi điều hướng client, nên mỗi trang admin tự map lỗi backend `401` → login và
`403` → `/forbidden`.

Hai route import trả lỗi theo envelope BFF (`failure(status, code, details)`), nên `422`
giữ `error.details.errors`, `409` giữ status và `413` được UI dịch thành câu tiếng Việt
("Tệp tối đa 90 KB." cho tệp người dùng chọn; body BFF lớn hơn 100 KB không lộ message thô).

Route preview (Z1): giữ tối đa 100 lỗi ĐẦU theo thứ tự backend trong `data.errors`, thêm
`data.errorsTotal` là tổng số lỗi thật; UI hiện "Hiện 100 lỗi đầu trong N lỗi." khi
`errorsTotal > 100`. Thiếu/sai `Idempotency-Key` ở route commit trả `400`
`error.code = INVALID_IDEMPOTENCY_KEY`. Kiểm `Content-Length > 102 400` chạy trước khi đọc
body (Z12), vẫn giữ kiểm theo độ dài thật sau khi đọc cho request không có header.

### A.13 Admin Users và Audit (admin)

Response có `Cache-Control: no-store`. Cả 6 route yêu cầu JWT admin: thiếu/sai token
→ `401`, role `user` → `403`.

| Method | Path | Input | `data` | Status |
| --- | --- | --- | --- | --- |
| `GET` | `/admin/users` | `role?` (`user`/`admin`), `status?` (`active`/`suspended`/`deletion_pending`), `q?` ≤100 ký tự sau trim, `page`, `limit` | `AdminUser[]` + `meta` phân trang; sort `createdAt DESC, id DESC` | 200 |
| `PATCH` | `/admin/users/:id/role` | `{ role: 'user' \| 'admin' }` | `AdminUser` | 200 |
| `POST` | `/admin/users/:id/suspend` | `{ reason: string }` 1–500 ký tự sau trim | `AdminUser` | 201 |
| `POST` | `/admin/users/:id/unsuspend` | — | `AdminUser` | 201 |
| `POST` | `/admin/users/:id/deletion-request` | `{ reason: 'under_age' }` (enum một giá trị; không có `note`) | `AdminDeletionRequest` | 201 |
| `GET` | `/admin/audit-logs` | `targetType?`, `targetId?` (≤64 ký tự sau trim), `page`, `limit` | `AdminAuditLog[]` + `meta` phân trang; sort `createdAt DESC, id DESC` | 200 |

`AdminUser`: `{ id, email, name, role, status, lastLoginAt, createdAt }` — không bao giờ
trả `password`, `failedLoginAttempts`, `lockUntil` hay token.

`AdminDeletionRequest`: `{ requestId: number, scheduledAt: string, initiatedBy: 'admin' }` —
response của route xoá do admin khởi tạo; `initiatedBy` luôn `'admin'`, kể cả khi hàng bắt
đầu là request user rồi được escalate.

- Mặc định `GET /admin/users` loại `status = 'anonymized'` và mọi bản ghi đã có
  `deletedAt`. `status=deletion_pending` là cách duy nhất thấy bản ghi chờ xoá (bản ghi
  này đã có `deletedAt` do yêu cầu xoá đặt trước đó).
- `q` tìm ILIKE trên `email` hoặc `name`; `%`, `_`, `\` được escape để khớp literal; `q`
  rỗng sau trim coi như không lọc. `role`, `status` ngoài danh sách trên, `q` >100 ký tự
  hay query lạ → `400 REQUEST_VALIDATION_FAILED`.
- `:id` qua `ParsePositiveSafeIntegerPipe`: không phải số nguyên dương
  `1..2147483647` → `400`. Id không tồn tại hoặc user đã anonymized → `404`.

`AdminAuditLog`: `{ id, createdAt, action, actor: { id, name, email } | null, targetType,
targetId, target: { email } | null, reason, roleChange }`.

- `id` là chuỗi vì `AuditLog.id` là PostgreSQL bigint.
- `actor` null khi hành động do hệ thống thực hiện.
- `target` chỉ có khi `targetType` là user (không phân biệt hoa/thường, vì audit cũ ghi
  `User`) và user đó chưa anonymized; ngược lại `null`.
- `reason` chỉ với `user.suspended` và `account.deletion_requested_by_admin`;
  `roleChange: { from, to } | null` chỉ với
  `user.role_changed` (TL-67a — ngoại lệ duy nhất cho quy tắc cấm trả summary, chỉ hai giá
  trị role). Không trả `ipAddress`, `userAgent`, `beforeSummary`, `afterSummary` hay bất kỳ
  phần nào khác của summary.
- Lọc `targetType` so khớp chính xác chuỗi đã lưu (audit cũ có thể là `User`).

Ghi audit (TL-66): action `user.role_changed`, `user.suspended`, `user.unsuspended`,
`account.deletion_requested_by_admin` (M1.7d); `targetType = 'user'`, `targetId` là chuỗi
id, `actorId` là admin thực hiện, `correlationId` = request id,
`beforeSummary`/`afterSummary` chỉ chứa `{ role }` hoặc `{ status }` (+ `{ reason }` với
`user.suspended` và `account.deletion_requested_by_admin`). Với
`account.deletion_requested_by_admin`, `afterSummary` chỉ gồm
`{ requestId, initiatedBy: 'admin', reason: 'under_age', scheduledAt, escalated }`;
`beforeSummary` là `{ status }` của target trước khi đổi — khi escalate một request do user
khởi tạo, `beforeSummary` là `{ status: 'deletion_pending', initiatedBy: 'user' }`; lý do
free-text cũ của user **không** được đưa vào audit. Không ghi IP/UA/PII.

Nghiệp vụ:

- Mọi mutation chạy trong một transaction, mở đầu bằng `pg_advisory_xact_lock` trên một
  key hằng dùng chung; phép đếm "admin active cuối cùng" chạy trong cùng transaction đó.
  Mọi `UPDATE` đều có điều kiện trạng thái trong `WHERE` (row lock trên user mục tiêu).
- TL-76: ngay sau `pg_advisory_xact_lock`, mutation đọc lại hàng actor bằng
  `SELECT … FROM "User" WHERE id = <actorId> FOR UPDATE`; actor phải có `role='admin'`,
  `status='active'`, `deletedAt IS NULL`. Không đạt → `403 FORBIDDEN`, message
  `Insufficient role.` (giống RolesGuard), không UPDATE và không ghi audit. Nhờ vậy request
  của admin vừa bị hạ quyền/khoá trong lúc đang xử lý sẽ fail closed thay vì commit.
- `PATCH role`: chỉ user `active` hoặc `suspended` mới đổi được. Tự đổi role của chính
  mình → `409 ADMIN_SELF_ACTION_FORBIDDEN` (kể cả khi gửi đúng role hiện tại). Hạ quyền
  admin `active` cuối cùng → `409 LAST_ADMIN_REQUIRED`. Gửi đúng role hiện tại → `200`,
  không ghi audit. Hạ quyền admin đang `suspended` không bị chặn bởi luật admin cuối.
- `POST suspend`: chỉ `active` → `suspended`; mọi `UserSession` chưa bị thu hồi của user
  nhận `revokedAt` trong cùng transaction nên access token cũ nhận `401` ngay lần request
  kế tiếp. Tự khoá mình → `409 ADMIN_SELF_ACTION_FORBIDDEN`. Khoá admin `active` cuối
  cùng → `409 LAST_ADMIN_REQUIRED`.
- `POST unsuspend`: chỉ `suspended` → `active`; không mở khoá tài khoản
  `deletion_pending`/`anonymized`.
- `POST /admin/users/:id/deletion-request` (M1.7d, Q203–Q208): admin mở luồng xoá M1.7c cho
  tài khoản dưới 16 tuổi. Body **chỉ** `{ reason: 'under_age' }` (enum một giá trị,
  whitelist; field lạ như `note` → `400 REQUEST_VALIDATION_FAILED`). Luôn trả `201` với
  `{ requestId, scheduledAt, initiatedBy: 'admin' }` — kể cả replay idempotent và escalate.
  Lock order trong transaction: `pg_advisory_xact_lock` → actor `FOR UPDATE` → target `User`
  `FOR UPDATE` → request `FOR UPDATE`.
  - Target `active`/`suspended` chưa có request `requested`: tạo request
    `initiatedBy = 'admin'`, `actorId` = admin gọi, `reason = 'under_age'`,
    `scheduledAt = now + 7 ngày`; user chuyển `deletion_pending` + `deletedAt`, thu hồi mọi
    `UserSession` chưa revoke, xoá `PasswordResetToken`/`EmailVerificationToken` chưa dùng
    (đúng hình dạng M1.7c); enqueue `privacy.anonymize-account` (`startAfter = scheduledAt`,
    `singletonKey = 'anonymize:<id>'`) và `mail.account-deletion-scheduled`
    (`singletonKey = 'deletion-mail:<id>'`) trong cùng transaction.
  - Target `deletion_pending` với request `initiatedBy = 'user'` chưa quá hạn: escalate tại
    chỗ (conditional `UPDATE ... WHERE "initiatedBy" = 'user' AND status = 'requested'`), giữ
    nguyên `scheduledAt`, không enqueue lại anonymize; enqueue mail đính chính
    `singletonKey = 'deletion-mail:<id>:admin'`.
  - Request đã `initiatedBy = 'admin'`: idempotent — trả cùng `requestId`/`scheduledAt`,
    không thêm job/audit.
  - Request `requested` đã quá hạn (`scheduledAt <= CURRENT_TIMESTAMP`) →
    `409 USER_DELETION_ALREADY_DUE`.
  - Trạng thái request/tài khoản không khớp lifecycle (ví dụ target `active`/`suspended` đã có
    request `requested`, hoặc `deletion_pending` không có request `requested`) →
    `409 USER_NOT_MODIFIABLE` (fail-closed; đây là state service không tạo ra).
  - Tự xoá chính mình → `409 ADMIN_SELF_ACTION_FORBIDDEN`. Target là admin trong khi chỉ còn
    một admin `active` (trường hợp gặp được: target admin đang `suspended`) →
    `409 LAST_ADMIN_REQUIRED`. Không đổi `GET /admin/users` (Q208); không có endpoint admin
    huỷ request (Q206); escalate giữ `scheduledAt` (Q207).
  - Mail của request admin (Q204/Q205) không có link `/login`, không có câu huỷ hay câu mời
    đăng nhập lại; chỉ nêu ngày ẩn danh và một dòng liên hệ trỏ
    `${APP_PUBLIC_URL}/privacy` mục 11 (không thêm config). Mail của request user giữ nguyên
    từng byte, gồm link huỷ qua đăng nhập.

Lỗi (mã máy trong `error.code`; message tiếng Anh giữ nguyên từng chữ):

| `error.code` | HTTP | Khi nào |
| --- | --- | --- |
| `USER_NOT_FOUND` | 404 | Id không tồn tại hoặc user đã anonymized |
| `ADMIN_SELF_ACTION_FORBIDDEN` | 409 | Admin tự đổi role hoặc tự khoá tài khoản mình |
| `USER_NOT_MODIFIABLE` | 409 | Đổi role user không ở trạng thái `active`/`suspended` (vd `deletion_pending`), hoặc request xoá/trạng thái tài khoản không khớp lifecycle (M1.7d, fail-closed) |
| `LAST_ADMIN_REQUIRED` | 409 | Hạ quyền hoặc khoá admin `active` cuối cùng |
| `USER_NOT_ACTIVE` | 409 | Khoá user không ở trạng thái `active` |
| `USER_NOT_SUSPENDED` | 409 | Mở khoá user không ở trạng thái `suspended` |
| `USER_DELETION_ALREADY_DUE` | 409 | Request `requested` đã quá `scheduledAt` nên không tạo/escalate được |
| `FORBIDDEN` | 403 | Token không phải admin |
| `UNAUTHORIZED` | 401 | Thiếu/sai token |
| `REQUEST_VALIDATION_FAILED` | 400 | `:id`, body hoặc query sai shape/giới hạn (chi tiết như §1) |

### A.14 Chat AI — cổng (M7.4c3, feature flag)

Đặc tả: [../ai/chat-spec.md](../ai/chat-spec.md) §1, §4–§6, §8 và
[ADR-010](../adr/ADR-010-AI-CHAT-GEMINI.md). Envelope §1. Mọi
response của các route dưới đây, kể cả lỗi từ guard (`401`, `403`, `404`, `429`), có
`Cache-Control: no-store`. `userId` luôn lấy từ JWT. `:id` qua `ParsePositiveSafeIntegerPipe`
(sai → `400 BAD_REQUEST`). Rate limit mặc định §1 (120 req/phút mỗi route và user).

**Ai dùng được (Q393).** Chat "khả dụng" với một tài khoản khi cả ba đúng: `AI_CHAT_ENABLED=true`
(đọc một lần lúc khởi động), có dòng `AiChatAccess` với `revokedAt = null`, và tài khoản `active`,
chưa soft-delete. Quy tắc nằm ở một chỗ (`AiAccessService.findAccess`).

**Thứ tự kiểm** (chat-spec §1.2):

| Nhóm route | Guard theo thứ tự | Không đạt |
| --- | --- | --- |
| `GET /ai/status`, xem và xoá lịch sử | JWT | `401` |
| `POST /ai/messages/:id/feedback`, `PUT /ai/settings` | flag (trước JWT) → JWT → quyền → validate body | `404 AI_CHAT_NOT_AVAILABLE` (không cần token) → `401` → `404 AI_CHAT_NOT_AVAILABLE` → `400` |
| `POST /ai/chat` | flag (trước JWT) → JWT → quyền, rồi các bước 4–8 ở mục "Gửi tin" dưới đây | như dòng trên, rồi theo bảng lỗi của mục đó |
| `/admin/users/:id/ai-access`, `/admin/ai/*` | JWT → role `admin` | `401` → `403 FORBIDDEN`; **không** phụ thuộc flag |

Tài khoản không có quyền nhận cùng `404` dù body hợp lệ hay không. Route xem và xoá lịch sử
**không** phụ thuộc flag, quyền hay kill switch (người học luôn xoá được dữ liệu của mình). Hai
route `DELETE` có `@AllowWithoutConsent()` nên chạy được cả khi người học chưa đồng ý phiên bản điều
khoản hiện hành; `GET /ai/status`, xem lịch sử và mọi route AI khác vẫn đi qua interceptor consent
toàn cục (`403 CONSENT_REQUIRED`, A.3b).

#### Học viên

| Method | Path | Input | `data` | Status |
| --- | --- | --- | --- | --- |
| `GET` | `/ai/status` | — | `AiStatus` | `200` |
| `GET` | `/ai/conversations` | `cursor?`, `limit?` | `{ items: AiConversation[], nextCursor }`, mới nhất trước (`id` giảm dần) | `200` |
| `GET` | `/ai/conversations/:id/messages` | `cursor?`, `limit?`, `order?` | `{ items: AiMessage[], nextCursor }`; `order=asc` (mặc định): cũ nhất trước (`id` tăng dần); `order=desc`: mới nhất trước | `200`; của người khác hoặc không tồn tại → `404 AI_CONVERSATION_NOT_FOUND` |
| `DELETE` | `/ai/conversations/:id` | — | `null` | `200`, idempotent: hội thoại không tồn tại hay của người khác cũng trả đúng như vậy và không xoá gì |
| `DELETE` | `/ai/conversations` | — | `null` | `200`, xoá mọi hội thoại của người gọi; idempotent |
| `POST` | `/ai/messages/:id/feedback` | `{ rating, reason?, note? }` | `{ messageId, rating, reason, note }` | `201` (gửi lại cũng `201`) |
| `PUT` | `/ai/settings` | `{ tutorEnabled: boolean }` | `{ tutorEnabled }` | `200` |

`AiStatus`:

- Không khả dụng (flag tắt, chưa được cấp, đã thu hồi, hoặc kill switch trong database tắt:
  `AiRuntimeState.enabled = false`): đúng `{ "available": false }`. Nếu người
  gọi vẫn còn hội thoại thì thêm `"hasHistory": true` để Hồ sơ hiện mục xoá lịch sử. Không field
  nào khác.
- Khả dụng: `{ available: true, tutorEnabled, used, limit, remaining, resetsAt, pausedUntil? }`.
  `used` là `AiUsageDay.used` của **ngày địa phương** theo `UserProfile.timezone` (mặc định
  `Asia/Ho_Chi_Minh`); `limit` = `AI_DAILY_TURNS` (mặc định 10, Q390); `remaining = max(0, limit −
  used)`; `resetsAt` là nửa đêm địa phương kế tiếp (ISO, UTC); `pausedUntil` chỉ có khi
  `AiRuntimeState.blockedUntil` còn ở tương lai (hết hạn mức chung của provider, chat-spec §5).
  Khi kill switch trong database tắt, route này trả dạng "không khả dụng" ở trên và
  `POST /ai/chat` trả `503 AI_DISABLED`. Trước khi đọc `used`, route này hoàn mọi lượt của người
  gọi còn `reserved` quá 2 phút (chat-spec §4), mỗi lượt đúng một lần.

Phân trang cursor (khác `page`/`limit` của §1, không có `meta.pagination`): `limit` 1..100 mặc định
20; `cursor` là `nextCursor` của trang trước (số nguyên 1..2147483647); `nextCursor = null` ở trang
cuối. Giá trị sai hoặc query lạ → `400 REQUEST_VALIDATION_FAILED`.

`order` của route tin nhắn (M7.4c6) chỉ nhận `asc` hoặc `desc`; `cursor` luôn là `id` của phần tử
cuối trang trước và phải dùng cùng `order` với trang đó. Đi hết các trang theo chiều nào cũng nhận
mỗi tin đúng một lần. Tin mới đến giữa hai lần gọi: với `asc` nó nằm ở cuối (trang cuối), với `desc`
nó không xuất hiện ở trang sau và không tin cũ nào bị bỏ sót.

`AiConversation`: `{ id, kind: 'assistant' | 'roleplay' | 'coach', title, preview, createdAt }`.
`title` là tin **đầu tiên** của người học trong hội thoại, `preview` là phần đầu câu trả lời **đầu
tiên** của model (kể cả câu bị từ chối hoặc dở); cả hai được dồn về một dòng (mỗi dãy khoảng trắng
thành một dấu cách: dấu cách, tab, xuống dòng theo `\s` của database, cộng U+3000 và U+00A0; khoảng
trắng Unicode khác thì tuỳ locale của database), rồi bỏ dấu cách ở hai đầu: khoảng trắng đầu dòng
chỉ mất khi thuộc nhóm vừa kể. Giới hạn 80 và 120 tính bằng **đơn vị UTF-16** (`length` của chuỗi
JavaScript), sau một lần cắt đầu tiên theo code point trong SQL: 80 emoji ngoài BMP cho `title` 40
emoji. Cắt thẳng (không thêm dấu ba chấm, không cắt giữa một cặp surrogate); khoảng trắng cuối chuỗi ở
chỗ cắt luôn bị bỏ (mọi khoảng trắng Unicode). Cả hai là `null` khi chưa có tin như vậy. Cả hai
luôn có trong phản hồi; trong OpenAPI là tuỳ chọn cho tới khi contract của mobile khai báo. Cả trang
chỉ tốn thêm đúng một truy vấn (không có hội thoại nào thì không tốn thêm).
(`scenario` đã lưu của hội thoại nhập vai không nằm trong response nào). Enum trong database và
OpenAPI còn giá trị `explain`, nhưng code không bao giờ tạo hội thoại loại đó: lượt "Hỏi AI" mở hội
thoại `assistant` (xem `context` bên dưới).

`AiMessage`: `{ id, role: 'user' | 'model', text, citations, incomplete, refused, outOfCurriculum,
createdAt, feedbackRating }`. `citations` là mảng nguồn của câu trả lời, cùng dạng và cùng cách lọc
với `citations` của `POST /ai/chat` bên dưới (có `label`; nguồn không còn công khai bị bỏ; cả trang
chỉ tốn tối đa một truy vấn cho mỗi loại nguồn), `[]` với tin của người học; `outOfCurriculum` là
giá trị đã lưu lúc trả lời, không tính lại khi nguồn bị bỏ về sau; `feedbackRating` là `helpful | unclear | report` người học đã chọn, hoặc `null`.

**Xoá.** Xoá hội thoại xoá cả tin nhắn và phản hồi gắn với nó (cascade). Sổ hạn mức (`AiTurn`,
`AiUsageDay`) giữ nguyên: xoá lịch sử không trả lại lượt.

**Phản hồi (Q392).** `rating`: `helpful | unclear | report`; `reason?` chuỗi 1–100 ký tự; `note?`
tối đa 500 ký tự; field lạ → `400`. `:id` phải là câu trả lời (`role = model`) trong hội thoại của
người gọi; tin của người học, tin của người khác và id không tồn tại cùng trả `404 NOT_FOUND`
("Message was not found."). Mỗi câu trả lời một phản hồi: gửi lại **thay** bản cũ (cả `reason` và
`note`, bỏ trống thì thành `null`). Server chép `questionText` (tin của người học ngay trước câu
trả lời trong hội thoại đó) và `answerText` vào `AiFeedback` cho trang admin.

**Công tắc giảng viên AI (Q391).** `tutorEnabled` lưu trên dòng `AiChatAccess` của người gọi, mặc
định `true`; chỉ nhận JSON boolean.

#### Gửi tin: `POST /ai/chat` (M7.4c3 pha b)

Một tin của người học, một câu trả lời. `200` cho cả hai dạng trả lời. Header
`Accept: text/event-stream` nhận luồng SSE; mọi giá trị khác nhận một envelope JSON cùng nội dung.

Body (`AiChatRequest`, chat-spec §6.1); field lạ ở bất kỳ cấp nào → `400`:

| Field | Kiểu | Ghi chú |
| --- | --- | --- |
| `clientEventId` | UUID | giữ nguyên khi gửi lại cùng một tin |
| `conversationId?` | số nguyên 1..2147483647 | vắng = mở hội thoại mới |
| `message` | chuỗi 1..1000 ký tự **sau khi trim** | lưu bản đã trim |
| `context?` | một trong bốn dạng dưới | **chỉ mang id**; nội dung câu hỏi, đáp án do client gửi bị từ chối `400` |

`context`: `{ type: 'roleplay', scenario }` (`scenario` 1..200 ký tự sau trim), `{ type:
'coach_review' }`, `{ type: 'exam_question', attemptId, questionKey }`, `{ type: 'exercise_attempt',
attemptId }`. Các field của `context` được nhận **đúng kiểu JSON đã gửi**, không ép kiểu:
`attemptId` phải là số nguyên JSON (`true`, `"1"`, `1.5` → `400`), `questionKey` và `scenario` phải
là chuỗi (`12` → `400`). Phần còn lại của body vẫn qua ép kiểu ngầm của pipe chung
(`conversationId: "5"` được đọc là 5).

| `context` | Backend đọc gì | Kiểm | Lỗi |
| --- | --- | --- | --- |
| `exam_question` | `ExamAttemptSnapshot.payload` (câu theo `questionKey`), `ExamAnswer` của câu đó, `Result.detailJson` nếu đã chấm | bài thi của chính người gọi; đã kết thúc: `submitted`, `timed_out`, hoặc `in_progress` đã quá `expiresAt` + 5 giây (cùng mốc với timeout lười) | của người khác, không tồn tại, hoặc `questionKey` không có trong bản chụp → `404 AI_CONTEXT_NOT_FOUND` (cùng một body); chưa kết thúc hoặc `invalidated` → `422 AI_CONTEXT_NOT_ALLOWED`; câu quá dài, không gửi trọn được (xem `question` bên dưới) → `422 AI_CONTEXT_NOT_ALLOWED` |
| `exercise_attempt` | `LessonExerciseAttempt.contentSnapshot`, `answer`, `isCorrect` | lần làm của chính người gọi; đã chấm (`submittedAt` khác null) | của người khác hoặc không tồn tại → `404 AI_CONTEXT_NOT_FOUND`; chưa chấm hoặc câu quá dài → `422 AI_CONTEXT_NOT_ALLOWED` |
| `coach_review` | số liệu khử định danh (chat-spec §7) | `tutorEnabled` | `422 AI_TUTOR_DISABLED`; sai loại hội thoại → `422 AI_CONTEXT_NOT_ALLOWED` |

Hai dạng đầu chỉ **đọc**: không đánh dấu hết giờ, không chấm bài. Mọi từ chối ở đây xảy ra trước khi
giữ chỗ nên không trừ lượt và không gọi `rag-api`. Câu được gửi với `mode = explain`; hội thoại mở
ra là `assistant` (chat-spec chưa định loại hội thoại riêng cho giải thích câu), câu không được lưu,
lượt tiếp theo không kèm `context` là lượt `assistant` bình thường. **Hỏi tiếp về câu đó** (M7.4c5):
client gửi lại **đúng `context` đó** kèm `conversationId`; backend đọc lại câu ở mỗi lượt có
`context` (`mode = explain`, có `question`, lịch sử hội thoại đi kèm). Gửi hai dạng này vào hội thoại
`roleplay` hoặc `coach` → `422 AI_CONTEXT_NOT_ALLOWED`.

`coach_review` và **mọi** lượt trong hội thoại `coach` dùng `mode = coach` và kèm số liệu. Khi công
tắc giảng viên đang tắt, các lượt đó nhận `422 AI_TUTOR_DISABLED` trước khi giữ chỗ: không số liệu
nào được dựng và không dòng lịch sử nào của hội thoại `coach` rời backend.

Loại hội thoại và chức năng (`mode` gửi `rag-api`) suy ra từ `context` và hội thoại, không có tham
số tự do: không `conversationId` thì `roleplay` mở hội thoại `roleplay`, `coach_review` mở `coach`,
không `context` mở `assistant`; có `conversationId` thì theo `kind` của hội thoại đó. Thứ tự kiểm
`context` ở bước 6: (1) `coach_review` kèm `conversationId` của hội thoại không phải `coach` →
`422 AI_CONTEXT_NOT_ALLOWED` (chat-spec §6.1), kể cả khi công tắc giảng viên tắt; `roleplay` chỉ hợp
lệ ở lượt **mở** hội thoại, kèm `conversationId` bất kỳ → `422 AI_CONTEXT_NOT_ALLOWED` (các lượt
tiếp theo của hội thoại nhập vai không mang `context`); `exam_question`, `exercise_attempt` kèm
`conversationId` của hội thoại `roleplay` hoặc `coach` → `422 AI_CONTEXT_NOT_ALLOWED`; (2) công tắc
giảng viên; (3) bài làm mà `exam_question`, `exercise_attempt` trỏ tới (`404 AI_CONTEXT_NOT_FOUND`,
`422 AI_CONTEXT_NOT_ALLOWED`).

**Thứ tự kiểm sau guard** (chat-spec §1.2, bước nào không đạt thì dừng ở đó):

| # | Kiểm | Không đạt |
| --- | --- | --- |
| 4 | Lượt cùng `clientEventId` của người gọi: đã trả lời → **phát lại bản lưu, dừng**, kể cả khi kill switch đang tắt hoặc hết lượt; đang chạy; khác nội dung; câu trả lời đã bị xoá; đã hoàn và cùng nội dung → giữ chỗ lại rồi đi tiếp | `409 AI_TURN_IN_PROGRESS`; `409 AI_EVENT_REUSED` |
| 5 | `AiRuntimeState.enabled = false`; `blockedUntil` còn ở tương lai | `503 AI_DISABLED`; `503 AI_PROVIDER_BUSY` kèm `details.retryAt` |
| 6 | Body; hội thoại của chính người gọi; không có `ExamAttempt` `in_progress` chưa quá `expiresAt` + 5 giây (hết giờ nhưng còn trong khoảng lưu bài thì vẫn chặn; cùng mốc với `exam_question`); `context` hợp loại hội thoại; công tắc giảng viên; bài làm trong `context` của chính người gọi và đã kết thúc | `400 REQUEST_VALIDATION_FAILED`; `404 AI_CONVERSATION_NOT_FOUND`; `409 AI_CHAT_BLOCKED_DURING_EXAM`; `422 AI_CONTEXT_NOT_ALLOWED`; `422 AI_TUTOR_DISABLED`; `404 AI_CONTEXT_NOT_FOUND` |
| 7 | 3 tin/phút/người (đếm cả tin bị từ chối ở các bước con sau); `AI_RAG_URL`, `AI_RAG_SHARED_SECRET` đã cấu hình; trần project theo phút rồi theo ngày; hạn mức ngày; tối đa 20 lượt không bị hoàn trong 24 giờ bất kỳ | `429 AI_RATE_LIMITED`; `503 AI_PROVIDER_BUSY` kèm `details.retryAt` (trần chưa cấu hình thì từ chối, không có `retryAt`); `429 AI_DAILY_QUOTA_EXCEEDED` kèm `details.resetsAt` |
| 8 | Gọi `rag-api` | xem "Lượt và hoàn lượt" |

- Body được validate ở bước 6, **sau** phát lại và kill switch: body sai khi kill switch tắt nhận
  `503`, không phải `400`. Body sai mang `clientEventId` của một lượt đã có nhận `409
  AI_EVENT_REUSED`.
- "Cùng nội dung" = cùng `conversationId`, `message` (sau trim) và `context`; so bằng
  `AiTurn.requestHash` (SHA-256).
- Bộ đếm 3 tin/phút của người gọi tăng bằng **một câu lệnh riêng, trước** transaction giữ chỗ, nên
  nó đếm cả những tin sau đó bị từ chối vì trần project hay hạn mức: người đã hết lượt không thể lặp
  request để khoá các dòng bộ đếm chung của project. Thứ tự tần suất → trần project → hạn mức không
  đổi.
- Phần còn lại của bước 7 chạy trong **một** transaction. Nó khoá dòng `User` của người gọi (`FOR
  SHARE`, phải `active` và chưa soft-delete, nếu không `404 AI_CHAT_NOT_AVAILABLE`) rồi dòng
  `AiChatAccess`, cùng thứ tự với route admin cấp, thu hồi quyền; bị từ chối ở bước con nào thì các
  bộ đếm project cũng rollback, nên chúng chỉ tăng cho lượt thật sự đi tiếp. Ngày
  của hạn mức là ngày địa phương theo `UserProfile.timezone`; `resetsAt` là nửa đêm địa phương kế
  tiếp, riêng chốt 24 giờ là thời điểm lượt thứ 20 gần nhất tròn 24 giờ.
- Bộ đếm tần suất và trần project nằm trên `RateLimitCounter`, khoá `ai:user:<userId>:minute:<n>`,
  `ai:project:minute:<n>`, `ai:project:day:<ngày Pacific>`; trần project `+1` khi giữ chỗ, cộng
  thêm `attempts − 1` theo sự kiện cuối của `rag-api`, không bao giờ giảm. Trần lấy từ
  `AI_PROJECT_PER_MINUTE_CAP`, `AI_PROJECT_DAILY_CAP`; hạn mức ngày từ `AI_DAILY_TURNS`.

**Trả lời.** JSON: `data` là `AiChatAnswer` = `{ conversationId, messageId, remaining, resetsAt,
text, citations, outOfCurriculum, refused, nextActions?, incomplete, error? }`. `nextActions` =
`{ label, target: { type: 'review' } }[]`: chỉ ở lượt `coach`, chỉ gồm việc backend đã đề xuất trong
số liệu mà model chọn (`actionIds` của `rag-api`; id lạ bị bỏ), vắng khi không có việc nào; bản
phát lại theo `clientEventId` không mang `nextActions` (không lưu). `error` chỉ có khi `incomplete:
true` và mang đúng nội dung sự kiện SSE `error`: `{ code, retryAfterSeconds?, retryAt?, refunded:
false }`. `messageId` là id câu trả lời đã lưu (dùng
cho phản hồi); `remaining`, `resetsAt` như `AiStatus`. SSE (`Content-Type: text/event-stream`,
`X-Accel-Buffering: no`), mỗi sự kiện `event: <tên>` + `data: <JSON>`:

| Sự kiện | `data` | Khi nào |
| --- | --- | --- |
| `meta` | `{ conversationId, messageId, remaining, resetsAt }` | đầu tiên, khi có chữ đầu của câu trả lời |
| `delta` | `{ text }` | nhiều lần; phát lại thì một lần với cả câu |
| `citations` | `{ items }`, mỗi phần tử là một nguồn có `label` như ở JSON | trước `done` |
| `done` | `{ outOfCurriculum, refused, nextActions? }` | câu trả lời trọn vẹn |
| `error` | `{ code, retryAfterSeconds?, retryAt?, refunded: false }` | luồng đứt **sau** `meta`; `code` là `AI_PROVIDER_BUSY` hoặc `AI_DISABLED`; `retryAfterSeconds` khi provider báo `rate_limited`, `retryAt` khi `quota_exhausted`; ở JSON tương ứng là `incomplete: true` kèm `error` cùng nội dung |

Lỗi xảy ra **trước** `meta` (mọi bước 4–7 và lỗi provider trước chữ đầu) luôn là envelope lỗi JSON
với HTTP status thường, kể cả khi client xin SSE.

**Nguồn trích (`citations`, chat-spec §3.1, §3.2).** Theo thứ tự `rag-api` trả; mỗi nguồn là một
trong bốn dạng, `label` **bắt buộc**, tối đa 120 ký tự. `label` là văn bản thuần lấy từ nội dung
CMS: client hiển thị như text, không render HTML hay markdown. `code` của `grammar` không chứa
khoảng trắng hay ký tự điều khiển:

| `type` | Các khoá | `label` |
| --- | --- | --- |
| `word` | `wordId` | `<hanzi> <pinyin>` |
| `grammar` | `code` | tiêu đề điểm ngữ pháp |
| `topic` | `lessonId`, `topicId` | tiêu đề topic (backend chưa có tên loại topic tiếng Việt nên chưa có tiền tố "Ngữ pháp: ") |
| `lesson` | `lessonId` | tiêu đề bài học |

Database chỉ lưu id; `label` được đọc lại mỗi lần trả. Một hàm (`resolveCitations`) lọc và gắn nhãn
ở ba chỗ: (1) lúc trả lời, trước khi lưu và trước sự kiện `citations`; (2) lúc phát lại theo
`clientEventId`; (3) lúc đọc lịch sử. Nguồn bị **bỏ lặng lẽ** khi khoá sai dạng, không còn dòng nào,
hoặc không còn công khai: từ theo `PUBLIC_WORD_WHERE`; ngữ pháp phải `published` và level đã xuất
bản; topic theo `PUBLIC_TOPIC_WHERE` (gồm bài khoá bị ẩn theo `Course.keyTextVisible`) và bài cha đạt
`buildAnyLessonReadyWhere`, đúng `lessonId`; bài học theo `buildAnyLessonReadyWhere`. Nguồn **đã
lưu** mà công khai trở lại thì hiện lại ở bản phát lại và lịch sử; nguồn bị bỏ ngay lúc trả lời thì
không được lưu nên không bao giờ hiện lại. `outOfCurriculum` tính **sau** khi lọc = `mode = assistant`, không bị từ chối,
không còn nguồn nào; bản phát lại và lịch sử trả giá trị đã lưu lúc trả lời. File xuất dữ liệu cá
nhân (`aiChat`) giữ nguyên giá trị đã lưu: chỉ id, không `label`, không lọc lại.

**Lượt và hoàn lượt** (chat-spec §4, §5). Giữ chỗ = dòng `AiTurn` `reserved` + `AiUsageDay.used +
1`. Câu hỏi và câu trả lời (kèm hội thoại nếu mới) chỉ được lưu khi câu trả lời có chữ đầu tiên;
lượt được hoàn không để lại hội thoại hay tin nhắn nào.

| Kết cục của `rag-api` | Client nhận | Lượt |
| --- | --- | --- |
| `result` | câu trả lời; `refused` theo `result.refused`; `result` đến mà chưa có chữ nào (hoặc chỉ khoảng trắng) thì câu trả lời là một câu cố định ("Mình chưa có câu trả lời cho câu này. Bạn thử hỏi lại theo cách khác nhé.") | tính |
| `error blocked` | câu trả lời với `refused: true`; chưa có chữ nào thì là một câu từ chối cố định | **tính** |
| `rate_limited`, `timeout`, `unavailable` trước chữ đầu | `503 AI_PROVIDER_BUSY` (`details.retryAfterSeconds` nếu có) | hoàn |
| `quota_exhausted` trước chữ đầu | `503 AI_PROVIDER_BUSY` kèm `details.retryAt`; đặt `AiRuntimeState.blockedUntil` = nửa đêm `America/Los_Angeles` kế tiếp | hoàn |
| `misconfigured` (mã của adapter: key provider sai, free tier đòi xác minh) trước chữ đầu | `503 AI_DISABLED`; đặt `enabled = false`, `reason = 'provider_misconfigured'`, log lỗi | hoàn |
| backend thiếu `AI_RAG_URL`/`AI_RAG_SHARED_SECRET` | `503 AI_PROVIDER_BUSY`; không gọi `rag-api`, **không** giữ chỗ, không tăng bộ đếm project, **không** đổi `AiRuntimeState`; log mức error `code=rag_not_configured` | không trừ |
| `rag-api` trả `401`/`403` (secret của backend sai) | `503 AI_PROVIDER_BUSY`; **không** đổi `AiRuntimeState`; log mức error `code=rag_secret_refused` | hoàn |
| lỗi vận hành **sau** chữ đầu | sự kiện `error` / `incomplete: true` kèm `error`; câu dở được lưu với `incomplete = true`. `quota_exhausted` và `misconfigured` **vẫn đổi** `AiRuntimeState` (đặt `blockedUntil`, tắt `enabled`) như khi đến trước chữ đầu | tính |
| `rag-api` không trả lời trong 60 giây, đứt kết nối, trả redirect (không bao giờ đi theo), trả sai hợp đồng, gửi quá 32 kB không xuống dòng hoặc câu trả lời dài quá 32 kB | như `timeout` / `unavailable` | theo dòng trước chữ đầu / sau chữ đầu ở trên |
| người học ngắt kết nối **sau khi đã gọi `rag-api`** | không ai nhận; backend huỷ lời gọi `rag-api`; câu dở (nếu có) được lưu `incomplete` | **tính**; gửi lại cùng `clientEventId` nhận bản dở, hoặc `409 AI_EVENT_REUSED` nếu chưa có chữ nào |
| người học đã ngắt kết nối **trước khi giữ chỗ** (kể cả trong lúc guard chạy) | không gọi `rag-api` | không giữ chỗ, không tạo lượt, không cộng bộ đếm toàn dự án (lần gửi vẫn tính vào giới hạn 3 tin/phút) |
| người học ngắt kết nối sau khi giữ chỗ nhưng **trước** khi backend gọi `rag-api` | không gọi `rag-api` | hoàn đúng một lần; gửi lại cùng `clientEventId` và cùng nội dung thì giữ chỗ lại bình thường |
| lỗi bất ngờ của backend sau khi giữ chỗ và **trước** khi gọi `rag-api` (đọc cấp, lịch sử, số liệu giảng viên, tra từ điển cho `extraSources`, ghi mốc `ragCalledAt`) | `500` như mọi lỗi khác; không gọi `rag-api` | hoàn **ngay**, đúng một lần; gửi lại cùng `clientEventId` thì giữ chỗ lại bình thường, không phải chờ 2 phút với `409 AI_TURN_IN_PROGRESS` |
| người học xoá hội thoại trong lúc lượt đang chạy (sau khi đã gọi `rag-api`) | luồng đang phát kết thúc bình thường (không còn gì được lưu); nếu câu trả lời chưa bắt đầu thì `404 AI_CONVERSATION_NOT_FOUND` | **tính** |

Sau khi đã gọi `rag-api`, không đường nào để lượt ở lại `reserved`: lỗi bất ngờ trong lúc xử lý
luồng cũng chốt lượt là `answered` trước khi đóng response (đã có `meta` thì kết thúc bằng sự kiện
`error` `AI_PROVIDER_BUSY`).

Hoàn lượt là một câu `UPDATE` có điều kiện `status = 'reserved'`, giảm đúng dòng `AiUsageDay` của
`AiTurn.day`, nên không thể hoàn hai lần. Lượt `reserved` quá 2 phút (tiến trình chết) được hoàn ở
lần gọi `POST /ai/chat` hoặc `GET /ai/status` kế tiếp của chính người đó, và mỗi ngày một lần cho
mọi người học bởi job `ai.purge-quota-ledger` (người không quay lại cũng được hoàn); riêng lượt đã có
`ragCalledAt` (backend ghi mốc này vào database ngay trước khi gọi `rag-api`) hoặc `messageId` (câu
trả lời đã bắt đầu) thì **không** hoàn mà được chốt là `answered`, kể cả khi hội thoại bị xoá giữa
chừng và tiến trình chết trước khi chốt lượt. Giữ chỗ lại một lượt đã hoàn thì xoá mốc cũ.

**Gửi sang `rag-api`** (`POST {AI_RAG_URL}/internal/v1/chat`, header `x-internal-secret`, chat-spec
§6.2): đúng các khoá `turnId` (UUID ngẫu nhiên mỗi lần gọi, không liên quan id nào trong database),
`mode`, `level`, `message`, `history` (6 tin gần
nhất của hội thoại, cũ trước), `scenario?` (mọi lượt của hội thoại nhập vai: lượt mở lưu nguyên văn
vào `AiConversation.scenario`, các lượt sau gửi bản đã lưu, Q397), `question?` (`mode = explain`),
`summary?` (chỉ `mode = coach`), `extraSources?` (chỉ `assistant` và `explain`, vắng khi không có
từ nào). Không id, email, tên, token.

`extraSources` (chat-spec §3.1) = tối đa 5 mục `{ key: 'word:<id>', title, text }` là từ trong từ
điển mà **tin nhắn hiện tại** (không phải lịch sử) gọi đúng tên, theo thứ tự xuất hiện, mỗi từ một
lần; `title` và `text` do cùng hàm với dòng từ của `content:export:ai` dựng, cắt còn 200 / 2.000 ký
tự, không qua bước che dữ liệu cá nhân (nội dung đã xuất bản). Mỗi dãy chữ Hán liền nhau được tra
nguyên dãy, khớp đúng `Word.hanzi`. Một từ Latin chỉ là pinyin khi có nguyên âm mang dấu ngang hoặc
dấu móc, hoặc mọi âm tiết đều ghi số thanh, giữa các âm tiết được có một dấu nháy (`xi3huan1`,
`xi1'an1`; `ü` viết `ü` hoặc `v`: `nü3`, `nv3`, `lv4`; dấu hai chấm luôn kết thúc một từ, nên
"vi du:ma3" chỉ cho `ma3`); từ chỉ có dấu sắc, dấu
huyền hoặc không dấu không bao giờ là pinyin (trùng tiếng Việt), và một chữ cái kèm một chữ số
(`A2`, `a1`, `e4`, `ü4`, `v4`) là tên trình độ, không phải pinyin. Pinyin khớp trọn khoá viết liền và mọi thanh đã ghi
phải đúng, tối đa 2 từ theo thứ tự xếp hạng của `GET /dictionary`. Muốn gọi tên một từ nhiều âm
tiết thì pinyin phải viết liền (`nǐhǎo`, `ni3hao3`); viết cách ra thì mỗi âm tiết được tra riêng.
Một dãy chữ Hán có thể đưa vào tới 5 từ đồng tự; giới hạn 2 từ chỉ áp cho từ pinyin. Chỉ từ đạt
`PUBLIC_WORD_WHERE` **và** có ít nhất một nghĩa tiếng Việt (cùng điều kiện về nghĩa với
`content:export:ai`); khác lệnh xuất, **không** có điều kiện về cấp (lệnh xuất còn đòi một level đã
xuất bản trong HSK1–HSK3).
Tối đa 2 lệnh Prisma thêm mỗi lượt (một `$queryRaw` tìm id, một `findMany` đọc nội dung; số câu SQL
của `findMany` do Prisma quyết định), 0 khi tin nhắn không có ứng viên; chỉ xét 20 ứng viên **khác
nhau** đầu tiên (ứng viên lặp lại tính một lần). Giới
hạn đã biết: chuỗi Latin kèm số như `ipad3`, `level5` vẫn bị coi là pinyin ghi số thanh; mỗi mẩu
như vậy là một ứng viên (`user1@mail5.com` cho hai) và thường không khớp từ nào.

Phía `rag-api` (M7.4c5, chi tiết và bảng giới hạn ở chat-spec §6.2): body được kiểm theo danh sách
cho phép ở mọi tầng, trường của mode khác là `400 REQUEST_VALIDATION_FAILED`; trả lời luôn là `200`
luồng sự kiện gồm các `delta` rồi đúng một `result` hoặc `error` (lỗi provider là sự kiện `error`,
không phải mã HTTP); chỉ `assistant` và `explain` truy xuất nội dung (không lọc theo cấp, Q401; 5
nguồn, `extraSources` xếp trước); nguồn và hành động model nêu ngoài danh sách đã đưa bị bỏ. Ngân sách token ở chat-spec §10.

- `level` (Q398, PO 07/12/2026; thay luật "vị trí lộ trình" của M7.4c4): cấp của bài người học
  **vừa học gần nhất** trong khoá hiện tại (`CourseEnrollment.isCurrent`, không có thì khoá mặc
  định), tức bài có `Progress.lastActivityAt` mới nhất; trạng thái `learning` hay `done` và thứ tự
  bài trên lộ trình không được xét. Học lại một bài HSK1 sau bài HSK3 thì là `HSK1`. Cấp của bài là
  mã `Level` của bài, hoặc với khoá giáo trình là `gradeNumber` n của unit → `HSKn` (7–9 →
  `HSK7_9`). Chưa có hoạt động ở bài nào của khoá (tiến độ ở khoá khác không tính), hoặc bài gần
  nhất không có cấp, thì lần lượt: cấp đề xuất của bài placement hoàn thành gần nhất, cấp mục tiêu
  của goal đang hoạt động, `HSK1`. Giá trị hợp lệ: `HSK1`…`HSK6`, `HSK7_9`.
- `question`: `{ source: 'exam' | 'exercise', type, skill?, sectionTitle?, sectionInstruction?,
  groupTitle?, groupInstruction?, passage?, content, options?: string[], learnerAnswer,
  correctAnswer, explanation?, isCorrect?, hasUnseenMedia }`. Lựa chọn và đáp án viết bằng **chữ**
  (câu sắp xếp là các từ theo thứ tự, không phải id token của lượt thi); `isCorrect` vắng khi bài
  chưa chấm; `hasUnseenMedia` báo câu có audio hoặc ảnh mà AI không nhận. Không id câu hỏi, lượt
  làm, đề, media, không tên đề. Backend không gửi `passage` lấy từ `content` của nhóm câu (M7.4c5):
  web và mobile chưa hiển thị `content` của nhóm nên không khoá nào trong đó là chữ người học đã
  thấy; chỉ gửi lại khi `content` có schema và có màn hiển thị. Các chữ của chính câu hỏi không đổi. Bản gửi đi dài tối đa 6.000 ký tự JSON: nếu phần không cắt
  được (câu, hai đáp án, `options`) đã vượt giới hạn thì **bỏ hẳn** `options` trước (đáp án vẫn có
  bằng chữ ở `learnerAnswer`, `correctAnswer`); sau đó cắt lần lượt `passage`, `explanation`,
  `groupInstruction`, `sectionInstruction`, `groupTitle`, `sectionTitle`, đo theo độ dài JSON
  (ký tự bị escape như `"`, `\`, xuống dòng tính hai), không bao giờ cắt giữa một cặp surrogate;
  trường bị cắt đến rỗng thì bỏ hẳn khoá, không gửi `""`. `content`, `learnerAnswer`, `correctAnswer` không bao giờ bị cắt: nếu riêng ba
  trường này đã vượt giới hạn thì lượt bị từ chối `422 AI_CONTEXT_NOT_ALLOWED` trước khi giữ chỗ.
- `summary`: đúng các trường của chat-spec §7 (`currentLevel` = `level` ở trên), qua một hàm chọn
  theo danh sách cho phép.

Email và số điện thoại trong `message`, `history`, `scenario` và mọi chuỗi của `question` được thay
bằng `[email]`, `[phone]` tại một hàm duy nhất (`buildRagRequest`); bản lưu trong lịch sử của người học giữ nguyên. Văn bản
gửi đi không bị chuẩn hoá Unicode. Ứng viên `[phone]` là dãy từ 9 chữ số trở lên (ASCII hoặc
full-width), các nhóm cách nhau tối đa ba ký tự trong: dấu cách, `. - ( ) / _ – — ‐ ‑` và bản
full-width `－ ． （ ） ／`. Ngày trong ứng viên là `năm-tháng-ngày` (dấu gạch nào trong các dấu trên cũng
được), `ngày/tháng/năm`, `ngày-tháng-năm` hoặc `ngày.tháng.năm`, năm bắt đầu bằng 1 hoặc 2, tháng
1–12, ngày 1–31; `ngày/tháng` đứng ngay trước ` - ngày/tháng/năm` cũng là ngày (`01/12 - 07/12/2026`).
Ứng viên có ngày được giữ nguyên **cả khối** khi trước ngày đầu tiên có không quá 2 chữ số, sau ngày
cuối cùng có không quá 2 chữ số và giữa hai ngày không có chữ số nào (`2026-12-07 10:30`,
`2026-12-07-08`, `07/12/2026 - 08/12/2026`, `07-12-2026 10:30`, `HSK 3 07/12/2026 13:30`); nếu không
thì **cả ứng viên** bị thay (`024 2242-12-30`, `024 07-12-2026`, `138-1990-03-07`,
`110101 1990-03-07 1234` thành `[phone]`). Ứng viên không có ngày: dãy đếm `n, n+1, …` bắt đầu từ 0
hoặc 1 được giữ nguyên (`0 1 2 … 9`, `1 2 3 … 10`); bị thay khi có một nhóm liền từ 9 chữ số, hoặc
khi là số đọc từng chữ số: từ 11 chữ số, trong đó ít nhất 7 nhóm một chữ số
(`1 3 8 0 0 1 3 8 0 0 0`, `1-3-8-0-0-1-3-8-0-0-0`, `138 0 0 1 3 8 0 0 0`,
`13 80 0 1 3 8 0 0 0`). Nếu không, số bắt đầu ở nhóm
đầu tiên thoả một trong ba điều kiện và bị che từ đó trở đi, phần đứng trước giữ nguyên
(`lớp 3 0912 345 678` thành `lớp 3 [phone]`, `1. 138 0013 8000` thành `1. [phone]`): (a) nhóm
bắt đầu bằng `0`, là mã nước `84`/`86`, hoặc ứng viên mở đầu bằng `+` hay `(` kèm hai chữ số, và
từ đó còn ít nhất 9 chữ số; (b) nhóm đầu tiên có từ 3 chữ số, từ đó còn 9 đến 19 chữ số, mọi nhóm
(trừ nhóm cuối) có ít nhất 3 chữ số và giữa các nhóm là một ký tự hay ` - ` (số thẻ
`4111 1111 1111 1111`, số tài khoản `1903 5678 9012 3`); (c) từ nhóm đó là số di động Trung Quốc
viết 3-4-4 (`1[3-9]x xxxx xxxx`) hoặc số thẻ bốn nhóm bốn chữ số bắt đầu bằng 3–6, bất kể phía sau
còn gì (`4111 1111 1111 1111 12/27 123`, `139 1234 5678 138 1234 5678` thành `[phone]`). Giữ nguyên: số tiền có dấu chấm hàng
nghìn, một hay nhiều số cách nhau bằng dấu cách, `-` hoặc `–` (`1.500.000 - 2.000.000`,
`99.000-120.000`), dãy đếm (`1 2 3 … 10`), đáp án đánh số (`(1) 2024 (2) 2025`), số thập phân
(`3.14159265`, `1234567.89`). Giới hạn đã biết, không che: số viết bằng dấu chấm bỏ số 0 đầu
(`912.345.678`, trông như số tiền); số nối bằng `, * · :`; số dưới 9 chữ số; số đọc từng chữ số
ngắn hơn 11 chữ số; chữ `X` cuối số căn cước 18 ký tự. Che nhầm: ngày đứng cạnh một số từ 3 chữ số
(`trang 100 2026-12-07` thành `trang [phone]`, `2026-12-07 0912345678` thành `[phone]`), chữ số
đứng giữa hai ngày (`2026-12-07 12 2026-12-08`), dãy chữ số
rời từ 11 chữ số không phải dãy đếm từ 0 hoặc 1 (đếm ngược, các chữ số của số pi), dãy năm hay
dãy số từ ba chữ số (`2024 2025 2026`, `100 200 300`), dãy số bốn chữ số trông như số thẻ
(`3000 3500 4000 4500 5000`), số có dấu cách hàng nghìn
(`1 500 000 000` thành `1 [phone]`), số liền từ 9 chữ số (`1000000000`), số lẻ đứng trước một số
liền dài (`số 1 2 0912345678` thành `số [phone]`). `[email]` nhận cả `＠`, dấu chấm `．` (và `。`
khi tên miền không có chữ Hán), chữ có dấu, tên miền không phải ASCII. Không che: địa chỉ có phần
tên viết bằng chữ Hán, địa chỉ viết tách (`a @ b.com`, `a(at)b.com`); chữ dính liền sau địa chỉ
bị che theo (`lan@example.com.Cảm ơn` thành `[email] ơn`). Giới hạn còn lại đã biết (rà 07/12/2026,
chưa sửa): số thẻ không bắt đầu bằng 3–6 đứng trước hạn thẻ (`9704 1234 5678 9012 12/27`, thẻ
Amex 4-6-5) và số tài khoản đứng trước số tiền (`stk 1903 5678 9012 34 500.000`) không bị che
hoặc chỉ che một phần; ngày viết năm trước bằng `/` hay `.` (`2026/12/07 - 2026/12/31`) bị che
nhầm một phần. Là biện pháp giảm thiểu, không phải bảo
đảm (ADR-010 §6). Nguồn trích
từ `rag-api` bị giới hạn 20 mục; id vượt int4 và mã ngữ pháp dài quá 64 ký tự bị bỏ. Log chỉ
ghi `turnId`, kết cục, mã lỗi, số lần thử và thời gian; lượt bị trần project từ chối (chưa có
`turnId`) ghi `AI turn refused code=project_cap window=day|minute` (M7.4d1).

#### Admin

| Method | Path | Input | `data` | Status |
| --- | --- | --- | --- | --- |
| `GET` | `/admin/users/:id/ai-access` | — | `AiAccess` | `200` |
| `PUT` | `/admin/users/:id/ai-access` | `{ granted: boolean, kind?, confirmAdultTestAccount? }` | `AiAccess` | `200` |
| `GET` | `/admin/ai/runtime` | — | `AiRuntime` | `200` |
| `PUT` | `/admin/ai/runtime` | `{ enabled: boolean, reason? }` (`reason` 1–500 ký tự) | `AiRuntime` | `200` |
| `GET` | `/admin/ai/feedback` | `rating?`, `cursor?`, `limit?` | `{ items: AdminAiFeedback[], nextCursor }`, mới nhất trước | `200` |

`AiAccess`: `{ userId, granted, kind: 'internal_test' | 'committee_demo' | null, grantedAt,
revokedAt }`. `granted` = có dòng và chưa thu hồi; chưa từng cấp thì ba field sau là `null`.

- **Cấp** (`granted: true`): bắt buộc `kind` và `confirmAdultTestAccount: true` (admin xác nhận đây
  là tài khoản thử của người lớn, không chứa dữ liệu thật; chat-spec §1.1), thiếu hoặc sai → `400
  REQUEST_VALIDATION_FAILED`. Tài khoản đích phải `active`, không → `409 USER_NOT_ACTIVE`. Tạo dòng
  mới hoặc mở lại dòng đã thu hồi (`revokedAt = null`, `grantedById`, `grantedAt` mới; `tutorEnabled`
  của người học giữ nguyên). Mỗi lần một tài khoản, không có cấp hàng loạt.
- **Thu hồi** (`granted: false`): đặt `revokedAt`; không cần `kind` hay xác nhận; làm được với tài
  khoản đang bị khoá hoặc chờ xoá.
- Gửi đúng trạng thái hiện tại (đã cấp cùng `kind`, hoặc đã thu hồi/chưa từng cấp) → `200`, không
  đổi gì, không ghi audit.
- Id không tồn tại hoặc tài khoản đã ẩn danh → `404 USER_NOT_FOUND`.
- Chạy trong transaction của A.13: `pg_advisory_xact_lock` → actor `FOR UPDATE` (không còn là admin
  `active` → `403 FORBIDDEN`) → `User` đích `FOR UPDATE`. Ghi `AuditLog` trong cùng transaction:
  `ai.access_granted` hoặc `ai.access_revoked`, `targetType = 'user'`, `targetId` = id tài khoản,
  `correlationId` = request id, `beforeSummary`/`afterSummary` chỉ gồm `{ granted }` hoặc
  `{ granted: true, kind }`.

`AiRuntime`: `{ enabled, reason, blockedUntil, updatedAt }`. Kill switch trong database, một dòng
`AiRuntimeState` (chat-spec §5). `GET` chỉ đọc, không ghi `AuditLog`; chưa có dòng thì trả
`{ enabled: true, reason: null, blockedUntil: null, updatedAt: null }` (M7.4d1). `PUT`: upsert `enabled`, `reason` (không gửi → `null`), `updatedById`.
`PUT` **không bao giờ** đổi `blockedUntil`, dù bật hay tắt: sau `quota_exhausted` mọi request
bị từ chối tới nửa đêm Pacific kế tiếp (ADR-010 §5), bật lại kill switch không rút ngắn được. Chưa
từng ghi thì coi như `enabled = true`. Mỗi lần gọi `PUT` ghi một `AuditLog`: `ai.runtime_enabled` hoặc
`ai.runtime_disabled`, `targetType = 'ai_runtime'`, `targetId = '1'`, `beforeSummary: { enabled }`,
`afterSummary: { enabled, reason }`. Cùng transaction và kiểm actor như trên.

`AdminAiFeedback`: `{ id, rating, reason, note, questionText, answerText, createdAt }`. Lọc
`rating` (`helpful | unclear | report`), cursor như trên. **Không** trả email, tên hay id của người
học, cũng không trả id tin nhắn hay hội thoại (Q392).

Lỗi:

| `error.code` | HTTP | Khi nào |
| --- | --- | --- |
| `AI_CHAT_NOT_AVAILABLE` | 404 | Flag tắt (trước JWT) hoặc tài khoản không có quyền, ở `chat`, `feedback` và `settings` |
| `AI_CONVERSATION_NOT_FOUND` | 404 | Đọc tin nhắn, hoặc gửi tin vào, hội thoại không tồn tại hoặc của người khác |
| `AI_TURN_IN_PROGRESS` | 409 | `chat`: lượt cùng `clientEventId` đang chạy |
| `AI_EVENT_REUSED` | 409 | `chat`: cùng `clientEventId` nhưng khác nội dung, hoặc câu trả lời của lượt đó không còn |
| `AI_CHAT_BLOCKED_DURING_EXAM` | 409 | `chat`: người gọi có bài thi thử đang làm |
| `AI_CONTEXT_NOT_FOUND` | 404 | `chat`: bài thi, lần làm bài tập hoặc câu hỏi trong `context` không tồn tại hoặc của người khác |
| `AI_CONTEXT_NOT_ALLOWED` | 422 | `chat`: `context` không hợp loại hội thoại; bài thi chưa kết thúc hoặc bị huỷ; bài tập chưa chấm |
| `AI_TUTOR_DISABLED` | 422 | `chat`: `coach_review` hoặc hội thoại `coach` khi `tutorEnabled = false`; không gọi `rag-api` |
| `AI_RATE_LIMITED` | 429 | `chat`: quá 3 tin/phút |
| `AI_DAILY_QUOTA_EXCEEDED` | 429 | `chat`: hết hạn mức ngày hoặc đã 20 lượt trong 24 giờ; `details.resetsAt` |
| `AI_DISABLED` | 503 | `chat`: kill switch trong database, hoặc provider cấu hình sai |
| `AI_PROVIDER_BUSY` | 503 | `chat`: provider tạm dừng, trần project, lỗi vận hành trước chữ đầu; `details.retryAt` hoặc `details.retryAfterSeconds` khi biết |
| `NOT_FOUND` | 404 | Phản hồi cho tin không phải câu trả lời của chính người gọi |
| `USER_NOT_FOUND` | 404 | `ai-access`: id không tồn tại hoặc đã ẩn danh |
| `USER_NOT_ACTIVE` | 409 | Cấp quyền cho tài khoản không `active` |
| `FORBIDDEN` | 403 | Route admin: token không phải admin |
| `UNAUTHORIZED` | 401 | Thiếu/sai token; tài khoản bị khoá hoặc chờ xoá (JWT) |
| `REQUEST_VALIDATION_FAILED` | 400 | Body hoặc query sai |

### A.15 Admin — Tổng quan (M5.5, Q495)

| Method | Path | Query | `data` |
| --- | --- | --- | --- |
| `GET` | `/admin/dashboard` | `from?`, `to?` (`YYYY-MM-DD`) | `AdminDashboard` |

Chỉ admin (`401`/`403`), `Cache-Control: no-store`. Một transaction `READ ONLY` + `REPEATABLE READ`, chỉ đọc bảng có sẵn, không
cache. Định nghĩa từng số và SQL đối chiếu:
[runbook §56](../database/P0_SCHEMA_MIGRATION_RUNBOOK.md).

- `from`, `to` là ngày ở `Asia/Ho_Chi_Minh`, gồm cả hai đầu. Bỏ trống: 30 ngày tới hôm nay. Ngày không có thật, `from > to`, `from`
  trước 2000-01-01, `to` sau hôm nay (giờ Việt Nam), hơn 366 ngày → `400 DASHBOARD_RANGE_INVALID`; không tự kéo `to` về hôm nay, vì kỳ
  chưa hết sẽ bị so với một kỳ trước đủ ngày. Sai định dạng hay tham số lạ → `400 REQUEST_VALIDATION_FAILED`.
- `range { from, to, previousFrom, previousTo, timezone }`: kỳ trước cùng số ngày, liền ngay trước.
- `learners`, `previousLearners`: chỉ số P0 (M2.8) + `activeLearners`. Tỷ lệ là 0–1, `null` khi mẫu bằng 0.
- `exams`, `previousExams { submissions, averageScore }` (thang 100, 1 chữ số, `null` khi chưa có bài).
- `scoreDistribution [{ bucket, count }]` luôn đủ 5 khoảng; `skills [{ skill, questions, correct, correctRate }]` chỉ kỹ năng có câu.
- `content { words [{ levelCode, total, missingVi }], lessons { draft, published }, exercises { draft, published },
  listeningQuestionsWithoutAudio, failedImports, failedSchedules }`.
- `operations { stuckMedia, mediaCleanupRequired, failedJobs [{ name, count }], reminderEmails [{ date, count }], reminderOptOuts,
  overdueContentReports }`; số cuối là số dòng quá hạn của hàng đợi báo lỗi nội dung lúc xem (A.16).
- `activity` tối đa 10 dòng `{ occurredAt, learner, action, levelCode, content, score, maxScore }`, `action` ∈ `lesson_completed`,
  `exam_submitted`, `login`. `learner` đã che ở server ("Nguyễn M. A.", hoặc "Học viên"); không trả id, email, IP.

### A.16 Báo lỗi nội dung và khiếu nại (M5.6, M5.7, Q496, Q519)

Mọi route cần JWT, trả `Cache-Control: no-store`, dùng throttler chung. Route người học nằm sau consent gate (A.3b) và chỉ chạm
báo cáo của chính người gọi. Route admin: thiếu/sai token → `401`, không phải admin → `403`.

| Method | Path | Input | `data` | Status |
| --- | --- | --- | --- | --- |
| `POST` | `/content-reports` | `{ targetType, targetId? , attemptId?, questionKey?, category, description? }` | `{ alreadyReported, report: ContentReport }` | 201 |
| `GET` | `/content-reports` | `page`, `limit` | `[ContentReport]` + `meta`, mới nhất trước | 200 |
| `GET` | `/content-reports/:reportId` | — | `ContentReport` | 200 |
| `POST` | `/content-reports/:reportId/appeal` | `{ reason }` 1–1000 ký tự | `ContentReport` | 201 |
| `GET` | `/admin/content-reports` | `status?`, `category?`, `overdue=true?`, `page`, `limit` | `[AdminContentReportRow]` + `meta` | 200 |
| `GET` | `/admin/content-reports/:reportId` | — | `AdminContentReportDetail` | 200 |
| `PATCH` | `/admin/content-reports/:reportId/status` | `{ status, outcome?, reply? }` | `AdminContentReportDetail` | 200 |
| `PATCH` | `/admin/content-reports/:reportId/appeal/status` | `{ status, outcome?, reply? }` | `AdminContentReportDetail` | 200 |

**Gửi.** `targetType` ∈ `word`, `lesson`, `video` (kèm `targetId`) hoặc `question` (kèm `attemptId`, `questionKey`: route xem lại đề không
trả `questionId`, nên báo lỗi cũng không nhận và không trả). Nội dung phải đọc được ở route chi tiết tương ứng (published, chưa xoá mềm);
câu hỏi phải nằm trong lượt thi `submitted`/`timed_out` **của chính người gọi** và còn published. Mọi trường hợp khác đều trả cùng một
`404 CONTENT_REPORT_TARGET_NOT_FOUND`. `description` ≤ 1000 ký tự, cắt khoảng trắng hai đầu, bắt buộc với `category = other`. `category` phải hợp với `targetType`, không thì `400 CONTENT_REPORT_CATEGORY_NOT_ALLOWED`:

| `category` | `word` | `lesson` | `question` | `video` |
| --- | --- | --- | --- | --- |
| `wrong_meaning` | ✓ | ✓ | ✓ | |
| `wrong_pinyin` | ✓ | ✓ | | |
| `audio_problem` | ✓ | ✓ | ✓ | ✓ |
| `wrong_answer` | | ✓ | ✓ | |
| `inappropriate`, `copyright`, `other` | ✓ | ✓ | ✓ | ✓ |

Nguồn của bảng là `CATEGORIES_BY_TARGET` ở backend, có trong `openapi.json` (`x-categories-by-target` của `POST /content-reports`); web và
mobile giữ một hằng số và có test đối chiếu với file đó.

- **Báo trùng:** cùng người, cùng nội dung, cùng loại, mà báo cáo cũ (hoặc khiếu nại của nó) còn mở → trả báo cáo cũ với
  `alreadyReported: true`, không tạo mới, không lưu mô tả mới, không tính vào hạn mức.
- **Hạn mức:** 10 báo cáo mỗi ngày `Asia/Ho_Chi_Minh` → `429 CONTENT_REPORT_DAILY_LIMIT`. Kiểm cùng transaction giữ khoá dòng `User`, nên
  các request đồng thời không vượt 10 và không tạo trùng.
- **`contentVersion`** (chỉ admin và bản xuất dữ liệu thấy), do server xác định lúc nhận báo cáo:

  | Loại | Lấy từ đâu |
  | --- | --- |
  | `question` | `questionVersion` trong bản chụp đề của lượt thi: đúng bản người học đã thấy |
  | `word`, `lesson`, `video` | số `revision` ở dòng `AuditLog` `<loại>.published` gần nhất: bản CMS đang xuất bản lúc gửi. `0` khi nội dung do importer nạp, chưa từng xuất bản qua CMS |

  Giới hạn: route chi tiết không trả số revision, nên nếu nội dung được xuất bản lại giữa lúc mở trang và lúc gửi thì số ghi là bản mới.
  Với bài học, số này là revision của bài, không đổi khi chỉ sửa chủ đề hay từ bên trong.

**Trạng thái.** Dùng chung cho báo cáo và khiếu nại:

| `status` | Người học thấy | Nghĩa | `outcome` hợp lệ | `reply` |
| --- | --- | --- | --- | --- |
| `new` | Đã nhận | Chưa ai xử lý | `null` | `null` |
| `in_progress` | Đang xử lý | Admin đã nhận | `null` | `null` |
| `resolved` | Đã giải quyết | Đóng, có lỗi thật | `fixed`, `removed`, `duplicate` | tuỳ chọn |
| `rejected` | Không phải lỗi | Đóng, không sửa | `not_an_error`, `cannot_reproduce` | bắt buộc |

`new` → `in_progress`, `resolved` hoặc `rejected`; `in_progress` → `resolved` hoặc `rejected`. Đã đóng thì không đổi nữa, chỉ khiếu nại được.
`outcome`/`reply` không khớp bảng → `400 CONTENT_REPORT_TRANSITION_INVALID` (`details.field`).

**Hạn** tính theo ngày làm việc thứ Hai–thứ Sáu ở `Asia/Ho_Chi_Minh`, **chưa trừ ngày lễ**. Ngày gửi không tính; hạn là hết ngày làm việc
thứ N sau đó (gửi thứ Sáu, thứ Bảy hay Chủ Nhật, hạn 1 ngày là hết thứ Hai).

| | Phản hồi đầu (rời `new`) | Xử lý xong |
| --- | --- | --- |
| Cao: `inappropriate`, `wrong_answer`, `copyright` | 1 | 3 |
| Thường: `wrong_meaning`, `wrong_pinyin`, `audio_problem`, `other` | 2 | 10 |
| Khiếu nại, từ lúc gửi khiếu nại | 2 | 5 |

Hai mốc hạn lưu lúc gửi; `overdue` tính lúc đọc: `new` quá hạn phản hồi đầu, hoặc chưa đóng mà quá hạn xử lý.

`updatedAt` trong `ContentReport` là lần thay đổi gần nhất của báo cáo hoặc của khiếu nại, kể cả lúc admin nhận xử lý.

**Khiếu nại.** Một lần mỗi báo cáo, khi đã đóng, trong 30 ngày (`appealUntil`); `canAppeal` cho biết còn gửi được. Kết quả nằm ở `appeal`,
kết quả ban đầu giữ nguyên. Admin đã đóng báo cáo được xử lý khiếu nại; khi trùng người thì `sameReviewer: true` ở chi tiết và ở audit.

**Hàng đợi admin.** Mỗi dòng là một bộ (nội dung, loại) với `reporterCount` người báo; mỗi khiếu nại là một dòng riêng (`kind: 'appeal'`).
Không lọc `status` thì trả mọi dòng đang mở. Dòng có ít nhất một báo cáo `new` thì là `new`. Thứ tự: quá hạn, ưu tiên Cao, hạn gần nhất;
với `resolved`/`rejected` là mới đóng trước. `reportId` là báo cáo mới nhất của dòng: `PATCH …/status` áp cho **mọi** báo cáo đang mở cùng bộ
có id ≤ `reportId`, nên báo cáo gửi tới sau khi admin mở dòng vẫn còn mở. Chi tiết trả tối đa 50 báo cáo cùng bộ, cùng nhóm trạng thái.
Các route này không trả người gửi và không sửa nội dung. Riêng người **khiếu nại** thấy được qua `GET /admin/audit-logs`
(`actor` của `content_report.appeal_submitted`), vì audit ghi người làm.

**Audit.** Mỗi báo cáo đổi trạng thái ghi một dòng `AuditLog`, `targetType = content_report`: `content_report.claimed`, `.resolved`, `.rejected`,
`.appeal_submitted`, `.appeal_claimed`, `.appeal_resolved`, `.appeal_rejected`. Chỉ có trạng thái trước, sau, kết quả và `sameReviewer`; không có
mô tả, lý do hay câu trả lời. Không gửi email (Q519).

| `error.code` | Status | Khi |
| --- | --- | --- |
| `CONTENT_REPORT_TARGET_NOT_FOUND` | 404 | Nội dung không báo được (mọi lý do) |
| `CONTENT_REPORT_NOT_FOUND` | 404 | Báo cáo không tồn tại, của người khác, hoặc chưa có khiếu nại |
| `CONTENT_REPORT_DESCRIPTION_REQUIRED` | 400 | `other` thiếu mô tả |
| `CONTENT_REPORT_CATEGORY_NOT_ALLOWED` | 400 | `category` không hợp `targetType` |
| `CONTENT_REPORT_TRANSITION_INVALID` | 400 | `outcome`/`reply` không hợp `status` |
| `CONTENT_REPORT_DAILY_LIMIT` | 429 | Đã gửi 10 báo cáo hôm nay |
| `CONTENT_REPORT_STATE_CONFLICT` | 409 | Đã có người xử lý, đã đóng, hoặc khiếu nại báo cáo chưa đóng |
| `CONTENT_REPORT_ALREADY_APPEALED` | 409 | Đã khiếu nại |
| `CONTENT_REPORT_APPEAL_EXPIRED` | 409 | Quá 30 ngày |

## Part B — Dự kiến

Chưa có controller. Cột milestone theo roadmap §6. Endpoint đã triển khai: Part A và
spec sinh [`backend/openapi.json`](../../backend/openapi.json); endpoint dưới đây khi có
code sẽ tự vào spec đó.

| Method | Path | Mục đích | Milestone |
| --- | --- | --- | --- |
| `POST` | `/auth/refresh`; `GET` `/auth/sessions`; `DELETE` `/auth/sessions/:id` | Refresh/revoke session (UserSession) | M1 |
| `POST` | `/auth/verify-email`, `/auth/forgot-password`, `/auth/reset-password` | Xác minh email, reset mật khẩu | M1 |
| `GET/PATCH` | `/users/me/profile`; `PATCH` `/users/me` | Hồ sơ | M1 |
| `POST/GET` | `/privacy/consents`, `/privacy/exports`, `/privacy/deletion-requests` | Privacy lifecycle (ADR-001); consent đã làm ở A.3b với path `/users/me/consents` (M1.7b2) | M1 |
| `PATCH` | `/learning-plans/items/:id` | Trạng thái item trong plan | M2 |
| `PATCH` | `/dictionary/words/:id/progress` | Tiến độ học từ | M3 |
| `GET` | `/review/due`; `POST` `/review/sessions`, `/review/cards/:id/grade` | SRS | M3 |
| CRUD | `/admin/cms/tests` (đã có ở A.9c); `/admin/cms/questions` (đã có ở A.9b) | Exam authoring | M4 |
| `PUT/POST/GET` | `PUT` `/exam/attempts/:id/answers/:key` (submit, result, review đã có ở A.9d) | Exam attempt flow (snapshot, autosave, resume, submit, result, review) | M4 |
| CMS | Level/Story/Word/Question/Test mutation; generic import; scheduled publish | CMS completion | M5 |
| `GET` | `/analytics/*` | Analytics first-party | M5 |
| `POST` | `/support/tickets` | Support; báo lỗi nội dung và khiếu nại đã có ở A.16 | M5 |
| CRUD | `/materials`, `/materials/upload` | Tài liệu học | M7+ |

### A.17 Chấm phát âm (M7.2, Q386, Q500, Q505)

`POST /pronunciation/assessments`, JWT, 20/phút mỗi người học, `Cache-Control: no-store`, HTTP 200. Multipart đúng hai phần: `wordId` và
file `audio` (WebM, Ogg, M4A/MP4, AAC hoặc WAV PCM 16-bit, nhận theo byte đầu; tối đa 512 KB và 5 giây).

- Server lấy chữ và thanh (`pinyinTone`, thiếu thì `pinyin` có dấu) của từ đã phát hành, không nhận pinyin từ client. Chỉ chấm thanh của từ 1–2 âm tiết.
- **Không lưu gì**: bản ghi chỉ ở trong bộ nhớ lúc chấm, không ghi đĩa; kết quả không vào DB. Log chỉ có số giây, số ms và nhãn.
- `data { wordId, experimental: true, syllables }`. Mỗi âm tiết:

| Trường | Ý nghĩa |
| --- | --- |
| `hanzi`, `pinyin` | Như trong từ điển; 儿 của 儿化 đi cùng âm tiết trước (`点儿`, `diǎn`) |
| `expectedTone` | Thanh cần đọc **sau** biến điệu (你好 → 2, 3); 一 chỉ thứ tự giữ thanh 1 (一月, 一流); 5 là thanh nhẹ |
| `acceptedTones` | Mọi thanh được tính đúng, thanh viết trong từ điển đứng đầu (你 trong 你好 → `[3, 2]`) |
| `heardTone` | Thanh gần nhất với âm nghe được, `null` khi không biết |
| `verdict` | `correct`; `close` = T2 và T3 đọc lẫn nhau, ghi "nghe gần giống thanh …" theo `heardTone`; `wrong`; `uncertain` = chưa chắc |
| `initialFinal` | Luôn `not_scored` |

| Mã lỗi | HTTP | Khi nào |
| --- | --- | --- |
| `PRONUNCIATION_CONSENT_REQUIRED` | 403 | Chưa đồng ý hoặc đã rút consent `pronunciation` (A.3b); bản ghi không được đọc |
| `REQUEST_VALIDATION_FAILED`, `MULTIPART_INVALID` | 400 | Thiếu hoặc sai `wordId`, thiếu `audio`, thừa phần |
| `WORD_NOT_FOUND` | 404 | Từ chưa phát hành hoặc đã xoá |
| `UPLOAD_TOO_LARGE` | 413 | Trên 512 KB |
| `PRONUNCIATION_AUDIO_UNSUPPORTED` | 415 | Định dạng khác |
| `PRONUNCIATION_TOO_LONG`, `PRONUNCIATION_WORD_UNSUPPORTED` | 422 | Từ trên 2 âm tiết; pinyin không khớp chữ hoặc không có thanh |
| `PRONUNCIATION_AUDIO_TOO_LONG`, `PRONUNCIATION_AUDIO_UNREADABLE` | 422 | Dài hơn 5 giây; file hỏng hoặc không có luồng âm thanh (bản ghi im lặng vẫn trả 200, mọi âm tiết `uncertain`) |
| `TOO_MANY_REQUESTS` | 429 | Quá 20/phút |
| `PRONUNCIATION_BUSY`, `PRONUNCIATION_TIMEOUT`, `PRONUNCIATION_UNAVAILABLE` | 503 | Đang chấm 2 bản ghi trong tiến trình; đọc file quá 5 giây; thiếu `ffmpeg` hoặc model (health vẫn xanh) |

Giới hạn đã biết: cao độ chỉ đo trong khoảng 60–550 Hz. Giọng cao hơn (trẻ nhỏ) có thể bị đọc thấp một quãng tám hoặc ra `uncertain`.

## Phụ lục

- Quyết định liên quan: [../adr/ADR-001…](../adr/ADR-001-IMMUTABLE-EVENT-RETENTION-AND-ACCOUNT-DELETION.md)
  (retention/deletion), [ADR-002](../adr/ADR-002-EXERCISE-AUTHORING-VERSION-MEDIA-IMPORT-ATOMICITY.md)
  (exercise/import), [ADR-003](../adr/ADR-003-FRONTEND-FOUNDATION-ADMIN-SESSION-BFF.md) (BFF),
  [ADR-004](../adr/ADR-004-MEDIA-ASSET-OPERATIONS-AND-ADMIN-LIBRARY.md) (media admin),
  [ADR-005](../adr/ADR-005-SECURE-MEDIA-INGESTION-OBJECT-STORAGE-PROCESSING.md) (ingestion),
  [ADR-006](../adr/ADR-006-HERMETIC-MEDIA-OPERATIONS-AND-PRIVATE-METRICS.md),
  [ADR-007](../adr/ADR-007-MEDIA-EVIDENCE-PRODUCER-TRUST-AND-FAIL-CLOSED-RECOVERY.md) (release evidence),
  [ADR-008](../adr/ADR-008-TECHNOLOGY-STACK-DECISIONS.md) (stack).
- Vận hành media: [../operations/MEDIA_INGESTION_RELEASE_RUNBOOK.md](../operations/MEDIA_INGESTION_RELEASE_RUNBOOK.md).
- Bản api.md cũ (1061 dòng, gồm đặc tả chưa triển khai) nằm trong lịch sử git trước
  04/09/2026.

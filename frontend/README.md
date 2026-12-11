# HSK Content Workbench — Frontend

Frontend Next.js App Router cho HSK 3.0. Slice hiện tại cung cấp nền tảng frontend,
đăng nhập admin qua BFF an toàn và console chỉ đọc cho `LessonExercise`.

## Phạm vi đã có

- `/login`: đăng nhập admin; browser không nhận hoặc lưu bearer token.
- `/admin/exercises`: danh sách phân trang/lọc server-side theo Lesson, Topic,
  type và status.
- `/admin/exercises/:id`: content, authoritative answer dành riêng cho admin,
  provenance, safe media projection và revision/review history.
- `/admin/media`: inventory phân trang/lọc bằng URL, semantic desktop table và
  labelled tablet/mobile record list.
- `/admin/media/:id`: safe metadata/provenance/reference, quarantine và soft
  archive có audit; không trả URL/storage secret.
- `/forbidden`, not-found, loading, empty, upstream-error và session-expired states.
- Responsive 390/768/1440 px, keyboard flow, reduced motion và axe WCAG checks.

Không có UI create/review/publish/archive/import Exercise. Media upload/ingestion,
restore, hard-delete và binary delivery chưa có; Media V1 chỉ quản trị an toàn asset
đã tồn tại.

## Kiến trúc bảo mật

Browser chỉ gọi BFF same-origin. `POST /api/session/login` kiểm tra Origin, gọi
backend theo allowlist và đặt access token vào cookie `HttpOnly`, `SameSite=Lax`,
`Secure` ở production. `Max-Age` không vượt `exp` của JWT. Mỗi protected layout
gọi backend `/auth/me`; role/account hiện tại trong database là nguồn quyết định.

Protected Server Components đưa missing/invalid/expired session thẳng tới
`/login?reason=session` bằng origin lấy duy nhất từ `APP_ORIGIN` đã validate;
không dựng redirect từ request URL hoặc `Host`. Login boundary gọi
`POST /api/session/recover` ở same origin để revalidate token. Response recovery
không được phép mutate cookie: response 204 dùng header trạng thái giới hạn;
backend 401/403 mới tạo trạng thái `invalid`, và coordinator tuần tự gọi exact-origin logout để
xóa cookie cũ **trước** khi gửi login. 5xx/network fail closed, hiển thị retry và
không xóa cookie. Vì login không chạy song song với operation có thể clear cookie,
và stale recovery response không có `Set-Cookie`, response cũ không thể xóa session
mới. Credentials vẫn nằm trong input khi người dùng submit trong lúc kiểm tra.
Các API này không tham gia page/RSC navigation. Logout chủ động vẫn chỉ dùng exact-origin
`POST /api/session/logout`; không có GET logout.

`BACKEND_API_URL` chỉ tồn tại server-side. Không dùng `NEXT_PUBLIC_API_URL`,
`localStorage` hay `sessionStorage` cho credentials. Fetch admin dùng `no-store`,
timeout hữu hạn và lỗi đã sanitize. BFF không phải generic proxy.

Giới hạn V1: logout xóa frontend cookie nhưng backend chưa có refresh/revocation
session API. Hết hạn token yêu cầu đăng nhập lại. Xem
`../docs/adr/ADR-003-FRONTEND-FOUNDATION-ADMIN-SESSION-BFF.md`.

Production dùng CSP nonce sinh ngẫu nhiên cho từng request trong `src/proxy.ts`.
Nonce được chuyển vào request để Next.js gắn vào framework/page scripts và được
trả trong response CSP. `script-src` production không dùng `unsafe-inline` hoặc
`unsafe-eval`; `media-src` cho `'self'` và `blob:` — exam tải trước audio
thành Blob (M4.2b R12, ADR-003). Do nonce cần request-time
rendering, root layout chủ động dynamic và không dùng static/ISR/PPR caching.
Matcher không chạy cho API, Next static/image, favicon/sitemap/robots hoặc router
prefetch (`next-router-prefetch`, `purpose: prefetch`). Vì vậy document request
vẫn có nonce riêng, còn JSON API/prefetch không mint nonce; các security header
chung trong `next.config.ts` vẫn áp dụng.

## Yêu cầu

- Node.js 22, 24 hoặc 26
- npm 10+
- Backend NestJS chạy cổng `3100`
- PostgreSQL theo chính sách database của backend

## Cài đặt và chạy local

```bash
cd frontend
npm ci
cp .env.example .env.local
npm run dev -- --hostname 127.0.0.1 --port 3200
```

Các biến server-only:

```dotenv
BACKEND_API_URL=http://127.0.0.1:3100
APP_ORIGIN=http://127.0.0.1:3200
BFF_REQUEST_TIMEOUT_MS=8000
SESSION_COOKIE_NAME=hsk_admin_session
```

`APP_ORIGIN` phải là origin HTTP(S) tuyệt đối, không có credentials, path, query
hoặc fragment. Ví dụ `http://127.0.0.1:3200` được giữ nguyên, không canonicalize
sang `localhost`.

Backend local phải pin `ALLOWED_ORIGINS=http://127.0.0.1:3200`. Không commit file
`.env.local` hoặc credentials.

## Quality gate không cần database

`next-env.d.ts` là generated artifact do `next typegen`, `next dev` và
`next build` quản lý. File được Git/Prettier ignore, không được sửa hoặc track.
`typecheck` luôn chạy `next typegen` trước `tsc` để route types không phụ thuộc
thứ tự command hoặc artifact còn sót từ local development.

```bash
npm run test:generated-types
npm run format:check
npm run typecheck
npm run lint
npm test
npm run build
npm audit --omit=dev
```

Kiểm tra production headers sau `npm run build`:

```bash
npm run start -- --hostname 127.0.0.1 --port 3200
curl -sS -D - -o /dev/null http://127.0.0.1:3200/login
```

Hai request liên tiếp phải có nonce khác nhau. CSP không được chứa
`script-src 'unsafe-inline'`, `'unsafe-eval'` hoặc `media-src https:`. Response
phải có HSTS, `nosniff`, Referrer-Policy, Permissions-Policy và frame denial.
`/api/session/me` và request có `purpose: prefetch` không được có CSP nonce,
nhưng vẫn phải giữ các security header chung.

## Playwright với backend thật

Chỉ dùng database disposable mới, tên kết thúc bằng `_test`/`_e2e` theo backend
guard. Không chạy seed hoặc browser test trên `hsk_system`, staging hay production.

Backend cho e2e learner/admin bắt buộc phải chạy `NODE_ENV=test` (production/dev
giới hạn 20 request/phút và 10 lần đăng nhập/phút, e2e sẽ nhận 429).

```bash
# backend — database mới, migration-only
NODE_ENV=test \
DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/hsk_frontend_console_test?schema=public' \
TEST_DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/hsk_frontend_console_test' \
npx prisma migrate deploy

# seed một lần; script dừng trước khi ghi nếu database không còn fresh
NODE_ENV=test \
DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/hsk_frontend_console_test?schema=public' \
TEST_DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/hsk_frontend_console_test' \
AUTH_PASSWORD_PEPPER='test-pepper-at-least-16-characters' \
npm run test:seed:frontend-console

# khoá HSK3_TOPIC (learner-courses và learner-lesson cần); seed không tạo khoá này
NODE_ENV=test \
DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/hsk_frontend_console_test?schema=public' \
npm run content:course:backfill

# backend server — chạy với cùng database và pepper dưới NODE_ENV=test
# backend vẫn đọc backend/.env; biến đặt trong lệnh sẽ ghi đè, vì vậy mọi provider phải đặt tường minh memory/test để e2e không chạm adapter thật.
NODE_ENV=test \
PORT=3100 \
DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/hsk_frontend_console_test?schema=public' \
TEST_DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/hsk_frontend_console_test' \
AUTH_PASSWORD_PEPPER='test-pepper-at-least-16-characters' \
JWT_SECRETS='{"e2e":"test-e2e-jwt-secret-at-least-32-characters"}' \
JWT_ACTIVE_KID='e2e' \
MAIL_PROVIDER=memory \
MAIL_FROM='noreply@hsk.local' \
MEDIA_STORAGE_PROVIDER=memory \
MEDIA_SCANNER_PROVIDER=test \
MEDIA_INGESTION_ENABLED=true \
MEDIA_SIGNING_SECRET='test-media-signing-secret-at-least-32-characters' \
MEDIA_METRICS_BEARER_TOKEN='test-media-metrics-token-at-least-32-chars' \
MEDIA_METRICS_HOST='127.0.0.1' \
JOB_QUEUE_PROVIDER=memory \
APP_PUBLIC_URL='http://127.0.0.1:3200' \
ALLOWED_ORIGINS='http://127.0.0.1:3200' \
npm run start

# frontend — backend phải đang chạy ở 3100 với cùng database
npx playwright install chromium
npm run test:e2e
```

Một lệnh cho cả chuỗi trên (DB disposable riêng, backend 3315, frontend 3300,
không đụng stack dev 3100/3200): `npm run test:e2e:stack -- e2e/learner-path.spec.ts`.
Script `scripts/e2e-stack.sh` xoá và dựng lại database của nó (tên phải có đuôi
disposable), đổi qua `E2E_STACK_DATABASE_URL`, `E2E_STACK_BACKEND_PORT`,
`E2E_STACK_FRONTEND_PORT`, `E2E_STACK_LOG_DIR`. `E2E_STACK_AI=on` bật chat AI với fake
rag-api `e2e/support/fake-rag.mjs` (không gọi provider), cần cho `learner-assistant` và
`learner-matching`. CI chưa chạy Playwright frontend.

`MEDIA_INGESTION_ENABLED=true` cho fixture câu nghe (M2.5c) tải một file WAV qua
`POST /admin/cms/media/ingestions` vào storage memory của chính backend đang chạy.

Credential mặc định chỉ dành cho fixture disposable được ghi trong `.env.example`.
`npm run test:e2e` build và chạy production server trên Chromium ở 4 project:
`desktop-1440`, `desktop-1024`, `mobile-390`, `tablet-768` (đều là Chromium).
Không ghi số case cố định trong tài liệu; lấy kết quả từ gate gần nhất.

## BFF media của learner

Audio của câu nghe đi qua BFF cùng origin; exam tải trước audio thành Blob nên
CSP là `media-src 'self' blob:` (M4.2b R12, ADR-003):

- `GET /api/learner/media/:id/access`: cần phiên learner; gọi backend
  `GET /api/v1/media/:id/access` và trả `{ success: true, data: { src, expiresAt } }`
  với `src = /api/learner/media/:id/content?expires=&signature=` (`no-store`).
  Backend `403`/`404`/`429` giữ nguyên, lỗi khác `503`, URL grant lạ `502`.
- `GET /api/learner/media/:id/content?expires=&signature=`: cần cookie phiên đúng
  định dạng (không gọi `/auth/me`); stream bytes của backend, chuyển tiếp một
  `Range: bytes=…`, giữ `200`/`206`/`416`, luôn `Cache-Control: private, no-store`.
  Không gửi cookie hay token sang backend. Route này không đi qua `limit_req` nginx
  của location content; backend vẫn giới hạn theo grant và theo IP.

## BFF hoàn thành bài của learner

Player đóng topic và hoàn thành bài qua BFF (M2.5d, Q58); trang
`/learn/lessons/:id/complete` chỉ mở được khi bài đã `done`:

- `POST /api/learner/topics/:id/complete` với body `{ lessonId }`: đọc activity của
  bài, start topic nếu còn `not_started` rồi complete. Topic đã `done` (kể cả sau
  `409`) trả `{ success: true, data: { topicId } }`; còn lại `409`.
- `POST /api/learner/lessons/:id/complete`: đóng mọi topic chưa `done` mà bài tập
  public nào cũng đã có attempt, rồi complete bài. Backend trả `409` thì đọc
  `GET /api/v1/progress/lessons/:id`: `done` là thành công, còn lại `409`.

Mỗi lệnh ghi gửi backend một `Idempotency-Key` UUID mới sinh phía server. Cả hai
route cần cùng origin và phiên learner (`401` khi thiếu; backend `401`/`403` xoá
cookie), id sai trả `404`, phản hồi `no-store`.

## BFF nộp bài thi của learner

M4.2c Pha B: nút "Nộp bài" gọi BFF same-origin, browser không giữ token và
không gửi body thô sang backend:

- `POST /api/learner/exam/attempts/:attemptId/submit`: kiểm tra Origin (`403`),
  id dương (`404`), body strict `{ idempotencyKey: uuid }` (`400` khi thiếu/sai/thừa),
  cookie phiên learner (`401`). BFF dựng lại body chỉ với `idempotencyKey` rồi gọi
  backend `POST /api/v1/exam/attempts/:attemptId/submit`; response 200 là
  `ExamSubmitView` (đếm câu đã làm/chưa làm/đánh dấu + `replayed`), không có đáp án,
  điểm hay result (R11).
- `409` chỉ chuyển tiếp 4 mã `EXAM_ATTEMPT_ALREADY_SUBMITTED`,
  `EXAM_ATTEMPT_EXPIRED`, `EXAM_ATTEMPT_CLOSED`, `EXAM_IDEMPOTENCY_KEY_REUSED` và bỏ
  `details`; `429`/`404`/`401`/`403` giữ nguyên cách xử lý của các route attempt;
  envelope sai `503`; mọi response `no-store`. Proxy không cần matcher mới
  (`/api/learner/exam/:path*` đã phủ).

## BFF bài xếp trình độ của learner

M2.3b (A.6b). Màn `/onboarding/placement` (chọn lối vào, chỉ khi
`/onboarding/status` trả `placementAvailable: true`), `/onboarding/placement/test`,
`/onboarding/placement/result` (bài `completed` mới nhất) và
`/onboarding/placement/review/:id` (xem lại kèm đáp án, Q378); Hồ sơ có lối vào khi
`placementEnabled: true`, kể cả khoá giáo trình (Q374; kết quả chỉ tham khảo, UI ẩn nút
áp dụng, backend `apply` trả `409` cho khoá giáo trình, Q384). Browser gọi BFF
same-origin và không giữ token; response `no-store`, backend envelope được lọc theo allow-list và trả `503` nếu có
key cấm (R1, R11). `result`/`latest-result` được trả `correctCount`; `review` được trả đáp
án nhưng vẫn cấm key của snapshot và ngân hàng câu. Trang server đọc qua cùng allow-list.

| BFF                                                    | Backend                                                | Body (strict)                             |
| ------------------------------------------------------ | ------------------------------------------------------ | ----------------------------------------- |
| `POST /api/learner/onboarding/placements`              | `POST /api/v1/onboarding/placements` (tạo hoặc resume) | `{ idempotencyKey }`                      |
| `GET /api/learner/onboarding/placements/current`       | `GET …/current`                                        | —                                         |
| `POST /api/learner/onboarding/placements/:id/answers`  | `POST …/:id/answers`                                   | `{ questionKey, answer, idempotencyKey }` |
| `POST /api/learner/onboarding/placements/:id/abandon`  | `POST …/:id/abandon`                                   | bỏ qua, BFF gửi `{}`                      |
| `GET /api/learner/onboarding/placements/latest-result` | `GET …/latest-result`                                  | —                                         |
| `GET /api/learner/onboarding/placements/:id/result`    | `GET …/:id/result`                                     | —                                         |
| `GET /api/learner/onboarding/placements/:id/review`    | `GET …/:id/review`                                     | —                                         |
| `POST /api/learner/onboarding/placements/:id/apply`    | `POST …/:id/apply`                                     | `{ idempotencyKey, expectedGoalId }`      |

Bốn route `POST` kiểm tra Origin (`403`); `:id` sai trả `404`; body sai `400`; không
có phiên learner `401`. `409` chỉ chuyển tiếp mã mà màn hình xử lý được và bỏ
`details`: tạo bài `PLACEMENT_BANK_UNAVAILABLE`; trả lời
`PLACEMENT_QUESTION_MISMATCH` (client đọc lại `current`),
`PLACEMENT_NOT_IN_PROGRESS`, `PLACEMENT_EXPIRED`, `IDEMPOTENCY_KEY_REUSED`; bỏ bài
`PLACEMENT_NOT_IN_PROGRESS`; ba route đọc kết quả `PLACEMENT_NOT_COMPLETED`; `apply`
`PLACEMENT_NOT_COMPLETED`, `PLACEMENT_ALREADY_APPLIED`, `PLACEMENT_GOAL_CHANGED`,
`PLACEMENT_GOAL_REQUIRED`, `PLACEMENT_NOT_APPLICABLE` (đang theo khoá giáo trình,
Q384; màn kết quả chuyển sang chế độ chỉ tham khảo), `IDEMPOTENCY_KEY_REUSED`, còn
`409` khác (cấp đề xuất hết bài học) giữ `409` không kèm mã. Proxy không cần matcher mới
(`/api/learner/onboarding/:path*` đã phủ). Ảnh câu xin grant qua
`GET /api/learner/media/:id/access`.

Playwright của luồng này chỉ chạy khi backend bật cờ:
`PLACEMENT_ENABLED=true npm run test:e2e:stack -- e2e/learner-placement.spec.ts`.

## Cấu trúc chính

```text
src/app/                 App Router pages, protected layouts, BFF routes
src/features/auth/       runtime contracts, session handlers, login UI
src/features/admin-shell navigation and account shell
src/features/exercises/  query contract, server fetch, list/detail UI
src/features/media/      safe contract, URL query, list/detail/lifecycle UI
src/lib/api/             allowlisted backend client and safe errors
src/lib/auth/            HttpOnly cookie lifecycle
src/lib/security/        production CSP construction and nonce validation
src/proxy.ts             per-request CSP nonce boundary
scripts/                 portable generated-artifact regression runner
e2e/                     real-backend Playwright flows
```

Quyết định UI/token/responsive nằm trong `DESIGN.md`.

## UI reference mapping

- `/login` và `/login?reason=session`: **No direct reference — visual regression
  checked against existing UI.** `docs/ui_image/01-onboarding-placement.png` là
  consumer onboarding mobile, không phải admin login spec. Closeout chỉ thêm text
  pending/error/retry trong component button/error hiện có, không redesign.
- `/admin/exercises` và `/admin/exercises/:id`: admin CMS module, đối chiếu
  `docs/ui_image/06-admin-cms-operations.png`; closeout session không đổi layout,
  spacing, typography hay visual language của console.
- `/admin/media` và `/admin/media/:id`: admin CMS module, đối chiếu trực tiếp
  `docs/ui_image/06-admin-cms-operations.png`. List giữ hierarchy sidebar/filter/
  table/badge/pagination; detail và narrow-screen record list là suy luận có kiểm
  soát từ cùng visual language vì ảnh không có frame riêng cho các state này.

Media decision và explicit upload non-goal:
`../docs/adr/ADR-004-MEDIA-ASSET-OPERATIONS-AND-ADMIN-LIBRARY.md`.

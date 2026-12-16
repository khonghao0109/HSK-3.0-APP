# ADR-008: Chốt công nghệ cho các hạng mục còn bỏ ngỏ

Status: Accepted một phần — mục 1 (Product Owner chốt 04/09/2026), mục 2 và mục 9 (Product Owner chốt 29/09/2026). Các mục còn lại vẫn Proposed, chờ Product Owner/Tech Lead duyệt.
Product Owner chốt ngày 04/09/2026. Ngày: 04/09/2026. Baseline: branch macdev, HEAD 3211bf8.

## Context

Review ngày 04/09/2026 cho thấy lõi web đã được chốt bằng code và ADR-003/ADR-005
(NestJS 11, Prisma 5, PostgreSQL, Next.js 16 App Router, CSS variables, Zod,
Vitest, Playwright, S3-compatible storage, ClamAV). Tuy nhiên
`docs/archive/PRODUCT_IMPLEMENTATION_MASTER_PLAN.md` §4, `PROJECT_CONTEXT_FOR_AI.md`
(nay đã gộp vào `docs/architecture/overview.md`) và `docs/README.md` cũ nói ba kiểu khác nhau về Redis, Cloudinary, Tailwind,
AI runtime, mobile, error tracking, IaC và analytics. Không có chính sách pin phiên
bản chung: backend dùng caret, frontend pin exact, TypeScript 5.9 và 6.0 lệch
nhau, Node không có `.nvmrc`.

Bằng chứng dùng để quyết định:

- Toàn bộ mã nguồn là TypeScript; không có Python trong repo.
- Port `ObjectStoragePort` và `MediaMalwareScannerPort` đã tách provider; endpoint
  S3 cấu hình được.
- `.env.example` dùng `ap-southeast-1`; `UserProfile.timezone` mặc định
  `Asia/Ho_Chi_Minh`; người dùng mục tiêu ở Việt Nam.
- Roadmap §3.2 và §6 M7+: Redis/queue, CDN, service extraction chỉ thêm khi có
  bằng chứng tải; AI/RAG và mobile là P2.
- Mẫu rate limit Postgres `MediaUploadRateLimit` (INSERT ... ON CONFLICT) đã
  chứng minh được trong e2e.

## Decision

### 1. Mobile (quyết định của Product Owner, chốt 04/09/2026)

- **React Native + Expo + TypeScript.** Expo Router, `expo-secure-store` cho
  token, `expo-sqlite` cho offline (P2), Expo Updates cho OTA không chứa native
  breaking change. E2E: Maestro. Flutter loại bỏ.
- Vị trí code: package `mobile/` ở root repo, ngang hàng `backend/` và `frontend/`;
  contract dùng chung tách vào `packages/contracts/`. Không đổi tên `backend/` và
  `frontend/` thành `apps/*`: harness release-evidence, script kiểm tra type và docs
  đang hardcode đường dẫn hiện tại.
- Khi tạo `mobile/`, chuyển sang **npm workspaces** (giữ npm, không Turborepo, đúng
  ADR-003) với root `package.json`; thống nhất một phiên bản React, TypeScript và Zod
  cho web, mobile và `packages/contracts` vì Expo và Next.js không được kéo hai bản
  React. Trước thời điểm đó giữ lockfile riêng từng service. Nguồn cho
  `packages/contracts` là các file `frontend/src/features/*/*-contract.ts` hiện có.
- **Sửa đổi 02/12/2026 (Q368, PO):** M7.7a chia hai pha. Pha A tạo `mobile/` với
  `package.json` và `package-lock.json` riêng như `backend/` và `frontend/`; chưa có root
  `package.json`, chưa đụng `backend/`, `frontend/`, Dockerfile hay harness release-evidence.
  Pha B (task sau) mới chuyển sang npm workspaces và tách `packages/contracts/`. Lý do: đổi
  cấu trúc cài đặt của web đang ổn định cùng lúc với khởi tạo app mobile có thể làm đỏ CI web;
  tách ra để mỗi pha tự kiểm được. Trong Pha A phiên bản React của mobile theo Expo SDK, có thể
  lệch web; Pha B thống nhất lại. Câu "Khi tạo `mobile/`, chuyển sang npm workspaces" ở trên
  giữ nguyên ý định, chỉ đổi thứ tự thành sau Pha A.
- Mobile gọi thẳng backend bằng bearer token trong SecureStore, không đi qua BFF web
  (ADR-003 chỉ áp dụng cho browser). Tiền đề backend phải xong trước dòng code mobile
  đầu tiên: refresh/revoke session (PLAN M1.4), rate limit theo user thay `req.ip`
  (PLAN H.4, mục 2), envelope thống nhất và OpenAPI (PLAN H.10, mục 5), CI trên PR
  (PLAN H.2).
- Thứ tự: PLAN M7.7, chỉ bắt đầu sau Web MVP outcome (roadmap §3.2 và bảng DEFERRED P2
  ở §5).

### 2. Cache và queue: PostgreSQL trước, Redis hoãn có điều kiện

- **Không cài Redis/BullMQ trong Web MVP (M1–M4).**
- Rate limit: nginx/WAF `limit_req` theo IP cho lưu lượng ẩn danh; trong ứng dụng
  đếm theo `userId` bằng bảng Postgres theo mẫu `MediaUploadRateLimit`.
  ThrottlerGuard toàn cục theo `req.ip` hiện tại phải được thay vì không sống sót
  sau proxy/BFF (review A-02).
- Background job (privacy export/delete, import lớn, email): **pg-boss** trên
  chính PostgreSQL (SKIP LOCKED, retry, schedule). Chỉ thêm khi M1 cần worker.
- Điều kiện xem lại Redis: hơn 2 replica backend có tranh chấp ghi trên bảng rate
  limit đo được, hoặc cần pub/sub thời gian thực, hoặc job throughput vượt ngưỡng
  pg-boss đã benchmark.

### 3. Styling và UI primitives

- **Giữ CSS variables theo ADR-003. Không thêm Tailwind.** Master plan §4.2 sửa
  lại theo ADR-003; hai hệ styling song song bị cấm.
- Primitives: **native HTML trước** (`<dialog>`, `<details>`, Popover API,
  `<select>`). Khi learner UI cần tương tác composite (arrange_sentence kéo thả,
  combobox tra từ, listbox flashcard, tabs có roving focus) thì dùng **React
  Aria Components**, bọc trong `components/ui`, một thư viện duy nhất. Radix
  không dùng. Lý do: không mang opinion styling, có i18n/locale sẵn cho vi/zh,
  ngữ nghĩa bàn phím và screen reader đầy đủ theo yêu cầu WCAG của DESIGN.md.

### 4. Client state, form và data fetching

- **Không cài TanStack Query, Zustand, React Hook Form.**
- Server state: Server Components + `revalidatePath`/`router.refresh`; mutation
  qua route handler BFF có kiểm Origin như hiện tại, hoặc Server Actions khi
  cùng ràng buộc Origin.
- Form: `<form>` native + `useActionState` (React 19) + Zod hai phía.
- State cục bộ của activity player/exam: `useReducer` trong feature.
- Xem lại tại M4 nếu exam autosave/resume cần cache và optimistic update mà
  `useReducer` không đủ.

### 5. API contract: OpenAPI sinh từ code

- Cài `@nestjs/swagger` (plugin CLI để suy DTO), xuất `openapi.json` trong CI
  như artifact. `docs/api/api.md` Part B là danh sách "dự kiến" và trỏ tới spec sinh.
- Frontend: `openapi-typescript` sinh type; Zod contract giữ nguyên vai trò
  validate tại trust boundary; thêm check CI để type suy từ Zod khớp type sinh.
- Không sinh fetch client; allowlist path trong `backend-client.ts` là chủ ý
  bảo mật (ADR-003).
- Điều kiện tiên quyết: chốt một envelope response toàn cục (review A-03) trước
  khi publish spec.

### 6. AI/RAG runtime: TypeScript, service riêng, pgvector, provider adapter

- **NestJS + TypeScript** trong `ai/services/rag-api`, dùng chung eslint/prettier/
  jest và CI với backend. Python/FastAPI loại bỏ vì đội không có Python và AI là
  P2.
- Database AI tách riêng: **PostgreSQL + pgvector**, không dùng core DB.
- LLM/embedding qua **provider adapter** với ít nhất hai provider ngay từ đầu.
  Provider đầu tiên chọn tại M7 bằng golden eval, DPA, chi phí và khả năng
  không lưu dữ liệu; không chốt tên provider trong ADR này vì chưa có ba bằng
  chứng đó.
- Không dùng LangChain/LlamaIndex định nghĩa domain; chỉ dùng thành phần tiện
  ích nếu có giới hạn rõ.
- Xóa bốn file 0 byte trong `ai/` cho tới khi M7 bắt đầu.
- (M7.4a, 04/12/2026) Provider, model, ràng buộc tuổi và free tier, ranh giới backend ↔ `rag-api`:
  xem [ADR-010](./ADR-010-AI-CHAT-GEMINI.md). Theo Q389, provider thứ hai ở bản đồ án chỉ gồm
  interface và bản giả cho test.

### 7. Observability, error tracking và logging

- Instrumentation trong ứng dụng bằng **OpenTelemetry SDK** (vendor-neutral).
- Error tracking: **Sentry** (managed), tách environment/release, `beforeSend`
  scrub PII, không gửi body request. Trace xuất qua OTLP sang Sentry giai đoạn
  beta; chuyển Tempo/managed APM khi cần.
- Logs: **pino** (`nestjs-pino`) JSON có `requestId`, echo `x-request-id` ra
  response; ship theo platform.
- Metrics: giữ Prometheus-compatible như ADR-006; runtime dùng managed
  Prometheus/Grafana của cloud (mục 8) thay vì tự vận hành.

### 8. Hosting, IaC, edge và secret

- **Điều kiện pháp lý bắt buộc trước khi mua hạ tầng:** xác nhận với pháp chế
  nghĩa vụ lưu trữ dữ liệu cá nhân trong nước theo Luật An ninh mạng 2018 Điều 26
  và Nghị định 53/2022 Điều 26, cùng Nghị định 13/2023. Nếu bắt buộc lưu trong
  nước, mọi lựa chọn dưới đây chuyển sang nhà cung cấp trong nước có S3-compatible
  storage, managed PostgreSQL và container runtime; kiến trúc port/adapter hiện
  có đủ để đổi mà không sửa domain.
- Mặc định khi không có ràng buộc trên: **AWS `ap-southeast-1`** (khớp
  `.env.example`), **ECS Fargate** cho backend, frontend (Next standalone) và
  ClamAV; **RDS PostgreSQL 16** có PITR; **S3** private bucket; **CloudFront +
  AWS WAF** trước cả Next.js và API (rate limit và bot control ở đây);
  **Secrets Manager** cấp secret qua task role, không phân phối `.env`; **SES**
  cho email; **Amazon Managed Prometheus + Managed Grafana** cho metrics.
- IaC: **Terraform**, remote state S3 + lock, plan review trong PR, drift check
  định kỳ. OpenTofu không chọn để giữ hệ sinh thái module/provider chuẩn.
- CI/CD: **GitHub Actions** với OIDC sang AWS, build-once/promote-many theo digest,
  SBOM bằng `anchore/sbom-action`, quét bằng `anchore/scan-action`, ký bằng cosign
  keyless, attest bằng `actions/attest-build-provenance`. Secret scanning: gitleaks
  action thay scanner tự viết.
- Kubernetes/EKS và Istio: **hoãn**. Manifest trong `ops/observability` giữ làm
  tài liệu tham chiếu. Điều kiện xem lại: hơn một team vận hành, hơn năm service,
  hoặc yêu cầu policy mạng cấp Istio có bằng chứng.

### 9. Email

- Port `MailerPort` theo mẫu `ObjectStoragePort`; adapter production **SES**,
  adapter dev **Mailpit** trong docker-compose; gửi qua pg-boss có idempotency.
  Template verify/reset dùng token đã có trong schema (`EmailVerificationToken`,
  `PasswordResetToken`).

### 10. Product analytics và BI

- **Không dùng analytics bên thứ ba trong MVP.** Sự kiện sản phẩm P0
  (activation, lesson completion) lấy từ bảng first-party đã có
  (`LearningEvent`, `Progress`) cộng bảng `ProductEvent` nhỏ có `consentVersion`.
- BI: **dashboard trong app** (trang admin Tổng quan, M5.5), SQL chỉ đọc trên bảng có sẵn, không thêm service hay warehouse.
  (PO 12/12/2026, Q495; thay quyết định cũ: Metabase self-hosted đọc replica/read-only role.) Không hiện IP, tên người học che
  bớt ở server. Định nghĩa chỉ số và SQL đối chiếu: `docs/database/P0_SCHEMA_MIGRATION_RUNBOOK.md` §56.
- PostHog xem lại khi cần funnel/session replay và consent UX đã có (M5).
- (PO 13/10/2026, Q75) MVP không tạo `ProductEvent`: chỉ số P0 tính từ `User`, onboarding, `LearningEvent`, `Progress`; `ProductEvent` có `consentVersion` làm khi có consent (M1.7b2) hoặc cần event không phải học tập. Activation (Q76): ≥ 1 `lesson_completed` trong 7 ngày đầu sau đăng ký. Định nghĩa: `docs/analytics/P0_PRODUCT_METRICS.md`.

### 11. Container và môi trường local

- Dockerfile multi-stage, non-root cho backend và frontend (Next `output:
  'standalone'`).
- `docker-compose.yml`: PostgreSQL 16, MinIO, ClamAV, Mailpit; profile `test`
  tạo DB tên đúng regex disposable và chạy `prisma migrate deploy` trong
  `pretest:e2e`.
- (M7.2, 16/12/2026) TL duyệt thêm vào image backend: `ffmpeg` tự biên dịch bản tối giản (LGPL, gọi như tiến trình
  ngoài) và `sherpa-onnx-node` chạy trong tiến trình cùng model căn chỉnh, để chấm thanh điệu (Q500). Không phải service mới.

### 12. Chính sách phiên bản và toolchain

- Node: **24 LTS**, pin trong `.nvmrc` và `engines` cả hai package; workflow dùng
  cùng giá trị. Node 26 chỉ chuyển khi thành LTS và CI xanh.
- Pin **exact** ở cả backend và frontend (`.npmrc` với `save-exact=true`); bỏ
  caret trong `backend/package.json` ở lần cập nhật lockfile kế tiếp.
- TypeScript: cả hai package về **6.x** trong M1, backend nâng sau khi `tsc`,
  jest và ts-jest xanh trong CI; cấm hai major song song sau M1.
- Prisma: giữ 5.22 hết M1; nâng Prisma 6 là task riêng sau khi CI và
  docker-compose tồn tại; Prisma 7 chưa xét.
- Renovate: PR nhóm theo tuần, auto-merge patch cho devDependencies khi CI xanh.
- Backend giữ Jest; không chuyển Vitest cho backend.

### 13. Giữ nguyên trạng thái hoãn (không chốt trong ADR này)

- Payment/subscription, pronunciation/STT provider, Hanzi/OCR, CDN riêng cho
  media, Redis: chỉ mở khi có điều kiện ghi ở roadmap §5.6 và mục 2 trên.

## Consequences

- Một stack, một ngôn ngữ (TypeScript) trên web, BFF, mobile và AI; giảm chi phí
  tuyển dụng, review và công cụ.
- Ít stateful service hơn ở beta: PostgreSQL gánh queue, rate limit và analytics
  first-party; đổi lại phải theo dõi tải ghi trên các bảng này và có ngưỡng xem
  lại rõ ràng.
- Bộ harness release-evidence hiện tại được thay phần lớn bằng action chuẩn
  (mục 8); phần alert unit test, nginx fragment và wrapper migrate rút gọn giữ
  lại.
- Quyết định hosting phụ thuộc kết luận pháp lý; nếu phải lưu trong nước, chi
  phí và năng lực managed service sẽ khác và cần cập nhật ADR này.
- Tài liệu đã cập nhật theo ADR này ngày 04/09/2026: master plan chuyển vào
  `docs/archive/`, PROJECT_CONTEXT gộp vào `docs/architecture/overview.md`,
  `docs/README.md` viết lại. `docs/product/roadmap.md` §3.2, §3.3 và bảng §5,
  `docs/architecture/overview.md` §2 và §5, `docs/PLAN.md` M7.7 đã đồng bộ với mục 1
  (mobile) cùng ngày. Các mục còn lại của ADR không mâu thuẫn với roadmap hiện tại.

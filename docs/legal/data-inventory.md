# Kiểm kê dữ liệu cá nhân — Hán Lộ (bản nháp M2.1f, 02/11/2026)

Tài liệu nội bộ, dùng làm căn cứ cho `terms-v1.0.md` và `privacy-v1.0.md`. Đây **không phải**
tư vấn pháp lý và không phải văn bản công bố cho người dùng — vì vậy tài liệu này **không có**
header "Phiên bản 1.0" và **không có** khối "Ghi chú cho người duyệt" như hai văn bản kia; mã
quyết định (Q…) và mã module (M…) được phép dùng ở đây, nhưng **không** được xuất hiện trong
thân `terms-v1.0.md`/`privacy-v1.0.md`.

- **Cách thu thập:** chỉ đọc mã nguồn và schema tại baseline `31ade07` (nhánh `macdev`), không
  chạy app, không kết nối DB, không đọc file `.env*`; HEAD lúc chạy gate là `60496d6` (một commit
  của session song song, không đụng `docs/legal/**` — `git diff --name-only 31ade07..HEAD`). Mọi
  dòng trong cột "Bằng chứng" là `đường/dẫn/tới/file:dòng` của chính repo này.
- **Phạm vi:** dữ liệu mà backend/frontend hiện tại thực sự ghi, đọc hoặc gửi ra ngoài.
  Tính năng chưa có mã nguồn được liệt kê riêng ở mục 7, không suy diễn là "đã có".
- **Quy ước:** `[CẦN PO]` = quyết định của Product Owner; `[CẦN PO/LEGAL]` = quyết định pháp lý
  hoặc vận hành mà mã nguồn không trả lời được. Không tự điền tên pháp nhân, địa chỉ, email
  liên hệ, nhà cung cấp production hay luật áp dụng.

## 1. Bảng kiểm kê chính

Cột "Giữ bao lâu" chỉ ghi điều mã nguồn chứng minh được; chỗ chưa có cơ chế xoá thì ghi rõ
"chưa có job xoá" thay vì suy đoán.

### 1.1. Tài khoản và xác thực

| Dữ liệu | Trường / model | Mục đích | Nơi lưu | Giữ bao lâu | Ai truy cập | Bên thứ ba | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Email tài khoản | `User.email` (unique) | Định danh đăng nhập, liên hệ giao dịch (xác thực email, đặt lại mật khẩu, thông báo xoá tài khoản) | PostgreSQL | Tới khi xoá tài khoản; khi ẩn danh thay bằng `deleted+<id>@anonymized.invalid` | Chủ tài khoản qua API; admin qua `/admin/users` (email, tên, vai trò, trạng thái, `lastLoginAt`) | Không (chỉ dùng nội bộ) | `backend/prisma/schema.prisma:219`; chuẩn hoá `trim().toLowerCase()` tại `backend/src/modules/auth/auth.service.ts:312-313`; ẩn danh `backend/src/modules/user/jobs/anonymize-account.job.ts:98-103`; admin đọc `backend/src/modules/admin-users/admin-users.service.ts:26-34` |
| Mật khẩu | `User.password` | Xác thực đăng nhập | PostgreSQL | Tới khi xoá tài khoản; khi ẩn danh thay bằng hash ngẫu nhiên không đăng nhập được | Không ai đọc được bản rõ; backend chỉ verify | Không | `backend/prisma/schema.prisma:220`; băm Argon2id + pepper `backend/src/modules/auth/utils/password-hasher.ts:9-10,22-27`; thay hash khi ẩn danh `backend/src/modules/user/jobs/anonymize-account.job.ts:98-103` |
| Tên hiển thị | `User.name`, `UserProfile.displayName` | Hiển thị trong app, lời chào | PostgreSQL | Tới khi xoá tài khoản; khi ẩn danh đặt `NULL` | Chủ tài khoản; admin | Không | `backend/prisma/schema.prisma:221,297`; `backend/src/modules/user/jobs/anonymize-account.job.ts:98-118` |
| Vai trò, trạng thái, khoá đăng nhập | `User.role`, `status`, `failedLoginAttempts`, `lockUntil`, `emailVerifiedAt`, `lastLoginAt`, `deletedAt` | Phân quyền, chống dò mật khẩu, trạng thái vòng đời tài khoản | PostgreSQL | `lastLoginAt`, `failedLoginAttempts`, `lockUntil` cập nhật liên tục; toàn bộ giữ tới khi xoá tài khoản | Chủ tài khoản (một phần), admin | Không | `backend/prisma/schema.prisma:222-230`; enum `AccountStatus` tại `:15-20`; cập nhật `lastLoginAt` khi đăng nhập `backend/src/modules/auth/auth.service.ts:220-229` |
| Phiên đăng nhập | `UserSession.tokenHash` (SHA-256 của refresh token), `expiresAt`, `createdAt`, `lastSeenAt`, `revokedAt`, `revocationReason` | Duy trì đăng nhập, thu hồi phiên | PostgreSQL | Hết hạn mặc định sau 30 ngày (`AUTH_REFRESH_TOKEN_TTL_DAYS`, tối đa 90); job xoá dòng đã hết hạn **quá 30 ngày** (tối đa 90 + 30 = 120 ngày kể từ lần cấp nếu cấu hình 90); xoá ngay khi xoá tài khoản | Backend xác thực; admin gián tiếp qua audit (không xem token) | Không | `backend/prisma/schema.prisma:307-324`; chỉ lưu hash: `backend/src/modules/auth/auth.service.ts:498-539` (INSERT chỉ có `userId`, `tokenHash`, `expiresAt`, `createdAt`, `lastSeenAt` tại `:517-533`); TTL `backend/src/config/jwt.config.ts:19`, `auth.service.ts:486-496`; xoá theo lịch `backend/src/modules/auth/jobs/purge-expired-sessions.job.ts:57-65` (INTERVAL '30 days' ở `:61`) |
| `UserSession.deviceId`, `userAgent`, `ipAddress` | Cột có trong schema | (Dự kiến) thông tin thiết bị cho phiên | PostgreSQL | — | — | — | **Không có mã nào ghi 3 cột này.** Kiểm tra: INSERT duy nhất `backend/src/modules/auth/auth.service.ts:517-533` không có 3 cột; `grep -rn "ipAddress" backend/src` chỉ thấy ở job export và DTO admin. Cột tồn tại ở `backend/prisma/schema.prisma:311-313` nhưng hiện luôn `NULL` |
| Token đặt lại mật khẩu | `PasswordResetToken.tokenHash`, `expiresAt`, `usedAt` | Cho phép đặt lại mật khẩu một lần | PostgreSQL | Token sống 30 phút; dòng hash **chưa có job xoá định kỳ** — nằm tới khi xoá tài khoản/ẩn danh (hash không dùng lại được) | Backend | Không | `backend/prisma/schema.prisma:326-337`; tạo token `backend/src/modules/auth/jobs/send-password-reset.job.ts:80-95` (`INTERVAL '30 minutes'`); dùng/claim `backend/src/modules/auth/auth.service.ts:713-719`; xoá khi xoá tài khoản `backend/src/modules/user/user.service.ts:272-282` |
| Token xác thực email | `EmailVerificationToken.tokenHash`, `expiresAt`, `usedAt` | Xác thực email một lần | PostgreSQL | Token sống 24 giờ; dòng hash chưa có job xoá định kỳ (giữ tới khi xoá tài khoản) | Backend | Không | `backend/prisma/schema.prisma:339-350`; `backend/src/modules/auth/jobs/send-email-verification.job.ts:87-104` (`INTERVAL '24 hours'`) |
| Hồ sơ | `UserProfile.locale` (`vi-VN`), `timezone` (`Asia/Ho_Chi_Minh`), `avatarUrl` | Định dạng ngôn ngữ/thời gian; ảnh đại diện | PostgreSQL | Giữ tới khi xoá tài khoản; khi ẩn danh **giữ** `locale`/`timezone`, xoá `displayName`/`avatarUrl` | Chủ tài khoản; giao diện admin không có màn hình xem (quyền truy cập DB: `[CẦN PO]`) | Không | `backend/prisma/schema.prisma:294-305`; cập nhật qua `PATCH /users/me/profile` `backend/src/modules/user/user.service.ts:91-148`; `avatarUrl` chưa có API ghi (UI ghi chú "no avatar API yet": `frontend/src/app/(learner)/learn/profile/page.tsx:11-45`) |
| App đang nhắc học (M7.3, Q485) | `UserProfile.reminderDeviceSeenAt`: một mốc thời gian, lần cuối app trên máy báo đang đặt lịch nhắc học; **không** có mã thiết bị, token push hay tên máy | Không gửi email nhắc học khi app đang nhắc (mốc trong 8 ngày gần nhất) | PostgreSQL | Tới khi xoá tài khoản; app gửi `false` khi tắt nhắc, mất quyền hay đăng xuất (đặt `NULL`); khi ẩn danh đặt `NULL` | Chủ tài khoản (có trong bản xuất dữ liệu); giao diện admin không có màn hình xem | Không | `backend/prisma/schema.prisma` (`UserProfile`); `PUT /users/me/reminder-device` `backend/src/modules/user/user.service.ts`; `backend/src/modules/reminders/study-reminder.reader.ts` (`APP_REMINDER_DAYS`); runbook §48 |

### 1.2. Mục tiêu, kế hoạch và tiến độ học

| Dữ liệu | Trường / model | Mục đích | Nơi lưu | Giữ bao lâu | Ai truy cập | Bên thứ ba | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mục tiêu học | `UserGoal`: `targetLevelId`, `targetBand`, `dailyMinutes`, `learningPurpose`, `reminderEnabled`, `reminderTime`, `startDate`, `isActive` | Cá nhân hoá lộ trình, nhắc học qua email (M2.B7, Q462–Q463; trước 11/12/2026 chưa gửi — xem mục 7) | PostgreSQL | Tới khi xoá tài khoản; ẩn danh **không xoá** (giữ theo user id giả danh) | Chủ tài khoản; giao diện admin không có màn hình xem (quyền truy cập DB: `[CẦN PO]`) | Không | `backend/prisma/schema.prisma:352-371`; DTO `backend/src/modules/onboarding/dto/create-goal.dto.ts:32-46` |
| Lần nhắc học đã gửi | `StudyReminderDispatch`: `userId`, `localDate`, `channel` (`email`), `createdAt`, `sentAt` | Chống gửi trùng: tối đa một email nhắc học mỗi ngày địa phương (M2.B7, Q462–Q463) | PostgreSQL | 35 ngày: job nhắc học xoá dòng có `localDate` cũ hơn 35 ngày (`DISPATCH_RETENTION_DAYS`). Ẩn danh tài khoản **không xoá** các dòng này: chúng còn tới lượt xoá theo lịch, chỉ gắn với `userId` (không có email hay nội dung thư). Chỉ xoá cứng `User` mới cascade (GĐ5-CLOSE F13) | Hệ thống; chủ tài khoản qua bản xuất dữ liệu (`studyReminders`); không có màn hình admin (quyền truy cập DB: `[CẦN PO]`) | Nhà cung cấp email nhận địa chỉ và nội dung thư khi gửi (`MAIL_PROVIDER`; nhà cung cấp thật: `[CẦN PO]`) | `backend/prisma/schema.prisma` model `StudyReminderDispatch`; `backend/src/modules/reminders/send-study-reminders.job.ts`; runbook §45 |
| Đăng nhập Google/Facebook | `AuthIdentity`: `provider`, `subject` (mã tài khoản ở nhà cung cấp), `providerVerifiedEmail`, `createdAt`, `lastUsedAt`; `OAuthLoginState`: băm state/binding/mã trao tay, PKCE verifier, nonce, văn bản pháp lý đã đồng ý, đích sau đăng nhập web (`returnUrl`, allowlist); luồng mobile giữ thêm danh tính nhà cung cấp đã xác minh (`identitySubject`, `identityEmail`, `identityVerified`, `identityTrusted`) cho tới khi app đổi mã trao tay | Đăng nhập không mật khẩu (M2.1e, Q448–Q452) | PostgreSQL | `AuthIdentity` tới khi xoá tài khoản (ẩn danh hoá xoá; đặt lại mật khẩu xoá danh tính chưa xác minh email); `OAuthLoginState`: hàng có mã trao tay bị xoá ngay khi đổi, hoặc khi `handoffExpiresAt` (60 giây) đã qua, ở lần authorize/exchange kế tiếp (GĐ5-CLOSE R4), cùng `identitySubject`/`identityEmail`; các hàng khác xoá sau 1 ngày (tối đa 500 dòng mỗi lần authorize/exchange) | Hệ thống; chủ tài khoản qua bản xuất dữ liệu (`authIdentities`, không có `subject`) | Google LLC / Meta Platforms (nhận yêu cầu đăng nhập, trả email và mã tài khoản; phạm vi `openid email profile` / `public_profile email`) | `backend/prisma/schema.prisma` models `AuthIdentity`, `OAuthLoginState`; `docs/auth/social-sign-in.md`; runbook §46 |
| Bài kiểm tra đầu vào | `PlacementAttempt`: `score`, `detailSnapshot` (JSON), `recommendedLevelId`, `recommendedBand`, thời điểm | Xếp cấp gợi ý, sinh kế hoạch — **model có, CHƯA có API ghi** (xem mục 7) | PostgreSQL (chưa có dữ liệu thật) | Nếu có dữ liệu: giữ tới khi xoá tài khoản; ẩn danh không xoá | Chưa có API cho người dùng; chỉ đọc để đếm trạng thái (`backend/src/modules/onboarding/onboarding.service.ts:129`) | Không | `backend/prisma/schema.prisma:373-393`; không có writer (`grep -rn "placementAttempt.create" backend/src` → rỗng) |
| Kế hoạch học | `LearningPlan`, `LearningPlanItem`: cấp mục tiêu, band, ngày bắt đầu/kết thúc, bài, lịch, trạng thái | Lộ trình học cá nhân | PostgreSQL | Giữ tới khi xoá tài khoản; ẩn danh **không xoá** | Chủ tài khoản; chỉ số tổng hợp nội bộ (mục 1.6) | Không | `backend/prisma/schema.prisma:395-436` |
| Tiến độ bài/chủ đề | `Progress`, `UserTopicProgress`: trạng thái, điểm, %, thời gian học, hoạt động gần nhất | Hiển thị tiến độ, mở khoá bài | PostgreSQL | Giữ tới khi xoá tài khoản; ẩn danh **không xoá** | Chủ tài khoản; chỉ số tổng hợp nội bộ | Không | `backend/prisma/schema.prisma:1070-1117`; cập nhật qua activity API `backend/src/modules/learning/activity/lesson-activity.controller.ts:46-143` |
| Bài tập đã làm | `LessonExerciseAttempt`: `answer` (JSON), `contentSnapshot`, `isCorrect`, `score`, `durationSeconds`, `submittedAt` | Chấm điểm, xem lại, lịch sử học | PostgreSQL | Immutable fact, **không hard-delete** (ADR-001); ẩn danh giữ nguyên | Chủ tài khoản; giao diện admin không có màn hình xem nội dung (quyền truy cập DB: `[CẦN PO]`) | Không | `backend/prisma/schema.prisma:1042-1068`; ghi qua `backend/src/modules/learning/activity/lesson-activity.service.ts:332-391` |
| Sự kiện học | `LearningEvent`: `type`, `lessonId`/`topicId`/`exerciseId`/`attemptId`, `metadata` (điểm, thời lượng, số lần), `occurredAt` | Vận hành tiến độ, mở khoá, chỉ số sản phẩm tổng hợp | PostgreSQL | Append-only, **không hard-delete** (ADR-001); ẩn danh giữ nguyên | Chủ tài khoản thấy hệ quả; nội bộ đọc để tính chỉ số | Không | `backend/prisma/schema.prisma:1119-1148`; metadata không có IP/thiết bị `backend/src/modules/learning/activity/lesson-activity.service.ts:383-391` |
| Từ đã lưu | `UserWord`, `UserWordProgress` | Sổ từ cá nhân | PostgreSQL | Tới khi xoá tài khoản; ẩn danh **không xoá** | Chủ tài khoản | Không | `backend/prisma/schema.prisma:1150-1178`; API `backend/src/modules/dictionary/dictionary.controller.ts:63-99` |
| Ôn tập ngắt quãng (SRS) | `ReviewCard`, `ReviewSession`, `ReviewEvent` | Lịch ôn, lịch sử chấm — **model có, CHƯA có API ghi** (xem mục 7) | PostgreSQL (chưa có dữ liệu thật) | Nếu có dữ liệu: fact lịch sử, không hard-delete; ẩn danh giữ nguyên | Chưa có API; chỉ đọc trong export (`backend/src/modules/user/jobs/data-export.job.ts:55-56,65`) | Không | `backend/prisma/schema.prisma:1180-1249`; không có writer ngoài test fixture (`grep -rn "reviewCard.create" backend/src` → rỗng) |
| Chat AI (chỉ tài khoản được admin cấp, Q393) | `AiChatAccess` (`kind`, `grantedAt`, `revokedAt`, `tutorEnabled`), `AiConversation` (`kind`, `scenario`: yêu cầu nhập vai người học gõ, tối đa 200 ký tự, lưu nguyên văn, Q397), `AiMessage` (`text`, `citations`), `AiFeedback` (`rating`, `reason`, `note`, bản chép câu hỏi và câu trả lời), `AiTurn`, `AiUsageDay` | Lịch sử hỏi đáp với trợ lý AI, phản hồi về câu trả lời, hạn mức 10 lượt/ngày — M7.4c3 pha a: route ghi quyền (admin), phản hồi, công tắc giảng viên và xoá lịch sử; pha b: `POST /ai/chat` tạo hội thoại, lưu tin của người học (nguyên văn) và câu trả lời, ghi sổ hạn mức (`AiTurn.requestHash` là SHA-256 của nội dung yêu cầu, không đảo ngược được) | PostgreSQL lõi; `rag-api` không lưu và không nhận định danh người dùng (chỉ ghi bảng nội dung công khai `rag_document` khi ingest); app web/mobile không lưu hội thoại trên máy | Tới khi người học xoá (Q391): `DELETE /ai/conversations/:id` xoá một hội thoại, `DELETE /ai/conversations` xoá hết, cả hai mở cả khi chat tắt; tin nhắn và `AiFeedback` đi theo (FK cascade), `AiTurn` ở lại với `messageId = NULL` tới job 30 ngày (xoá lịch sử không hoàn lượt); khi ẩn danh tài khoản **xoá cứng** `AiConversation` (kèm tin, phản hồi), `AiTurn`, `AiUsageDay`, `AiChatAccess` của người đó; quyền mà tài khoản đó (admin) đã cấp cho người khác ở lại; `AiTurn`/`AiUsageDay` chỉ là số đếm (`AiTurn.ragCalledAt` là mốc kỹ thuật "đã gọi dịch vụ AI"), job hằng ngày `ai.purge-quota-ledger` xoá dòng quá 30 ngày (`AiTurn` theo `reservedAt`, trừ lượt còn `reserved`; `AiUsageDay` theo `day`) | Chủ tài khoản; admin xem hỏi–đáp có phản hồi qua `GET /admin/ai/feedback`, không kèm email, tên hay id người học (Q392) | Google Gemini API khi tính năng chạy (ADR-010): câu hỏi, lịch sử gần nhất, nội dung bài, số liệu khử định danh. Backend chỉ gọi `rag-api` nội bộ (`POST /internal/v1/chat`, M7.4c3 pha b) với `turnId` ngẫu nhiên, chức năng, mã cấp HSK, tin nhắn, 6 tin gần nhất và `scenario` (ở mọi lượt của hội thoại nhập vai, lấy từ bản đã lưu); từ M7.4c4 thêm hai thứ, chỉ khi người học bấm: **bản chụp một câu đã làm** ("Hỏi AI": đề, tiêu đề và hướng dẫn của phần và nhóm câu, kỹ năng, lựa chọn, đáp án người học đã chọn, đáp án đúng, lời giải, đúng/sai — đọc từ `ExamAttemptSnapshot`/`ExamAnswer`/`Result` hoặc `LessonExerciseAttempt` của chính người đó, bài phải đã kết thúc; không id bài làm, câu hỏi, đề, media, không tên đề) và **số liệu học khử định danh** (hội thoại giảng viên, chỉ khi công tắc giảng viên bật: cấp đang học và cấp mục tiêu, số bài đã xong và đang học, số ngày từ lần học gần nhất, điểm phần trăm theo kỹ năng và số ngày trước của tối đa 3 bài thi gần nhất, số thẻ đến hạn, tối đa 5 từ hay quên, kỹ năng yếu; không ngày giờ tuyệt đối); không id, email, tên hay token; email và số điện thoại người học tự gõ (và trong mọi chuỗi của bản chụp câu) được thay bằng `[email]`, `[phone]` trước khi gửi (giảm thiểu, không bảo đảm); M7.4c5b thêm `extraSources` (mục từ điển công khai khớp đúng chữ trong tin nhắn, không che vì là nội dung đã xuất bản). Từ M7.4c5 `rag-api` có `POST /internal/v1/chat`: gửi Google (Gemini Interactions API, `store: false`) system prompt, lịch sử và tin nhắn đã che, nội dung bài truy xuất; gửi thêm tin nhắn (kèm đề của câu "Hỏi AI") tới API embedding để truy xuất (chức năng trợ lý và giải thích). Google giữ prompt và câu trả lời 55 ngày, free tier cho người của Google đọc (theo ADR-010, điều khoản Google: chưa kiểm ngoài tài liệu). Chỉ tài khoản người lớn được cấp (Q393, điều khoản Gemini cấm app có người dưới 18). Theo PLAN (08/12/2026) **chưa lần nào chạy với Gemini thật** (chờ key PO). Log: backend ghi `turnId` ngẫu nhiên, kết quả, số lần thử, thời gian; `rag-api` ghi `turnId`, chức năng, cấp, số tin lịch sử, số nguồn, số ký tự, token; không ghi nội dung chat | `backend/prisma/schema.prisma:2322-2450` (model `Ai*`); xoá: `backend/src/modules/ai/ai.controller.ts:78-96`, `ai-chat-data.ts:54-97`, gọi trong ẩn danh `backend/src/modules/user/jobs/anonymize-account.job.ts:195-198`; payload `backend/src/modules/ai/ai-rag-payload.ts:215-216,311-358`, lịch sử 6 tin `ai-chat.service.ts:77,825-832`; Google `ai/services/rag-api/src/provider/gemini.provider.ts:44,270-282`, embedding `ai/services/rag-api/src/retrieval/retrieval.ts:50`, câu truy xuất `ai/services/rag-api/src/chat/chat.controller.ts:175-186`; log `backend/src/modules/ai/ai-chat.service.ts:549-552`, `ai/services/rag-api/src/chat/chat.controller.ts:157-161`; 55 ngày `docs/adr/ADR-010-AI-CHAT-GEMINI.md:21-24`; câu cảnh báo trong ô chat `frontend/src/features/learner-ai/ai-values.ts:274`; `backend/src/modules/ai/ai-chat-data.ts`; `backend/test/ai-chat-data.e2e-spec.ts`; `backend/src/modules/ai/ai.service.ts`, `ai-admin.service.ts`; `backend/test/ai-gateway.e2e-spec.ts`; `backend/src/modules/ai/ai-chat.service.ts`, `ai-rag-payload.ts` (allowlist và che), `ai-chat-context.ts` (bản chụp câu), `ai-coach-summary.ts` (số liệu và hàm chọn theo danh sách cho phép), `ai-learner-level.ts`, `ai-turn-ledger.ts`; `backend/src/modules/ai/jobs/purge-ai-quota-ledger.job.ts`; `backend/test/ai-chat.e2e-spec.ts` |
| Kill switch chat AI (trạng thái hệ thống, M7.4c3) | `AiRuntimeState.enabled`, `reason` (admin tự gõ, tối đa 500 ký tự), `blockedUntil`, `updatedById` (id admin đổi lần cuối), `updatedAt`; mỗi lần cấp, thu hồi quyền hoặc bật tắt ghi `AuditLog` (`ai.access_granted`, `ai.access_revoked`, `ai.runtime_enabled`, `ai.runtime_disabled`) với `actorId` là admin; summary của quyền là trạng thái quyền, của kill switch là `enabled` và `reason` (chữ admin gõ). Gateway tự ghi `blockedUntil` khi provider hết hạn mức và tự tắt (`enabled = false`, `updatedById = NULL`, không ghi `AuditLog`) khi provider báo cấu hình sai | Bật tắt chat không cần deploy; truy vết ai cấp quyền | PostgreSQL lõi | Một dòng, ghi đè; `AuditLog` không xoá (ADR-001), ẩn danh tài khoản không đụng tới hai bảng này | Admin | Không | `backend/prisma/schema.prisma:2434-2450,1668-1686`; `backend/src/modules/ai/ai-admin.service.ts:128-138,170-197`; tự tắt `backend/src/modules/ai/ai-chat.service.ts:657-676` |

### 1.3. Thi thử

| Dữ liệu | Trường / model | Mục đích | Nơi lưu | Giữ bao lâu | Ai truy cập | Bên thứ ba | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Lượt thi | `ExamAttempt`: trạng thái, `startedAt`, `expiresAt`, `submittedAt`, `score`, `maxScore`, `scoringVersion`, `invalidatedReason` | Chạy đề thi thử, chấm điểm, chống thi lại đồng thời | PostgreSQL | Immutable, không hard-delete; ẩn danh giữ nguyên | Chủ tài khoản; giao diện admin không có màn hình xem bài làm (quyền truy cập DB: `[CẦN PO]`) | Không | `backend/prisma/schema.prisma:1584-1616`; API `backend/src/modules/exam/exam.controller.ts` (nhóm `/exam/attempts`) |
| Đề thi đã chốt tại thời điểm thi | `ExamAttemptSnapshot.payload` (JSON), `contentHash`, `testVersion` | Tái lập đề để chấm/giải thích | PostgreSQL | Immutable; là bản sao nội dung đề, không phải dữ liệu người học tạo | Chủ tài khoản (qua API review); nội bộ | Không | `backend/prisma/schema.prisma:1618-1628` |
| Câu trả lời | `ExamAnswer.answer` (JSON), `isFlagged`, `answeredAt`, `lastSavedAt`, `score`, `detailJson` | Lưu bài làm, chấm điểm | PostgreSQL | Immutable, không hard-delete; ẩn danh giữ nguyên | Chủ tài khoản; giao diện admin không có màn hình xem (quyền truy cập DB: `[CẦN PO]`) | Không | `backend/prisma/schema.prisma:1630-1653` |
| Nhật ký thao tác thi | `ExamAttemptEvent`: `type`, `metadata`, `occurredAt` | Chống mất dữ liệu, replay khi autosave, chống gian lận kỹ thuật | PostgreSQL | Immutable, không hard-delete | Nội bộ | Không | `backend/prisma/schema.prisma:1655-1668`; metadata chỉ có số đếm/`bodySha256`/`clientElapsedMs`, không có IP `backend/src/modules/exam/exam.service.ts:1182-1196,1612-1625` |
| Kết quả | `Result`, `ResultSkillScore`: điểm, `passed`, `awardedBand`, `detailJson`, điểm từng kỹ năng | Trả kết quả, lịch sử thi | PostgreSQL | Immutable, không hard-delete; ẩn danh giữ nguyên | Chủ tài khoản | Không | `backend/prisma/schema.prisma:1670-1704` |

### 1.4. Đồng ý (consent) và yêu cầu quyền riêng tư

| Dữ liệu | Trường / model | Mục đích | Nơi lưu | Giữ bao lâu | Ai truy cập | Bên thứ ba | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Bản ghi đồng ý | `Consent`: `type` (`terms`/`privacy`/`analytics`/`marketing`), `consentVersion`, `policyVersion`, `grantedAt`, `revokedAt` | Chứng minh người dùng đã đồng ý văn bản nào, bản nào | PostgreSQL | Fact, giữ nguyên sau khi ẩn danh (ADR-001) | Chủ tài khoản (khi API có); admin không xem | Không | `backend/prisma/schema.prisma:438-453`; enum `ConsentType` `:129-134`; **lưu ý:** API consent (M1.7b2) **chưa có mã nguồn**, xem mục 7 |
| Bổ sung theo Q192/Q197 (kế hoạch, chưa có trong schema) | `Consent` chưa có cột hash văn bản và cột kênh đồng ý; chưa có bảng phiên bản văn bản pháp lý | Q192 chốt lưu `userId`, loại văn bản, version, **hash**, thời điểm, **kênh**, không lưu IP; Q197 chốt hash SHA-256 mỗi phiên bản văn bản lưu ở **bảng phiên bản văn bản pháp lý** (loại, version, sha256, ngày hiệu lực) | — | — | — | — | Schema hiện chỉ có `consentVersion`/`policyVersion` (`backend/prisma/schema.prisma:442-443`); phần bổ sung làm ở **M1.7b2** (PLAN M1.7b2) |
| Yêu cầu xuất dữ liệu | `DataExportJob`: `status`, `outputStorageKey`, `outputExpiresAt`, `startedAt`, `completedAt`, `errorCode` | Xuất dữ liệu theo yêu cầu | PostgreSQL; file JSON ở object storage private | File tải được **24 giờ**; file vật lý xoá sau **7 ngày**; dòng job ở lại (metadata) | Chủ tài khoản; backend | Object storage (xem mục 2) | `backend/prisma/schema.prisma:455-472`; giới hạn 1 yêu cầu/24h `backend/src/modules/user/data-export.service.ts:58-71`; khoá file `backend/src/modules/user/jobs/data-export.job.ts:1144`; TTL 24 giờ `:1163`; purge `backend/src/modules/user/jobs/purge-expired-exports.job.ts:69` |
| Yêu cầu xoá tài khoản | `AccountDeletionRequest`: `status`, `reason` (tự nguyện), `verifiedAt`, `scheduledAt`, `completedAt` | Tiếp nhận và hẹn giờ xoá | PostgreSQL | Giữ làm bản ghi yêu cầu; `reason` bị đặt `NULL` khi ẩn danh | Chủ tài khoản biết `scheduledAt`; nội bộ | Không | `backend/prisma/schema.prisma:474-492`; 7 ngày chờ `backend/src/modules/user/user.service.ts:249`; xoá lý do `backend/src/modules/user/jobs/anonymize-account.job.ts:137-143` |
| Nhật ký kiểm toán | `AuditLog`: `actorId`, `action`, `targetType`, `targetId`, `correlationId`, `beforeSummary`/`afterSummary` (JSON), `createdAt`; cột `ipAddress`, `userAgent` | Truy vết thao tác nhạy cảm (xoá tài khoản, khoá/mở, đổi vai trò, xuất media) | PostgreSQL | Append-only, giữ nguyên sau ẩn danh; **không có job xoá** | Admin (`/admin/audit-logs`) | Không | `backend/prisma/schema.prisma:1334-1352`; ghi audit `backend/src/modules/auth/auth.service.ts:211-218`, `backend/src/modules/user/jobs/anonymize-account.job.ts:145-152`, `backend/src/modules/admin-users/admin-users.service.ts:250-266`; **cột `ipAddress`/`userAgent` chưa được mã nào ghi** (`grep -rn "ipAddress" backend/src`) |

### 1.5. Hạ tầng kỹ thuật có thể chứa dữ liệu cá nhân

| Dữ liệu | Trường / model | Mục đích | Nơi lưu | Giữ bao lâu | Ai truy cập | Bên thứ ba | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Bộ đếm giới hạn tần suất | `RateLimitCounter.key`, `points`, `expireAt` | Chống dò mật khẩu/brute-force, chống lạm dụng | PostgreSQL | Xoá mỗi 60 giây một lần theo `expireAt` (batch 1.000) | Nội bộ | Không | `backend/prisma/schema.prisma:636-645`; `backend/src/infrastructure/rate-limit/postgres-throttler.storage.ts:57-100,114-152` (dọn dẹp `RATE_LIMIT_CLEANUP_INTERVAL_MS = 60_000` tại `:17`) |
| Địa chỉ IP trong khoá đếm (dưới dạng băm) | `RateLimitCounter.key` | Khoá đếm cho khách chưa đăng nhập | PostgreSQL | Tối đa vài phút (cửa sổ 60 giây + chu kỳ dọn) | Nội bộ | Không | Guard trả tracker `ip:<IP>` hoặc `user:<id>` (`backend/src/common/guards/custom-throttler.guard.ts:41-50,96-104`); guard **không** override `generateKey`, `app.module.ts` không đặt `generateKey` (`grep -rn "generateKey" backend/src` rỗng), nên key là `generateKey` mặc định của `@nestjs/throttler`: SHA-256 của `"<Class>-<handler>-<tên throttler>-<tracker>"` (`backend/node_modules/@nestjs/throttler/dist/throttler.guard.js:148-151`, gọi tại `:115`); storage chỉ nhận key đã băm và ghi vào `RateLimitCounter.key` (`backend/src/infrastructure/rate-limit/postgres-throttler.storage.ts:57-75`), khớp comment schema (`backend/prisma/schema.prisma:636-638`). Với khách chưa đăng nhập, IP **chỉ tồn tại dưới dạng SHA-256 của chuỗi có tiền tố route + IP** — đây là **giả danh hoá, không phải ẩn danh** (không gian IPv4 brute-force được), sống tối đa vài phút |
| Khoá đếm theo email (đã băm) | `RateLimitCounter.key` = SHA-256 của `login:email:<email>` / `password-reset:email:<email>` | Giới hạn thử đăng nhập/đặt lại theo email | PostgreSQL | Như trên (xoá khi hết hạn; reset sau đăng nhập thành công) | Nội bộ | Không | `backend/src/modules/auth/auth.service.ts:248-256` (`login:email:`), `:669-681` (`password-reset:email:`): tự băm rồi gọi **trực tiếp** `rateLimitStorage.increment`, **không** đi qua `ThrottlerGuard`/`generateKey` → key chỉ **một lớp** SHA-256 của `login:email:<email>` hoặc `password-reset:email:<email>`; các bộ đếm của guard cho cùng route là key riêng, không phải băm hai lớp cùng một giá trị |
| Khoá đếm của chat AI (M7.4c3 pha b) | `RateLimitCounter.key` = `ai:user:<userId>:minute:<phút>` (id người dùng dạng số, **không băm**), `ai:project:minute:<phút>`, `ai:project:day:<ngày Pacific>` (không gắn người dùng) | 3 tin/phút mỗi người; trần lời gọi provider của cả project | PostgreSQL | Khoá theo phút: hết phút đó + chu kỳ dọn 60 giây; khoá theo ngày: tới nửa đêm Pacific kế tiếp | Nội bộ | Không | `backend/src/modules/ai/ai-turn-ledger.ts` (`aiCounterKeys`, `takeCounter`); `backend/test/ai-chat.e2e-spec.ts` |
| Hạn mức upload media (admin) | `MediaUploadRateLimit.actorId`, `windowStartedAt`, `requestCount` | Giới hạn tần suất upload của biên tập viên | PostgreSQL | Cửa sổ đếm theo actor | Nội bộ | Không | `backend/prisma/schema.prisma:627-634` |
| Media do admin/biên tập viên tải lên | `Media.url`, `storageKey`, `originalFilename`, `checksum`, `uploadedById`; `MediaIngestion.actorId`, `originalFilename`, `checksum` | Nội dung khóa học (audio/ảnh), kiểm duyệt | Object storage private + PostgreSQL | Nội dung hệ thống, soft-delete `deletedAt` | Admin/biên tập viên; người học qua API cấp quyền | Object storage (xem mục 2) | `backend/prisma/schema.prisma:530-625`; khoá `media/<năm>/<tháng>/<uuid>.<ext>` `backend/src/modules/cms/media-ingestion/media-ingestion.policy.ts:56`; URL nội bộ `/api/v1/media/<id>/access` `backend/src/modules/cms/media-ingestion/media-ingestion.service.ts:1229` |
| File xuất dữ liệu | Object JSON tại khoá `privacy-exports/<userId>/<exportId>-<hex>.json` | Trả dữ liệu cho chủ tài khoản | Object storage private | Tối đa 7 ngày (xem 1.4) | Chủ tài khoản qua endpoint có xác thực | Object storage | `backend/src/modules/user/jobs/data-export.job.ts:1144` |
| Nội dung mail giao dịch | Địa chỉ người nhận, tiêu đề, nội dung (xác thực email / đặt lại mật khẩu / thông báo xoá tài khoản) | Gửi mail giao dịch | Dịch vụ mail + hàng đợi job (PostgreSQL) | Theo nhà cung cấp mail `[CẦN PO]` | Hệ thống; nhà cung cấp mail | Nhà cung cấp mail (mã chọn bằng biến `MAIL_PROVIDER`, xem mục 2) | `backend/src/infrastructure/mail/mailer.module.ts:20-35`; `backend/src/modules/auth/jobs/send-password-reset.job.ts:107-108`; `backend/src/modules/user/jobs/send-account-deletion-scheduled.job.ts:135-136` |
| Log máy chủ web (nginx) | Địa chỉ IP (`$remote_addr`), method, URI (không kèm query), status, thời gian, `request_id` | Vận hành, điều tra sự cố, chống lạm dụng route media | File log trên máy chủ | `[CẦN PO]` (chính sách log của hạ tầng) | Vận hành `[CẦN PO]` | Không | `ops/nginx/media-security-http.conf:2-5`; `ops/nginx/media-security.conf:12,21,29` |
| Log ứng dụng | Chỉ `requestId` + tên lỗi khi có lỗi không xử lý; không ghi email/mật khẩu/token/IP/user-agent | Chẩn đoán | stdout (ConsoleLogger) | `[CẦN PO]` | Vận hành | Không | `backend/src/main.ts:29`; `backend/src/common/filters/global-exception.filter.ts:52-56`; không tìm thấy log chứa email/user (`grep -rn "logger\\.(log\|warn\|error).*email" backend/src` → rỗng) |
| Hàng đợi job | Payload job chứa `userId`/`requestId`/`exportId` | Xử lý nền (mail, export, ẩn danh) | PostgreSQL (pg-boss) | Theo retention của job queue `[CẦN PO]` | Worker | Không | `backend/src/infrastructure/jobs/job-queue.port.ts:5-20`; `backend/src/worker.module.ts:11-40` |

### 1.6. Dùng nội bộ cho chỉ số sản phẩm

| Dữ liệu | Mục đích | Ai truy cập | Bên thứ ba | Bằng chứng |
| --- | --- | --- | --- | --- |
| `User.createdAt`, `role`, `LearningPlan`, `LearningEvent` dạng **tổng hợp** (đếm) | Tính activation, lesson completion P0 (M2.8) | Nội bộ, script chỉ đọc | Không có analytics bên thứ ba trong mã nguồn | Script `READ ONLY`, chỉ in JSON tổng hợp: `backend/scripts/analytics/p0-product-metrics.ts:3,61,69`; định nghĩa `docs/analytics/P0_PRODUCT_METRICS.md:5-9,29-36,50`; ADR-008 §10 `docs/adr/ADR-008-TECHNOLOGY-STACK-DECISIONS.md:155-162` |

## 2. Chuyển ra bên thứ ba / hạ tầng ngoài

Chỉ liệt kê thứ **mã nguồn** chứng minh. Nơi đặt server, region, nhà cung cấp production cụ thể
đều là `[CẦN PO]` vì repo không chứa cấu hình đó và session này không đọc `.env*`.

| Thành phần | Dữ liệu đi qua | Bằng chứng | Chưa xác định |
| --- | --- | --- | --- |
| Object storage S3 (private bucket) | File media nội dung; file JSON xuất dữ liệu của người dùng | Adapter `s3`: `backend/src/infrastructure/storage/s3-object-storage.adapter.ts:25-45`; bucket lấy từ config `media.bucket` `:36`; object storage port `backend/src/infrastructure/storage/object-storage.port.ts:43` | Nhà cung cấp/region/bucket production `[CẦN PO]` |
| Dịch vụ mail | Địa chỉ email người nhận + nội dung mail giao dịch | Chọn adapter theo `MAIL_PROVIDER`: `ses` (Amazon SES v2) hoặc `mailpit`/`memory` khi dev `backend/src/infrastructure/mail/mailer.module.ts:20-35`; `backend/src/infrastructure/mail/ses-mailer.adapter.ts:1` | Provider production, region, chính sách lưu log mail `[CẦN PO]` |
| PostgreSQL | Toàn bộ dữ liệu ở mục 1 | `backend/prisma/schema.prisma:4-7` | Nơi đặt DB, backup, mã hoá at-rest `[CẦN PO]` |
| nginx (edge) | IP, URI, status của request (log truy cập) | `ops/nginx/media-security-http.conf:2-5` | Nơi lưu log, thời gian giữ `[CẦN PO]` |
| Google Gemini API (qua `rag-api`, chỉ tài khoản được cấp, Q393) | Tin nhắn và lịch sử đã che email/số điện thoại, yêu cầu nhập vai, bản chụp câu "Hỏi AI", số liệu học khử định danh, nội dung bài công khai; không id, email, tên, token (chi tiết mục 1.2) | `ai/services/rag-api/src/provider/gemini.provider.ts:44,270-282`; `backend/src/modules/ai/ai-rag-payload.ts:311-358` | Chưa chạy với key thật (PLAN 08/12/2026); Google giữ 55 ngày, free tier cho người đọc (ADR-010:21-24); nơi xử lý ngoài Việt Nam `[CẦN PO/LEGAL]` |
| Google ML Kit (Android, tra từ bằng camera, M7.5b) | Theo trang data disclosure của ML Kit (danh sách chung cho mọi tính năng, đọc 11/12/2026): thông tin máy (hãng, đời máy, phiên bản và bản dựng hệ điều hành, bộ tăng tốc ML), thông tin app (tên gói, phiên bản), mã theo lượt cài (không nhằm định danh người hay máy), số liệu hiệu năng (độ trễ), cấu hình API (định dạng, độ phân giải ảnh), kích cỡ đầu vào/đầu ra, phiên bản tính năng, loại sự kiện và mã lỗi; dùng để chẩn đoán và thống kê sử dụng, mã hoá HTTPS khi gửi, không chuyển cho bên thứ ba. Trang không ghi gửi ảnh hay chữ nhận được | Thư viện bản bundled `com.google.mlkit:text-recognition-chinese:16.0.1` `mobile/modules/hanzi-ocr/android/build.gradle:21`, gọi tại `mobile/modules/hanzi-ocr/android/src/main/java/vn/hanlo/hanziocr/HanziOcrModule.kt:52`; https://developers.google.com/ml-kit/android-data-disclosure; câu ở trang Quyền riêng tư: Q446 câu 4 | Trang không có mục riêng cho Text Recognition v2; chưa đo lưu lượng thật của app (emulator đã tắt mạng ở M7.5b B1) |
| YouTube / Google (trình xem video, M3.8b) | Chỉ sau khi người học bấm "Phát video": trình duyệt (web) hoặc WebView (mobile) tải `https://www.youtube.com/iframe_api` và khung `https://www.youtube-nocookie.com/embed/<id>`; Google nhận IP, user agent, Referer/origin của trang và id video; request tới `www.youtube.com` (nạp `iframe_api`) có thể mang cookie Google/YouTube sẵn có của trình duyệt, khung phát thì ở `youtube-nocookie.com`. Backend không gọi YouTube; không gửi email, tên, id người học | Web: CSP `frame-src https://www.youtube-nocookie.com` chỉ cho `/learn/videos/<id>` `frontend/src/lib/security/content-security-policy.ts:15,45-46`; script nạp khi bấm phát `frontend/src/features/learner-videos/youtube-api.ts:9-10`, `frontend/src/features/learner-videos/video-player.tsx:108-111`. Mobile: WebView với `baseUrl` = `https://<bundle id>` `mobile/src/video/player-bridge.ts:16,29,66`, `mobile/src/app/videos/[id].tsx:188-191`; điều hướng ngoài trang gốc và khung nhúng bị chặn, link YouTube mở bằng URL dựng lại, chỉ ngay sau khi người học chạm vào khung phát (`mobile/src/video/webview-navigation.ts`). Shadowing của video dùng chung bộ ghi trên thiết bị (mục 7, dòng ghi âm): `frontend/src/features/learner-videos/video-shadowing.tsx:25`, `mobile/src/app/videos/[id].tsx:119` | Google có đặt cookie/bộ nhớ trong khung nocookie sau khi phát hay không: chưa đo; Google có đặt cookie/bộ nhớ khi tải script từ www.youtube.com hay không: chưa đo; trong WebView mới của app ban đầu không có cookie; câu cho người học `[CẦN PO/LEGAL]` |

Không có: analytics bên thứ ba, quảng cáo, SDK bên thứ ba trong frontend (CSP chỉ `'self'`, trừ trình xem video ở bảng trên,
`connect-src 'self'` — `frontend/src/lib/security/content-security-policy.ts:19-49`), dịch vụ
chấm phát âm, cổng thanh toán trong mã nguồn hiện tại. Dịch vụ AI: có mã adapter Gemini trong
`ai/services/rag-api` (M7.4b) nhưng **chưa từng được gọi với key thật**; backend gọi `rag-api` ở `POST /ai/chat` (M7.4c3 pha b,
sau cờ mặc định tắt), `rag-api` nhận ở `POST /internal/v1/chat` (M7.4c5) và gửi tiếp tới Gemini (bảng trên).

## 3. Dữ liệu KHÔNG lưu (và bằng chứng)

- **Không lưu IP/user-agent trong bản ghi đồng ý:** model `Consent` không có cột IP
  (`backend/prisma/schema.prisma:438-453`). Lưu ý: IP vẫn xuất hiện tạm thời trong bộ đếm rate
  limit (mục 1.5) và trong log nginx (mục 1.5) — không phải trong bản ghi consent.
- **Không lưu token gốc:** chỉ `tokenHash` SHA-256 (`UserSession`, `PasswordResetToken`,
  `EmailVerificationToken` — `backend/prisma/schema.prisma:310,329,342`; băm tại
  `backend/src/modules/auth/auth.service.ts:507-509,629,709`).
- **Không lưu mật khẩu bản rõ:** chỉ hash Argon2id + pepper
  (`backend/src/modules/auth/utils/password-hasher.ts:1-30`).
- **Browser không giữ bearer token:** token nằm trong cookie `HttpOnly`, `SameSite=Lax`,
  `Secure` ở production (`frontend/src/lib/auth/session-cookie.ts:12-19,75,94`;
  ADR-003 `docs/adr/ADR-003-FRONTEND-FOUNDATION-ADMIN-SESSION-BFF.md:44-49`); không có
  `localStorage`/`sessionStorage` trong `frontend/src` (grep rỗng).
- **Không lưu nội dung câu trả lời trong event autosave:** chỉ số đếm + hash
  (`backend/src/modules/exam/exam.service.ts:1186-1194,1617-1624`).
- **Không lưu `reason` xoá tài khoản sau khi ẩn danh:** `reason = NULL`
  (`backend/src/modules/user/jobs/anonymize-account.job.ts:137-143`).

## 4. Vòng đời xoá tài khoản (theo mã hiện tại)

1. `POST /users/me/deletion-request` yêu cầu xác thực lại mật khẩu; sai mật khẩu trả `400`
   `INVALID_PASSWORD` (`backend/src/modules/user/user.service.ts:152-190`;
   `backend/src/modules/user/user.controller.ts:88-104`).
2. Trong transaction: tạo `AccountDeletionRequest` với `scheduledAt = now + 7 ngày`, chuyển
   `User.status = deletion_pending`, đặt `deletedAt`, thu hồi mọi `UserSession`, xoá token
   reset/xác thực chưa dùng (`backend/src/modules/user/user.service.ts:241-286`).
3. Trong 7 ngày, đăng nhập lại đúng mật khẩu sẽ huỷ yêu cầu; đăng nhập sau hạn bị chặn và
   không lộ trạng thái tài khoản (`backend/src/modules/auth/auth.service.ts:112-235`;
   ADR-001 `docs/adr/ADR-001-IMMUTABLE-EVENT-RETENTION-AND-ACCOUNT-DELETION.md:85-92`).
4. Worker `privacy.anonymize-account` sau hạn: đổi email thành
   `deleted+<id>@anonymized.invalid`, `name = NULL`, thay hash mật khẩu bằng giá trị ngẫu nhiên,
   `status = anonymized`; xoá `displayName`/`avatarUrl`; xoá sạch session/token; `reason = NULL`
   (`backend/src/modules/user/jobs/anonymize-account.job.ts:94-152`). Cùng transaction, **xoá cứng**
   dữ liệu chat AI của tài khoản: hội thoại (kèm yêu cầu nhập vai đã lưu), tin nhắn, phản hồi, sổ hạn mức, quyền dùng chat và công
   tắc giảng viên AI (`deleteAiDataOfUser`, `backend/src/modules/ai/ai-chat-data.ts`). Chat là nội dung
   người học tự viết, không phải event/snapshot/immutable fact của ADR-001, nên không giữ dưới định
   danh giả (Q391).
5. **Giữ lại** dưới `User.id` giả danh: bài tập, sự kiện học, tiến độ, SRS, bài thi, kết quả,
   consent, audit (ADR-001 `docs/adr/ADR-001-IMMUTABLE-EVENT-RETENTION-AND-ACCOUNT-DELETION.md:36-48`;
   danh sách model giữ nguyên trong export coverage `backend/src/modules/user/jobs/data-export.job.ts:37-65`).
   Hiện **chưa có job** purge `Progress`/`UserWord`/`ReviewCard`/`LearningPlan` sau ẩn danh —
   ADR-001 chỉ nói "có thể purge bằng privacy job riêng sau khi retention được duyệt"
   (`:33-34`). **Q201 (02/11/2026):** bản 1.0 **không purge** dữ liệu học sau ẩn danh; dữ liệu
   được giữ dưới định danh giả, không còn liên kết tới email/tên; văn bản privacy ghi rõ điều này.

## 5. Xuất dữ liệu (theo mã hiện tại)

- Chỉ chủ tài khoản `active`, tối đa 1 yêu cầu/24 giờ
  (`backend/src/modules/user/data-export.service.ts:37-71`).
- File JSON một file, ghi vào object storage private, tải được trong 24 giờ, xoá sau 7 ngày
  (`backend/src/modules/user/jobs/data-export.job.ts:1150,1163`;
  `backend/src/modules/user/jobs/purge-expired-exports.job.ts:69`).
- Snapshot đọc ở mức `RepeatableRead`; loại trừ `PasswordResetToken`,
  `EmailVerificationToken`, `UserSession.tokenHash`, media/CMS
  (`backend/src/modules/user/jobs/data-export.job.ts:37-185,1106`).
- Mục `aiChat` của file (M7.4c2, Q391): quyền dùng chat và công tắc giảng viên AI, mọi hội thoại
  kèm yêu cầu nhập vai đã lưu (`scenario`, Q397), tin nhắn, nguồn trích và phản hồi, số lượt đã dùng theo ngày và sổ lượt (`clientEventId`, trạng
  thái, ngày, giờ giữ chỗ); không gồm id nội bộ của tin nhắn, admin đã cấp quyền, hash request, mốc `ragCalledAt`, hay
  bản chép câu hỏi và câu trả lời trong phản hồi (nội dung gốc đã có trong tin nhắn) (`readAiChatExport`, `backend/src/modules/ai/ai-chat-data.ts`).
- Endpoint tải có xác thực, `Cache-Control: no-store`, đối soát checksum
  (`backend/src/modules/user/user.controller.ts:124-150`;
  `backend/src/modules/user/data-export.service.ts:183-185`).

## 6. Nơi lưu, thời gian giữ, người truy cập — tóm tắt theo nhóm

| Nhóm | Lưu ở đâu | Giữ bao lâu | Truy cập |
| --- | --- | --- | --- |
| Tài khoản/xác thực | PostgreSQL | Tới khi xoá + ẩn danh; session tối đa 120 ngày (cấu hình 90 + dọn 30) | Chủ tài khoản, admin (email/tên/trạng thái), backend |
| Học tập/thi | PostgreSQL | Vĩnh viễn dưới id giả danh sau ẩn danh (ADR-001) | Chủ tài khoản, backend |
| Consent | PostgreSQL | Fact, giữ nguyên | Chủ tài khoản (khi API có), backend |
| Yêu cầu/xuất dữ liệu | PostgreSQL + object storage | File 7 ngày; metadata job giữ lại | Chủ tài khoản, backend |
| Hạ tầng kỹ thuật | PostgreSQL, log nginx | Rate limit vài phút; log hạ tầng `[CẦN PO]` | Vận hành `[CẦN PO]` |

## 7. Tính năng CHƯA có mã nguồn (cập nhật ở bản sau)

Các mục dưới đây **không** được mô tả là đang hoạt động trong privacy/terms 1.0, trừ phần
"đã có trong kế hoạch và consent sẽ xin riêng khi ra mắt":

| Tính năng | Trạng thái mã nguồn | Bằng chứng | Ghi chú cho văn bản |
| --- | --- | --- | --- |
| Consent API + ô tick khi đăng ký (M1.7b2, Q188/Q190/Q192/Q193) | **Chưa có** | PLAN M1.7b2 (⬜); không có controller/module consent (`grep -rn "consent" backend/src --include=*.ts` chỉ thấy job export); UI đăng ký hiện dùng câu thụ động "Bạn đồng ý với…" `frontend/src/features/learner-auth/learner-auth-alternatives.tsx:77-82` | Văn bản 1.0 chỉ được publish **sau khi** M1.7b2 xong (M2.1f gắn M1.7b2 — PLAN M2.1f). Ghi chú duyệt phải nêu điều kiện này |
| Bài kiểm tra đầu vào (model `PlacementAttempt`) | Model + đọc để đếm, **không có API ghi** | `backend/prisma/schema.prisma:373-393`; `onboarding.service.ts:129` chỉ `count`; `grep -rn "placementAttempt.create" backend/src` rỗng | Không mô tả là dữ liệu đang thu thập |
| Ôn tập ngắt quãng (model `ReviewCard`/`ReviewSession`/`ReviewEvent`) | Model + đọc trong export, **không có API ghi/controller** | `backend/prisma/schema.prisma:1180-1249`; `data-export.job.ts:55-56,65`; `grep -rn "reviewCard.create" backend/src` rỗng (chỉ test fixture `backend/test/data-export.e2e-spec.ts:447`) | Không mô tả là dữ liệu đang thu thập |
| Analytics sản phẩm có consent (M2.8 + Q190) | Chưa có `ProductEvent`/consent analytics | ADR-008 §10 `docs/adr/ADR-008-TECHNOLOGY-STACK-DECISIONS.md:157-162`; chỉ số hiện tính từ dữ liệu học first-party `docs/analytics/P0_PRODUCT_METRICS.md:5-9` | Nêu rõ "chưa có; khi ra mắt sẽ xin consent riêng, mặc định tắt" |
| Thông báo/nhắc học + marketing (M5.8) | Nhắc học qua email: có (M2.B7, 11/12/2026); thông báo đẩy (M7.3) và marketing (M5.8): chưa có | Job `SendStudyRemindersJob` trong `backend/src/worker.module.ts`; chỉ gửi khi người học bật "Nhắc nhở" (Q463, không cần consent marketing) | Nêu rõ nhắc học qua email theo giờ người học chọn, tắt được ở Hồ sơ, mục "Nhắc học" (link "Tắt nhắc nhở" trong email mở tới đó, F3); thông báo đẩy và marketing chưa có |
| Ghi âm phát âm (M7.2) | Chưa có API; chỉ có model. Web có ghi âm **luyện nói trên thiết bị** (Q386): không gửi lên server, bản ghi bị thu hồi khi ghi lại hoặc rời màn/sang từ khác (không có nút huỷ riêng). Mobile (M7.7b Pha 2d, Q385/Q386, merge `75ffae7`): ghi bằng `expo-audio` vào cache của app, không gửi lên server, file bị xoá khi ghi lại, huỷ hoặc rời bước, và được quét lại khi mở màn (bắt cả bản ghi sót khi app bị tắt); mic chỉ xin khi bấm Nói, tắt ghi âm nền. Vẫn chưa có API chấm phát âm. Câu "chưa ghi âm" ở cột ghi chú nay chỉ còn đúng cho bản ghi gửi lên máy chủ | PLAN M7.2; model `PronunciationAttempt.audioId` `backend/prisma/schema.prisma:1527-1542`, job export có đọc bảng này `backend/src/modules/user/jobs/data-export.job.ts:802`; không có controller pronunciation (`grep -rn "pronunciation" backend/src/modules --include=*.controller.ts` rỗng); web (đọc tại `a28c9a1`): ghi bằng `MediaRecorder`, giữ trong Blob/object URL, `URL.revokeObjectURL` khi ghi lại và khi unmount `frontend/src/features/learner-lesson/recording.ts:56-58,69,78-88,106-112`, phát lại tại máy `frontend/src/features/learner-lesson/practice-bar.tsx:93`, đổi từ thì gắn lại component `frontend/src/features/learner-lesson/vocabulary-unit-flow.tsx:377-378`; mobile (đọc lại tại `4a8b348`): xin quyền khi bấm `mobile/src/audio/practice-recorder.ts:174`, xoá bản ghi `:84,129,188`, quét khi mở `:51`, hàm xoá và quét `mobile/src/audio/recordings.ts:18,37`, câu xin micro và tắt ghi âm nền `mobile/app.json:40-42`; không có lời gọi mạng trong `mobile/src/audio/` (grep `fetch\|upload` rỗng). Azure (M7.2) chưa có mã | Nêu rõ "chưa ghi âm; khi ra mắt consent riêng, xoá bản ghi sau 30 ngày" |
| AI chat/RAG (M7.4) | Route chat `POST /ai/chat` có ở backend sau cờ `AI_CHAT_ENABLED` mặc định tắt và danh sách tài khoản được cấp (M7.4c3 pha b); `rag-api` có `POST /internal/v1/chat` từ M7.4c5 (`ai/services/rag-api/src/chat/chat.controller.ts:68`), nhưng theo PLAN chưa lần nào chạy với Gemini thật; log backend không ghi nội dung chat. Đã có: bảng `Ai*` ở backend (M7.4c2), các route trạng thái, lịch sử, phản hồi, công tắc giảng viên và admin sau cờ `AI_CHAT_ENABLED` mặc định tắt (M7.4c3 pha a), `ai/services/rag-api` với ingest và truy xuất nội dung công khai, adapter Gemini chưa từng gọi thật (M7.4b) | PLAN M7.4; `backend/src/modules/ai/ai-chat-data.ts`; `ai/README.md`; `docs/api/api.md` mục A.14; `backend/test/ai-chat.e2e-spec.ts` (payload không định danh, log không có nội dung) | Mô tả ở mục "Trợ lý AI" trên `/privacy` (Q444), câu chữ trong `frontend/src/features/privacy/privacy-feature-notes.ts` |
| Tra từ bằng camera (M7.5b, Q417/Q418/Q421/Q441/Q446) | Có mã từ M7.5b B1 (app). Chụp ảnh tĩnh `expo-camera` `mobile/src/app/ocr.tsx:121` hoặc chọn ảnh bằng Photo Picker/PHPicker, không xin quyền thư viện `mobile/src/app/ocr.tsx:108`, `mobile/app.json:60`; ảnh trên 10 MB bị từ chối `mobile/src/ocr/ocr-model.ts:26`. Nhận chữ trên máy: Android ML Kit bản bundled `HanziOcrModule.kt:52`, iOS Apple Vision `zh-Hans` `mobile/modules/hanzi-ocr/ios/HanziOcrModule.swift:21,29`. Ảnh không lưu ra thư viện, không gửi lên máy chủ: bị xoá ngay sau khi đọc, kể cả khi lỗi `mobile/src/app/ocr.tsx:103` (`deleteOcrPhoto` `mobile/src/ocr/ocr-model.ts:36`); thư mục tạm `<cache>/Camera` và `<cache>/ImagePicker` được quét khi mở và khi rời màn `mobile/src/app/ocr.tsx:67,70` (`sweepOcrPhotos` `mobile/src/ocr/ocr-model.ts:46`). Chỉ chữ người học chọn rồi bấm "Tra cứu từ điển" được gửi tới `GET /dictionary?query=` `mobile/src/app/ocr.tsx:131`. Quyền camera: Android giải thích bằng câu Q441 trước khi hệ thống hỏi `mobile/src/ocr/use-camera-access.ts:20`; tắt ghi âm và quét mã vạch của `expo-camera` `mobile/app.json:53-54`. Web không có tính năng này (ô "Nhận diện chữ" và nút camera ở Tra từ hiện "sắp ra mắt") | `mobile/src/app/ocr.tsx`, `mobile/src/ocr/`, `mobile/modules/hanzi-ocr/`; test `mobile/src/__tests__/ocr-screen.test.tsx`, `ocr-model.test.ts`; đo trên iOS Simulator và emulator Android ở M7.5b B1 (proxy không thấy request nào trong lúc chọn ảnh và nhận chữ; cache ảnh rỗng sau khi đọc, thư mục bị xoá khi rời màn, iOS) | Mô tả ở mục "Tra từ bằng camera" trên `/privacy` web và màn Quyền riêng tư mobile (Q446, M7.5b B2), câu chữ trong `frontend/src/features/privacy/privacy-feature-notes.ts` và `mobile/src/privacy/privacy-notes.ts`; không công tắc riêng (Q417) |
| Tra bằng chữ viết tay (M7.5a, Q419/Q465/Q466) | Có mã từ M7.5a (app). Tab "Viết tay" của màn Nhận diện chữ: nét người học vẽ chỉ nằm trong state của màn (`mobile/src/ui/handwriting-pad.tsx`, `mobile/src/app/ocr.tsx`), được so trên máy với trung tuyến nét đóng gói sẵn trong app (`mobile/src/handwriting/recognize.ts`, `mobile/src/handwriting/medians-pack.ts`, sinh từ `backend/content/hanzi/makemeahanzi/graphics-hsk1-9/`); không lưu, không gửi đi, không có lời gọi mạng nào khi vẽ hay nhận chữ. Chỉ chữ người học chọn rồi bấm "Tra cứu từ điển" được gửi tới `GET /dictionary?query=`, như tab Camera. Web không có tính năng này (lối vào hiện "Dùng trên app", Q457) | `mobile/src/__tests__/ocr-handwriting.test.tsx` (không `fetch` khi vẽ và nhận chữ; chỉ gửi chữ đã chọn), `handwriting-*.test` | Câu 7 của mục "Tra từ bằng camera" trên `/privacy` web và màn Quyền riêng tư mobile (Q466); không công tắc riêng |
| Nhắc học trên điện thoại (M7.3, Q484–Q487) | Có mã từ M7.3 (app). Thông báo cục bộ của `expo-notifications`: app tự đặt 9 lịch, mỗi ngày một lịch, trên máy theo giờ nhắc của mục tiêu (`mobile/src/reminders/`); nội dung "Đến giờ học rồi" / "Dành {số} phút học tiếng Trung hôm nay nhé.", không có tên hay dữ liệu cá nhân. Không push từ server, không EAS, không Firebase; app không lấy token push. Server chỉ nhận `PUT /users/me/reminder-device { active }` để không gửi email nhắc học khi app đang nhắc (Q485). Giới hạn đã biết: mốc là một giá trị cho mỗi tài khoản, máy nào báo sau thắng; máy không có quyền thông báo hoặc vừa đăng xuất sẽ gửi `false`, làm email chạy lại dù máy khác vẫn đang nhắc (có thể nhận trùng, không mất nhắc). Ngày học xong bài trên máy được lưu trên máy (SecureStore) để bỏ nhắc ngày đó. Xin quyền thông báo khi bật "Nhắc học", có câu giải thích trước (Q486) | `mobile/src/__tests__/reminders.test.ts` (không gọi `getDevicePushTokenAsync`/`getExpoPushTokenAsync`), `notifications-screen.test.tsx`, `backend/test/user-profile.e2e-spec.ts`, `study-reminders.e2e-spec.ts` [R8] | Mục "Nhắc học" trên `/privacy` web và màn Quyền riêng tư mobile (Q487); công tắc "Nhắc học" ở Hồ sơ › Tùy chọn thông báo |
| OAuth Google/Apple/Facebook (M2.1e) | Google và Facebook: có (M2.1e, 11/12/2026, khi môi trường có khoá); Apple: chưa có | `backend/src/modules/auth/oauth/`; `docs/auth/social-sign-in.md` | Nêu nhà cung cấp nhận gì (yêu cầu đăng nhập) và mình nhận gì (email, mã tài khoản); Apple chưa có |
| Thanh toán/gói trả phí | Chưa có | Không có mã thanh toán (`grep -rn "payment\|checkout\|vnpay\|momo" backend/src` chỉ khớp `Permissions-Policy` `backend/src/config/runtime-security.ts:11-18`) | Không nhắc |
| UI xuất dữ liệu / xoá tài khoản cho người học | Chưa có | API có (`backend/src/modules/user/user.controller.ts:88-150`) nhưng frontend chỉ có generated types, không có màn hình (`frontend/src/app/(learner)/learn/profile/page.tsx:14` "Minimal profile until module 04/06 ships") | **Q195:** người dùng gửi yêu cầu qua kênh liên hệ ở mục Liên hệ; app sẽ có nút ở bản sau |

## 8. Phát hiện bất thường từ mã nguồn (cần xử lý trước publish)

1. **`UserSession.ipAddress`/`userAgent` là cột chết.** Có trong schema và được job export
   đọc (`backend/src/modules/user/jobs/data-export.job.ts:369`) nhưng không có mã ghi → luôn
   `NULL`. Không được mô tả là "thu thập IP/thiết bị phiên".
2. **`AuditLog.ipAddress`/`userAgent` là cột chết.** DTO admin ghi chú các trường này không rời
   API (`backend/src/modules/admin-users/dto/admin-audit-log-response.dto.ts:19`), nhưng không
   có writer nào đặt giá trị.
3. **`Consent` chưa có hash văn bản và kênh đồng ý**; Q192 đã chốt **có**, bổ sung ở M1.7b2 cùng bảng phiên bản văn bản pháp lý (Q197).
4. **Bản ghi consent giữ nguyên sau ẩn danh** theo ADR-001 (`Consent` nằm trong danh sách fact
   giữ lại; export coverage `backend/src/modules/user/jobs/data-export.job.ts:45`) — quyết định
   đúng theo ADR nhưng văn bản privacy cần nói rõ.
5. **Nhắc học qua email chạy từ M2.B7 (11/12/2026)** — trước đó `reminderEnabled`/`reminderTime`
   chỉ được lưu. Văn bản privacy cần nói: email nhắc học gửi tới địa chỉ đã xác minh khi người học
   bật nhắc nhở, tắt được ở Hồ sơ, mục "Nhắc học" (`/learn/profile?anchor=nhac-hoc#nhac-hoc`, link "Tắt nhắc nhở"
   của email mở tới đó, GĐ5-CLOSE F3); chưa có thông báo đẩy (M7.3). Dòng `StudyReminderDispatch`
   (chỉ `userId` và ngày) còn tới 35 ngày sau ngày nhắc kể cả khi tài khoản đã ẩn danh (F13).
6. **Ghi công CC-CEDICT chưa đủ theo Q181.** Chi tiết:
   - Trang chi tiết từ chỉ hiện "Nguồn:" + "Phiên bản:"
     (`frontend/src/features/learner-dictionary/word-detail.tsx:316-320`), chưa có dòng giấy phép
     CC BY-SA 4.0/liên kết; khối này lại nằm trong mục "Ví dụ" và **chỉ render khi từ có câu ví
     dụ** (`word-detail.tsx:308`).
   - Chưa có trang "Giới thiệu" riêng để đặt ghi công; "Giới thiệu" hiện chỉ là anchor trong
     landing.
   - **Chi phí sửa thấp:** API từ điển đã trả `license`/`attribution`
     (`backend/src/modules/dictionary/dto/dictionary-word-response.dto.ts:17-22`) nhưng contract
     frontend bỏ hai trường này (`frontend/src/features/learner-dictionary/dictionary-contract.ts:32`)
     → chỉ cần sửa contract + hiển thị, không đổi schema.
   - **Điều kiện publish** (Q196): frontend hiển thị ghi công đủ (tên nguồn + giấy phép
     CC BY-SA 4.0 + liên kết) ở chi tiết từ và trang Giới thiệu — làm trong task M1.1. Không còn
     là câu hỏi cho PO.

## 9. Câu hỏi phải chốt trước khi publish v1.0

| # | Câu hỏi | Loại |
| --- | --- | --- |
| 1 | Tên pháp nhân, địa chỉ, mã số thuế/đăng ký kinh doanh của đơn vị vận hành Hán Lộ | `[CẦN PO/LEGAL]` |
| 2 | Email/kênh liên hệ cho yêu cầu quyền riêng tư và khiếu nại; thời hạn phản hồi cam kết | `[CẦN PO/LEGAL]` |
| 3 | Luật áp dụng, cơ quan giải quyết tranh chấp, cơ chế khiếu nại | `[CẦN LEGAL]` |
| 4 | Căn cứ pháp lý cho từng mục đích xử lý (hợp đồng / đồng ý / lợi ích hợp pháp) — xác nhận chung | `[CẦN LEGAL]` |
| 5 | Nơi đặt server/DB, region object storage, provider mail production, xác nhận TLS/HTTPS tại edge | `[CẦN PO]` |
| 6 | Thời gian giữ log máy chủ web và chính sách **backup/DB snapshot** | `[CẦN PO]` |
| 7 | Chính sách truy cập cơ sở dữ liệu và nhật ký truy cập nội bộ | `[CẦN PO]` |
| 8 | Kênh và quy trình xử lý báo cáo vi phạm bản quyền (chỉ áp cho Điều khoản) | `[CẦN PO/LEGAL]` |
| 9 | Quy trình thông báo, thời hạn khiếu nại và hoàn trả khi chấm dứt quyền dùng (chỉ áp cho Điều khoản) | `[CẦN PO/LEGAL]` |
| 10 | Xác nhận Q181 (attribution CC-CEDICT), Q188 (ô tick đồng ý), Q191 (tuổi tối thiểu 16) | `[CẦN PO/LEGAL]` |

Ghi chú: Q195–Q202 đã chốt các mục tương ứng (kênh thực hiện quyền, điều kiện publish ghi công
CC-CEDICT, bảng phiên bản văn bản pháp lý + consent hash/kênh ở M1.7b2, gian lận thi, dưới 16
tuổi, căn cứ cho chỉ số tổng hợp, không purge dữ liệu học, phạm vi "Dịch vụ" là website). Q184
(provider TTS) vẫn mở — cập nhật inventory khi chọn provider.

## 10. Liên kết

- Điều khoản sử dụng bản nháp: `docs/legal/terms-v1.0.md`
- Chính sách bảo mật bản nháp: `docs/legal/privacy-v1.0.md`
- Quyết định nền: ADR-001 (retention/xoá tài khoản), ADR-003 (phiên/BFF), ADR-008 §10
  (analytics), `docs/PLAN.md` mục quyết định 02/11/2026 (Q180–Q193).

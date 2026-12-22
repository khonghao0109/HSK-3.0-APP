# Vận hành chat AI (M7.4)

Dành cho người vận hành backend và `rag-api`. Thiết kế và lý do nằm ở
[chat-spec](../ai/chat-spec.md) và [ADR-010](../adr/ADR-010-AI-CHAT-GEMINI.md); file này chỉ ghi
việc phải làm, theo thứ tự.

Các lệnh dưới đây đã chạy thật ngày 09/12/2026 trên database disposable với provider giả, trừ những
chỗ ghi **chưa chạy**. Trong các lệnh:

- `$API` là địa chỉ backend kèm `/api/v1`; `$RAG` là địa chỉ nội bộ của `rag-api`.
- `$ADMIN_TOKEN` là access token của một tài khoản admin (đăng nhập qua `POST $API/auth/login`).
  Không dán token, key hay mật khẩu vào file, log hay ticket.

## 1. Biến cấu hình

Chỉ có tên; ý nghĩa và giá trị mặc định ở ADR-010 mục 7. Giá trị đặt trong môi trường của tiến trình,
không ghi vào repo.

| Tiến trình | Bắt buộc | Tuỳ chọn |
| --- | --- | --- |
| backend | `AI_CHAT_ENABLED`, `AI_RAG_URL`, `AI_RAG_SHARED_SECRET`, `AI_PROJECT_DAILY_CAP`, `AI_PROJECT_PER_MINUTE_CAP` | `AI_DAILY_TURNS` |
| `rag-api` | `AI_RAG_SHARED_SECRET`, `AI_PROVIDER`, `AI_EMBEDDING_DIMENSIONS`, `AI_DATABASE_URL`; với `AI_PROVIDER=gemini` thêm `GEMINI_API_KEY`, `AI_CHAT_MODEL`, `AI_EMBEDDING_MODEL` | `AI_RAG_PORT`, `AI_RAG_HOST`, `AI_RETRIEVAL_MIN_SCORE`, `AI_CHAT_THINKING_LEVEL`, `AI_VIDEO_MODEL`, `AI_VIDEO_RESOLUTION` (phụ đề nháp, ADR-010 mục 8), `GEMINI_API_KEY_FALLBACK`, `AI_FALLBACK_MODEL` (dự phòng, mục 16), `AI_FAKE_SCRIPT_FILE` (chỉ với provider giả) |

- `AI_RAG_SHARED_SECRET` phải **giống nhau** ở hai tiến trình và dài ít nhất 32 ký tự.
- Thiếu `AI_RAG_URL` hoặc `AI_RAG_SHARED_SECRET` thì backend vẫn khởi động; mọi lượt chat nhận
  `503 AI_PROVIDER_BUSY` và log có `code=rag_not_configured` (**chưa chạy**; theo code).
- Mặc định của `rag-api`: `AI_RAG_PORT` 3300, `AI_RAG_HOST` 127.0.0.1, `AI_RETRIEVAL_MIN_SCORE` 0,5.
  `AI_EMBEDDING_DIMENSIONS` phải là 768; `AI_FAKE_SCRIPT_FILE` phải là đường dẫn tuyệt đối.
- Thiếu `AI_PROJECT_DAILY_CAP` hoặc `AI_PROJECT_PER_MINUTE_CAP` thì chat từ chối mọi lượt, không
  có nghĩa là "không giới hạn". Đặt trần ngày không cao hơn số nhỏ hơn trong hai hạn mức ngày của
  model chat và model embedding (chat-spec mục 4).
- `rag-api` kiểm cấu hình lúc khởi động và không chạy nếu thiếu hay sai; thông báo lỗi chỉ nêu tên
  biến.
- `AI_PROVIDER=fake` chỉ được nhận khi `NODE_ENV` là `test` hoặc `development`.
- `AI_CHAT_THINKING_LEVEL`: không đặt thì adapter không gửi mức suy luận (mặc định của model là
  `minimal`). Token suy luận tính vào `max_output_tokens`; đặt mức cao thì câu trả lời có thể cụt
  hoặc rỗng (trạng thái `incomplete`) mà vẫn tính tiền. Giữ trống: mức `low` đã đo ngày 17/12/2026
  (M7.4c6, 72 câu) và không tốt hơn rõ rệt
  (chat-spec:739-742,763-768; `ai/services/rag-api/src/config/env.ts:106-111`).
- `rag-api` không lưu chat: database của nó chỉ có bảng `rag_document` (nội dung đã xuất bản).
  Log của backend và `rag-api` chỉ có số đếm, độ dài, mã; không có nội dung chat
  (`ai/services/rag-api/migrations/0001_rag_document.sql:5`; `chat.controller.ts:158-160`;
  chat-spec:496-497,583). Dữ liệu chat của người học chỉ nằm ở database lõi.

## 2. Thứ tự khởi động

1. **Database.** Database lõi của backend (đã migrate theo quy trình sẵn có của backend) và một
   PostgreSQL có pgvector riêng cho `rag-api`.
2. **Migrate `rag-api`** (chỉ cần `AI_DATABASE_URL`):

   ```bash
   cd ai/services/rag-api && npm run build && node dist/scripts/migrate.js
   ```

   Xong khi in `Applied: 0001_rag_document.sql, 0002_rag_document_chunks.sql` (lần đầu) hoặc
   `No migration to apply.` (lần sau; **chưa chạy**, theo code).
3. **`rag-api`:** `node dist/src/main.js`. Sẵn sàng khi:

   ```bash
   curl $RAG/health          # {"status":"ok"}
   ```

4. **Backend:** `cd backend && npm run build && node dist/src/main.js`. Sẵn sàng khi
   `curl -o /dev/null -w '%{http_code}' $API/levels` trả `200`.

5. **Worker của backend:** `cd backend && npm run start:worker`. Job dọn sổ hạn mức (mục 12) chỉ
   chạy khi worker chạy.

`/health` của `rag-api` chỉ cho biết tiến trình còn sống, không kiểm database hay provider. Kiểm cả
đường đi bằng một lượt chat của tài khoản đã được cấp quyền (mục 5).

## 3. Xuất nội dung và ingest lần đầu

Kho tìm kiếm của AI chỉ chứa nội dung đã xuất bản, do backend xuất ra file rồi `rag-api` nạp vào.

```bash
# backend/, trỏ vào database lõi
npm run content:export:ai -- --out <thư mục ngoài repo>/export.jsonl
# ai/services/rag-api/
node dist/scripts/ingest.js --file <thư mục ngoài repo>/export.jsonl
```

- Lệnh xuất in số dòng theo loại, ví dụ
  `levels=HSK1,HSK2,HSK3 textbookCourses=excluded rows={"word":498,"grammar":38,"lesson":25,"topic":134}`.
- Lệnh ingest in `inserted=695 updated=0 unchanged=0 deleted=0 embedded=695 remaining=0`.
- `remaining` khác 0 nghĩa là provider dừng giữa chừng: mã thoát `75` là hạn mức (theo phút hoặc
  theo ngày), `76` là lỗi khác; cả hai đều chạy lại đúng lệnh đó sau, dòng đã nạp không bị embed lại
  (**chưa chạy**; theo code).
- Mặc định 60 lần embed mỗi phút (695 dòng mất khoảng 12 phút). Lượt diễn tập chạy với provider giả
  kèm `--embeds-per-minute 6000`; lệnh không kèm cờ **chưa chạy**. Với provider thật đặt cờ này theo
  hạn mức RPM của model embedding (**chưa chạy, cần key**).
- Kiểm: `select count(*), count(distinct source_key) from rag_document;` trên database của
  `rag-api`.
- **Không thêm `--include-textbook-courses`.** Q395 cho phép nạp khoá giáo trình cho nội bộ và demo,
  nhưng Q403 (quyết định sau) giữ chat-spec §3.1: chưa nạp bài giáo trình. Q403 thắng. Xem lại ở
  M7.4c6, sau khi chạy với Gemini thật (`backend/scripts/content/export-ai-content.ts:17-19,29`;
  `learner-ui-decisions.md:262,270`). Dòng in phải có `textbookCourses=excluded`.

## 4. Nạp lại sau mỗi lần gỡ xuất bản hoặc xoá nội dung (Q405)

**Chưa có xoá tự động.** Khi một từ, bài, topic hay điểm ngữ pháp bị gỡ xuất bản hoặc xoá:

- nguồn trích của nó biến mất khỏi câu trả lời ngay (backend lọc lại lúc đọc);
- nhưng đoạn nội dung **vẫn nằm trong kho của `rag-api`**, vẫn có thể được gửi cho provider và được
  AI dùng trong câu trả lời, cho tới khi nạp lại.

Vì vậy sau mỗi đợt gỡ xuất bản hoặc xoá, chạy lại đúng hai lệnh ở mục 3. Lượt nạp lại chỉ embed dòng
đổi và xoá nguồn không còn trong file, ví dụ sau khi gỡ một từ:
`inserted=0 updated=1 unchanged=693 deleted=1 embedded=1 remaining=0`.

**`--confirm-shrink`.** Lệnh ingest từ chối file có ít hơn một nửa số nguồn đang lưu, để một file
xuất hỏng không xoá sạch kho:

```text
The export has fewer than half of the 694 stored sources; pass --confirm-shrink to accept
```

(mã thoát `1`, kho giữ nguyên). Chỉ thêm `--confirm-shrink` khi **biết chắc** vừa gỡ một lượng lớn
nội dung và đã xem số dòng lệnh xuất in ra:

```bash
node dist/scripts/ingest.js --file <thư mục ngoài repo>/export.jsonl --confirm-shrink
```

Nếu không chắc, kiểm lại database lõi và chạy lại lệnh xuất trước.

## 5. Cấp và thu hồi quyền dùng chat (Q393)

Chat chỉ dành cho tài khoản thử nội bộ và tài khoản demo hội đồng, **của người lớn, không chứa dữ
liệu thật**. Admin phải tự xác nhận điều đó ở từng lần cấp; không có cấp hàng loạt.

Màn quản trị: `/admin/users`, nút "Quyền AI" ở dòng của người dùng (xem, cấp, thu hồi). Các lệnh
`curl` dưới đây là cách dự phòng.

```bash
# xem
curl -H "authorization: Bearer $ADMIN_TOKEN" $API/admin/users/<id>/ai-access
# cấp: kind là internal_test hoặc committee_demo
curl -X PUT -H "authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' \
  --data '{"granted":true,"kind":"internal_test","confirmAdultTestAccount":true}' \
  $API/admin/users/<id>/ai-access
# thu hồi
curl -X PUT -H "authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' \
  --data '{"granted":false}' $API/admin/users/<id>/ai-access
```

- Thiếu `confirmAdultTestAccount: true` thì trả `400 REQUEST_VALIDATION_FAILED`.
- Sau khi cấp, `GET $API/ai/status` của người đó trả `available: true` kèm số lượt còn lại.
- Sau khi thu hồi: `GET /ai/status` trả `{"available":false,"hasHistory":true}`, gửi chat nhận
  `404 AI_CHAT_NOT_AVAILABLE`; người đó vẫn xem được lịch sử của mình (đã chạy) và xoá được (**chưa
  chạy ở pha này**; có test e2e).
- Mỗi lần cấp, thu hồi ghi `AuditLog` (`ai.access_granted`, `ai.access_revoked`).

## 6. Kill switch

Tắt chat cho mọi người mà không cần khởi động lại. Màn quản trị: `/admin/ai` (xem trạng thái,
tắt kèm lý do, bật lại). Màn quản trị bắt buộc nhập lý do mới tắt được; gọi thẳng route như lệnh `curl`
dưới đây thì không bắt buộc. Các lệnh `curl` dưới đây là cách dự phòng:

```bash
curl -X PUT -H "authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' \
  --data '{"enabled":false,"reason":"<lý do ngắn>"}' $API/admin/ai/runtime
# bật lại
curl -X PUT -H "authorization: Bearer $ADMIN_TOKEN" -H 'content-type: application/json' \
  --data '{"enabled":true}' $API/admin/ai/runtime
```

Xem trạng thái hiện tại (mẫu dưới đây là phần `data` của câu trả lời), không ghi `AuditLog`:

```bash
curl -H "authorization: Bearer $ADMIN_TOKEN" $API/admin/ai/runtime
# chưa từng bật tắt (chưa có dòng AiRuntimeState):
# {"enabled":true,"reason":null,"blockedUntil":null,"updatedAt":null}
# sau khi tắt:
# {"enabled":false,"reason":"<lý do ngắn>","blockedUntil":null,"updatedAt":"<giờ UTC, ISO 8601>"}
```

`blockedUntil` khác `null` là mốc tạm nghỉ vì hết hạn mức provider (mục 7).

Khi tắt, người học thấy đúng như chưa từng có chat: `GET /ai/status` trả `{"available":false}` (thêm
`hasHistory: true` nếu còn lịch sử) nên app ẩn mọi lối vào; lượt gửi đang dở nhận
`503 AI_DISABLED`. Xem lịch sử vẫn chạy (đã chạy), xoá cũng vậy (**chưa chạy ở pha này**). Mỗi lần đổi ghi `AuditLog` (`ai.runtime_disabled`,
`ai.runtime_enabled`).

Công tắc thứ hai là `AI_CHAT_ENABLED` của backend, đổi cần khởi động lại backend: tắt thì
`POST /ai/chat`, phản hồi và `PUT /ai/settings` trả `404`; `GET /ai/status` trả `{"available":false}`;
xem và xoá lịch sử vẫn mở (**chưa chạy ở pha này**; có test e2e).

## 7. Hết hạn mức

**Hết hạn mức ngày của provider.**

- Người học nhận `503 AI_PROVIDER_BUSY` kèm `retryAt`; lượt không bị trừ. `GET /ai/status` có thêm
  `pausedUntil`.
- Log backend: `AI turn <turnId> outcome=refunded code=quota_exhausted attempts=1 ms=…`. Log
  `rag-api` cùng `turnId`: `Chat turn turnId=<id> … outcome=quota_exhausted attempts=1`.
- Database lõi: `select enabled, "blockedUntil" from "AiRuntimeState";` cho mốc tạm nghỉ (nửa đêm
  giờ Pacific kế tiếp).
- **Tự hết** khi qua mốc đó; không cần làm gì (**chưa chờ tới mốc thật**: lượt diễn tập xoá mốc
  bằng SQL trong database disposable). Trong lúc chờ, mọi lượt đều nhận cùng câu trả lời
  trên và không gọi provider.
- Bật lại chat bằng kill switch (`enabled: true`) **không** xoá mốc tạm nghỉ, và chưa có route nào
  xoá nó (mục 10).

**Chạm trần project** (`AI_PROJECT_DAILY_CAP`, `AI_PROJECT_PER_MINUTE_CAP`).

- Người học cũng nhận `503 AI_PROVIDER_BUSY` kèm `retryAt`, lượt không bị trừ; nhưng
  `GET /ai/status` **không** có `pausedUntil`.
- Log backend, mỗi lượt bị từ chối một dòng mức `warn` (chỉ có mã, không có `turnId` vì lượt chưa
  được giữ chỗ, không có nội dung tin nhắn): `AI turn refused code=project_cap window=day` (trần
  ngày) hoặc `window=minute` (trần phút). Thiếu biến trần (mục 1) cũng ghi dòng này
  (**chưa chạy** trong lượt diễn tập; có test e2e). Nếu cả hai trần cùng chạm (hoặc cùng thiếu)
  thì dòng log ghi `window=minute`; kiểm bộ đếm ngày bằng câu SQL bên dưới.
- Xem bộ đếm: `select key, points, "expireAt" from "RateLimitCounter" where key like 'ai:project:%';`
  (`ai:project:day:<ngày theo giờ Pacific>`, `ai:project:minute:<số>`).
- Lượt diễn tập chỉ chạm trần ngày; trần phút **chưa chạy**.
- Tự hết khi sang ngày (giờ Pacific) hoặc phút mới. Muốn nâng trần thì đổi biến và khởi động lại backend.

**Người học hết lượt của mình** (`429 AI_DAILY_QUOTA_EXCEEDED`, `429 AI_RATE_LIMITED`) là hành vi
bình thường, không phải sự cố.

## 8. Đổi key khi lộ

**Chưa chạy, cần key.** Thứ tự:

1. Tắt chat bằng kill switch (mục 6, `enabled: false`) để không lượt nào dùng key cũ nữa.
2. Thu hồi key cũ và tạo key mới ở Google AI Studio (việc của PO).
3. Đặt `GEMINI_API_KEY` mới trong môi trường của `rag-api` và **khởi động lại `rag-api`**. Backend
   không giữ key nên không cần khởi động lại.
4. Kiểm `curl $RAG/health`, bật lại chat (mục 6, `enabled: true`), gửi một lượt chat thử.

Key sai hoặc bị thu hồi làm provider trả lỗi cấu hình: backend **tự tắt chat** (đặt `enabled: false`), người học
nhận `503 AI_DISABLED`, log có `AI chat switched off: provider misconfigured (turn …)`. Sửa key xong
phải tự bật lại (mục 6).

Lộ `AI_RAG_SHARED_SECRET` thì đổi ở **cả hai** tiến trình và khởi động lại cả hai (**chưa chạy**).
Lệch secret làm mọi lượt nhận `503 AI_PROVIDER_BUSY`, log backend có `code=rag_secret_refused`.

## 9. Xem phản hồi của người học

Màn quản trị: `/admin/ai-feedback` (lọc theo loại, tải thêm từng trang). Lệnh `curl` dưới đây là
cách dự phòng:

```bash
curl -H "authorization: Bearer $ADMIN_TOKEN" "$API/admin/ai/feedback?rating=report&limit=20"
```

- `rating` là `helpful`, `unclear` hoặc `report`; bỏ đi thì lấy mọi loại. Trang kế: thêm
  `cursor=<nextCursor>` (**chưa chạy**: lượt diễn tập chỉ có một trang).
- Mỗi dòng có `rating`, `reason`, `note`, câu hỏi và câu trả lời tại lúc phản hồi; không có email
  hay id người học (`backend/src/modules/ai/ai-admin.service.ts:200-221`, Q392).
- **Không chép nội dung phản hồi** (`note`, câu hỏi, câu trả lời) vào ticket, chat hay tài liệu. Ticket
  chỉ ghi id phản hồi, loại và việc cần làm.
- Đọc các dòng `report` trước mỗi buổi demo và sau mỗi đợt thử nội bộ (đề xuất vận hành, chưa PO duyệt). Chưa có hạn xử lý chốt.
- Thấy dữ liệu cá nhân thật trong `note` hay câu hỏi: không có route xoá phản hồi. Phản hồi chỉ mất khi
  người học xoá hội thoại hoặc xoá tài khoản (cascade, `backend/prisma/schema.prisma:2425`). Xử lý như
  sự cố ở mục 13.

## 10. Chưa có

- **Xoá tự động khỏi kho AI khi gỡ xuất bản** (Q405): phải nạp lại bằng tay (mục 4); làm trước khi
  có người dùng thật.
- **Chưa lần nào chạy với Gemini thật.** Mọi lệnh ở đây chạy với provider giả; phần cần key ghi
  "chưa chạy". Cập nhật file này ngay sau M7.4c6 Pha 2 (`docs/PLAN.md:410`).
- **Điều kiện trước khi có người dùng thật** (chặn, không phải việc vận hành): chọn tuổi tối thiểu 18
  kèm gói trả phí, hoặc đổi provider (Q393); đọc lại chính sách sử dụng của Google hiệu lực
  05/01/2027 trước bảo vệ; quyết định lại phạm vi ingest khoá giáo trình (Q395, Q403)
  (`learner-ui-decisions.md:260,262,270`; chat-spec:671-673; ADR-010:25-27,172).
- **Đếm token trước khi gửi:** chưa có code; cách dùng `countTokens` ghi ở chat-spec mục 12.
- **Xoá mốc tạm nghỉ sớm:** không có route; chỉ còn cách sửa `AiRuntimeState.blockedUntil` trực tiếp
  trong database, nên tránh.
- **Ingest theo lịch hoặc gắn vào job xuất bản:** chưa có.

## 11. Yêu cầu dữ liệu của người học

- **Xuất dữ liệu:** file xuất có mục `aiChat` (quyền, hội thoại, tin nhắn, phản hồi)
  (`backend/src/modules/user/jobs/data-export.job.ts:1026,1052`).
- **Xoá tài khoản:** dữ liệu AI bị xoá cứng trong cùng transaction ẩn danh: `AiConversation` (kèm tin
  nhắn, phản hồi), `AiTurn`, `AiUsageDay`, `AiChatAccess`
  (`anonymize-account.job.ts:198`; `backend/src/modules/ai/ai-chat-data.ts:81-97`).
- **Người học tự xoá lịch sử:** ở Hồ sơ hoặc từng hội thoại. Chạy được cả khi cờ, quyền hay kill
  switch tắt. `DELETE` chạy được khi chưa đồng ý điều khoản; `GET` lịch sử thì trả
  `403 CONSENT_REQUIRED` (`backend/src/modules/ai/ai.controller.ts:78-91`; chat-spec:48-53).
- **Admin không có route xoá lịch sử AI** của một người. Route admin chỉ có `ai-access`, `runtime`,
  `feedback` (`ai-admin.controller.ts:44-83`). Người học xin xoá thì hướng dẫn họ tự xoá ở Hồ sơ.
- Không có nơi nào khác cần xoá: `rag-api` không lưu chat (mục 1). Bản đã gửi tới Google không xoá
  được từ Hán Lộ (mục 13).

## 12. Job dọn sổ hạn mức

- Job `ai.purge-quota-ledger`, cron `47 3 * * *` (03:47 mỗi ngày), chỉ chạy khi worker chạy (mục 2)
  (`backend/src/modules/ai/jobs/purge-ai-quota-ledger.job.ts:37-41`; `backend/src/worker.module.ts:40`).
- Việc làm: chốt các lượt còn `reserved` quá hạn, rồi xoá `AiTurn` và `AiUsageDay` cũ hơn 30 ngày
  (`purge-ai-quota-ledger.job.ts:64,73,83`). Không xoá hội thoại hay tin nhắn.
- Kiểm đã chạy: log worker có dòng
  `Purged <n> AI turns and <m> AI usage days older than 30 days.` (`:89`). **Chưa chạy** trong lượt
  diễn tập.

## 13. Sự cố dữ liệu cá nhân gửi tới Google

Người học gõ dữ liệu cá nhân thật vào chat thì **không thu hồi được** khỏi Google: Google giữ 55 ngày
để giám sát lạm dụng; với free tier, Google được dùng để cải thiện sản phẩm và người duyệt đọc được
(ADR-010:21-24; chat-spec:591; Q393). Các bước (**chưa chạy**; đề xuất vận hành, chưa PO duyệt):

1. Tắt chat bằng kill switch (mục 6).
2. Thu hồi quyền của tài khoản đó (mục 5).
3. Xoá hội thoại: người học tự xoá, hoặc, chỉ với tài khoản thử nội bộ do mình quản lý, đăng nhập để xoá (admin không có route,
   mục 11).
4. Ghi sự cố: thời điểm, id tài khoản, id hội thoại, loại dữ liệu. **Không chép nội dung chat** vào
   ticket hay báo cáo.
5. Báo PO.

## 14. Trước khi bật cho demo hội đồng

1. Chạy bộ đánh giá (chat-spec §9, `ai/services/rag-api/eval/`): đạt các ngưỡng đề xuất ở chat-spec §9
   (6 nhóm, chat-spec:599-611). **Chưa chạy với Gemini thật.**
2. Đọc RPD của model chat và model embedding trong AI Studio; đặt `AI_PROJECT_DAILY_CAP` theo mục 1.
   RPD dưới 250 thì chạy bộ đánh giá vào ngày khác ngày demo (chat-spec:658-659).
3. Ingest theo mục 3, không kèm `--include-textbook-courses`.
4. Nếu demo qua proxy hay Cloudflare Tunnel: gửi một lượt chat và nhìn chữ hiện dần. BFF web trả
   `text/event-stream` với `no-store, no-transform` và `x-accel-buffering: no`
   (`frontend/src/features/learner-ai/ai-route-handler.ts:60-64`; `backend/src/modules/ai/ai-chat.sink.ts:43-54`). Nếu
   chữ hiện một lần thì đường truyền đang gom buffer. Hành vi của tunnel **chưa kiểm**.
5. Cấp quyền cho tài khoản demo (mục 5), kill switch bật (mục 6), worker chạy (mục 2).

## 15. Gemini soạn nghĩa tiếng Việt còn thiếu (M1.2c, Q567)

Lệnh của backend chọn từ có cấp HSK, `published`, chưa xoá, có nghĩa tiếng Anh và chưa có nghĩa tiếng
Việt nào (cấp thấp trước, rồi id), gửi từng nhóm 50 từ qua `rag-api` tới Gemini và ghi **một file lô**
theo định dạng M1.2a. Lệnh **không ghi DB**; chỉ lô đã duyệt mới hiện cho người học. Gửi gì ra ngoài:
ADR-010 mục 9.

Cần: `rag-api` chạy với `AI_PROVIDER=gemini` và key (mục 1–2); trong môi trường chạy lệnh có
`DATABASE_URL` của database lõi, `AI_RAG_URL`, `AI_RAG_SHARED_SECRET` (như backend). Chạy trong thư mục
`backend/` của máy dev, hoặc trong container image backend stage `tools` (có `ts-node`, `scripts/`;
`docker build --target tools backend/`, gắn một thư mục ngoài repo vào `/state` để nhận file). **Chưa
chạy với Gemini thật.**

```bash
# 1. Xem trước, không gọi mạng, không ghi file (mặc định 200 từ, tối đa 500)
npm run content:draft:meanings -- --dry-run --limit 200
# 2. Soạn lô: --out là đường dẫn tuyệt đối ngoài repo, không ghi đè file có sẵn; --seq là số lô trong ngày
npm run content:draft:meanings -- --out /state/gemini-vi-20261222-01.json --limit 200 --seq 1
# 3. Duyệt: sửa file, rồi in lỗi và contentSha256
npm run content:draft:meanings -- --check /state/gemini-vi-20261222-01.json
#    điền review: status "approved", reviewer, reviewedAt (YYYY-MM-DD), contentSha256 (dòng trên), chạy lại --check
# 4. Nạp (thử trước bằng --dry-run)
npm run content:import:meanings -- --file /state/gemini-vi-20261222-01.json --dry-run
npm run content:import:meanings -- --file /state/gemini-vi-20261222-01.json
# 5. Gỡ cả lô khi cần
npm run content:import:meanings -- --rollback GEMINI_VI_DRAFT_20261222_01 [--dry-run]
```

- Lệnh in mỗi lượt `request i/n words= kept= dropped= attempts= inputTokens= outputTokens=` và dòng
  `total …` cuối. `dropped` gồm dòng Gemini trả sai (thiếu từ, thừa từ, chữ Hán không khớp) và dòng sai
  luật nghĩa của lô (viết hoa đầu, dấu chấm cuối, từ loại ngoài danh sách, lượng từ thiếu "(lượng từ)").
- Mã thoát: `0` xong; `1` sai tham số hoặc `--check` có lỗi; `75` dừng giữa chừng (hạn mức, provider
  lỗi). Khi `75`, file giữ các nhóm đã xong (nhóm đầu đã lỗi thì không có file); duyệt và nạp phần
  đó, lượt sau tự bỏ các từ đã có nghĩa.
- Hạn mức theo phút: `rag-api` tự chờ tối đa 30 giây và thử lại một lần; còn bị chặn thì lệnh chờ
  `retryAfterMs` (mặc định 60 giây, tối đa 120 giây), gửi lại nhóm đó một lần rồi mới dừng.
- **Nạp hoặc bỏ lô trước khi soạn lô sau:** lệnh chỉ bỏ qua từ đã có nghĩa Việt trong DB, nên hai lô
  soạn liên tiếp mà chưa nạp sẽ trùng từ. Lệnh nạp từ chối cả lô Gemini nếu một từ đã có nghĩa Việt của
  nguồn khác (báo tên từ); xoá mục đó, `--check` lại hash rồi duyệt lại. Từ người duyệt xoá khỏi lô sẽ được
  chọn lại ở lượt sau.
- File lô gắn với từ theo (`hanzi`, `pinyinTone`), nên nạp được vào database khác có cùng từ điển.
- Lô Gemini không có câu ví dụ; màn admin `/admin/meanings` không nhận lô này (chỉ lô HSK1), dùng lệnh.
- Ước tính (chưa đo): khoảng 2.500 token vào và 2.000–3.000 token ra mỗi nhóm 50 từ, tức khoảng 10.000
  vào và 8.000–12.000 ra cho 200 từ, 4 request. Đo thật lần đầu thì ghi lại số in ở dòng `total`.

## 16. Key và model dự phòng (Q571)

Hành vi: ADR-010 mục 10. Tóm tắt: 429 (hạn mức phút hoặc ngày) thì thử lần lượt key dự phòng, cùng
model; 503 hay quá tải thì thử lại một lần bằng model dự phòng, cùng key; key chính sai thì **không**
chuyển key. Không đặt hai biến thì hành vi như trước.

**Trước khi thêm key (PO đọc):**

- Hạn mức tính **theo project**, không theo key (<https://aistudio.google.com/docs/rate-limits>). Key
  tạo thêm trong cùng project không có thêm hạn mức; key dự phòng chỉ có ích khi thuộc project khác.
- Key dự phòng nên là key của **cùng chủ tài khoản**. Tạo nhiều project hay nhiều tài khoản chỉ để vượt
  hạn mức miễn phí có thể trái điều khoản của Google. PO tự chịu trách nhiệm chọn key; TL và dev không
  đọc, không giữ key.
- Model dự phòng cũng dùng cho phụ đề nháp, nên phải nhận được link YouTube; chọn model còn free tier.

**Bật trên demo** (PO tự làm; không dán key vào chat, issue hay log):

1. Mở file biến demo (ví dụ `~/hanlo-secrets/demo.vars`, quyền 600) bằng trình soạn thảo và điền hai
   dòng (mẫu ở `ops/deploy/demo-vars.template`). Một dòng cho mọi key dự phòng, cách nhau bằng dấu phẩy,
   không khoảng trắng, không ngoặc kép; key 2 được thử trước key 3:

   ```text
   GEMINI_API_KEY_FALLBACK=<key2>,<key3>
   AI_FALLBACK_MODEL=<model dự phòng, ví dụ gemini-3.5-flash>
   ```

   Tối đa 3 key; không trùng nhau và không trùng `GEMINI_API_KEY`.
2. Tạo lại riêng container `rag-api` để nó đọc biến mới (backend không giữ key, không cần khởi động lại):

   ```bash
   DEMO_VARS=~/hanlo-secrets/demo.vars bash ops/deploy/compose.sh up -d --wait --no-deps --force-recreate rag-api
   ```

3. Kiểm: lệnh trên thoát 0 (healthcheck qua). Biến sai thì `rag-api` không lên; xem tên biến sai, không
   có giá trị, bằng `DEMO_VARS=… bash ops/deploy/compose.sh logs --tail 20 rag-api`.
4. Không dùng `compose.sh config` hay `docker inspect` phần `Env` để kiểm: cả hai in key.

**Đọc log:** dòng `Chat turn …`, `Subtitle draft …`, `Meaning draft …` của `rag-api` có `fallback=none`
(key và model chính), `key2`, `key3`, `key4` (vị trí key trong danh sách, tính key chính là 1), `model`,
hoặc ghép như `key2+model`. Nhiều dòng `fallback=key2` liền nhau nghĩa là key chính đang hết hạn mức.

**Gỡ:** xoá giá trị hai dòng (để `=` trống) rồi chạy lại bước 2.

**Chưa xác minh với Gemini thật** (không test nào gọi Google): key project khác có thật tách hạn mức,
và model dự phòng có đỡ được lúc model chính quá tải.

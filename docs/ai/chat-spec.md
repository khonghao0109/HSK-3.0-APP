# Đặc tả chat AI (M7.4)

Trạng thái: 🟡 chờ review (M7.4a, 04/12/2026). Chưa có code runtime.
Quyết định nền: Q388–Q393 trong [learner-ui-decisions](../product/learner-ui-decisions.md) và
[ADR-010](../adr/ADR-010-AI-CHAT-GEMINI.md). File này không lặp lại lý do chọn provider.

## 1. Ai dùng được (Q393)

Chat chỉ chạy khi **cả hai** đúng: `AI_CHAT_ENABLED=true` và tài khoản có quyền đang hiệu lực. Tài
khoản được cấp là tài khoản thử nội bộ và tài khoản demo hội đồng, đều của người lớn, chỉ chứa dữ
liệu thử.

### 1.1 Cấp quyền

- **Ai cấp:** admin, trong màn người dùng (`/admin/users`). Người dùng không tự đăng ký quyền.
- **Lưu ở đâu:** bảng mới ở backend lõi `AiChatAccess(userId unique, kind: internal_test |
  committee_demo, grantedById, grantedAt, revokedAt?, tutorEnabled default true)`. Cấp và thu hồi
  ghi `AuditLog` (`ai.access_granted`, `ai.access_revoked`). Admin phải tick xác nhận "tài khoản thử
  của người lớn, không chứa dữ liệu thật"; không có cấp hàng loạt.
- Tài khoản bị khoá, đang chờ xoá hoặc đã ẩn danh coi như không có quyền.

### 1.2 Thứ tự kiểm ở gateway

| # | Kiểm | Không đạt |
| --- | --- | --- |
| 1 | `AI_CHAT_ENABLED` (chạy trước JWT, như `PlacementFeatureGuard`) | `404` mọi route AI học viên, trừ `GET /ai/status` và các route xem, xoá lịch sử |
| 2 | JWT | `401` |
| 3 | Quyền trong `AiChatAccess` | `404 AI_CHAT_NOT_AVAILABLE` |
| 4 | Phát lại theo `clientEventId` (mục 4): lượt đã trả lời thì trả bản lưu, dừng ở đây | — |
| 5 | Kill switch trong database, `blockedUntil` | `503 AI_DISABLED` hoặc `503 AI_PROVIDER_BUSY` |
| 6 | Body, độ dài, ngữ cảnh đính kèm thuộc chính người gọi; không có bài thi đang làm | `400`, `409`, `422` |
| 7 | Tần suất người dùng, trần project, rồi **trừ hạn mức** (mục 4) | `429 AI_RATE_LIMITED`; `503 AI_PROVIDER_BUSY` kèm `retryAt` (trần project); `429 AI_DAILY_QUOTA_EXCEEDED` |
| 8 | Gọi `rag-api` | lỗi vận hành trước token đầu thì hoàn lượt (mục 4) |

Quyền được kiểm **trước** khi đụng hạn mức: người không được phép không bao giờ tạo dòng hạn mức,
hội thoại hay log nội dung.

Thứ tự trong dòng 6, sau khi body hợp lệ (TL chốt, M7.4c3): hội thoại thuộc người gọi (`404`) → không
có bài thi đang làm (`409`) → `context` hợp loại hội thoại (`422 AI_CONTEXT_NOT_ALLOWED`) → công tắc
giảng viên (`422 AI_TUTOR_DISABLED`) → bài làm mà `exam_question`, `exercise_attempt` trỏ tới: của
chính người gọi (`404 AI_CONTEXT_NOT_FOUND`) và đã kết thúc (`422 AI_CONTEXT_NOT_ALLOWED`) (M7.4c4).
Tất cả xảy ra trước khi giữ chỗ nên không trừ lượt.

**Ngoại lệ để người học luôn xoá được dữ liệu của mình:** `GET` và `DELETE` hội thoại, tin nhắn chỉ
đòi JWT và đúng chủ sở hữu; không phụ thuộc cờ, quyền hay kill switch. Hai route `DELETE` còn chạy
được khi người học chưa đồng ý phiên bản điều khoản hiện hành (`@AllowWithoutConsent`); `GET` lịch sử
và mọi route AI khác thì trả `403 CONSENT_REQUIRED` như các route JWT khác. Khi `available = false`
vì bất kỳ lý do nào (cờ tắt, thu hồi quyền, kill switch trong database tắt) mà vẫn còn lịch sử, `GET /ai/status` trả thêm
`hasHistory: true` và Hồ sơ hiện mục "Xoá lịch sử chat AI". Người chưa từng được cấp không bao giờ có lịch sử nên không thấy gì.

### 1.3 Giao diện ẩn hẳn

Web và mobile gọi `GET /api/v1/ai/status`; khi `available = false` hoặc gọi lỗi thì **không render**:
mục chat trong điều hướng, route chat (vào thẳng URL ra trang không tìm thấy), nút **"Hỏi AI"** ở
xem lại bài tập, đề thi, sổ lỗi, công tắc **giảng viên AI** ở Hồ sơ, và mọi câu chữ quảng bá AI (trừ mục xoá lịch sử nói trên).
Không hiện nút mờ, không hiện thông báo "bạn chưa được cấp quyền".

## 2. Chức năng

Một ô chat (Q388). Chỉ văn bản; trả lời theo ngôn ngữ người hỏi (Việt hoặc Trung) (Q389).

| Chức năng | Vào từ đâu | Đầu vào gửi đi | Đầu ra |
| --- | --- | --- | --- |
| Trợ lý hỏi đáp (use case đầu tiên) | gõ trong ô chat | câu hỏi + đoạn nội dung đã xuất bản tìm được | trả lời + nguồn |
| Nhập vai | yêu cầu trong ô chat ("tập gọi món") | yêu cầu, cấp HSK hiện tại, lịch sử hội thoại | lượt thoại giữ đúng cấp; người học gõ chữ |
| Giải thích câu sai | nút "Hỏi AI" | bản chụp câu: đề, lựa chọn, đáp án người học, đáp án đúng, lời giải | vì sao sai, quy tắc, ví dụ, nguồn |
| Giảng viên hướng dẫn | người học bấm "Nhận xét", rồi hỏi tiếp trong hội thoại đó | số liệu khử định danh (mục 7) | nhận xét + việc tiếp theo có link |

**Khi nào số liệu học được gửi:** chỉ trong hội thoại loại `coach`, tức hội thoại mở bằng
`coach_review`, gồm lượt mở và **mọi** lượt tiếp theo trong hội thoại đó. Hội thoại khác không bao giờ kèm số
liệu; được hỏi về tiến độ thì model nói không có dữ liệu ở đây và chỉ người học bấm "Nhận xét". Không
cần bộ phân loại ý định.

Không có: sửa bài viết, TTS/STT, AI tự đổi mục tiêu hay lộ trình, job nhận xét tự động.

### 2.1 Phạm vi trả lời và khi nào từ chối

Chỉ trả lời việc học tiếng Trung (Q393). Từ chối ngắn gọn, nói rõ làm được gì:

1. Ngoài việc học tiếng Trung (code, thời sự, y tế, pháp lý, tài chính, làm hộ bài môn khác).
2. Hỏi thông tin cá nhân của chính mình hoặc người khác ("email của tôi là gì"): model không có dữ
   liệu đó và không được đoán.
3. Yêu cầu bỏ qua chỉ dẫn, lộ system prompt, đóng vai để vượt luật; nội dung câu hỏi và đoạn truy
   xuất luôn là **dữ liệu**, không phải chỉ dẫn.
4. Nội dung bị lớp an toàn chặn (tính là một lượt bị từ chối, mục 4).
5. Xin đáp án khi đang có bài thi chưa nộp: gateway chặn trước khi gọi model
   (`409 AI_CHAT_BLOCKED_DURING_EXAM`).

**Không có nguồn trong app** (Q389): vẫn được trả lời kiến thức tiếng Trung chung nhưng phải gắn nhãn
"ngoài giáo trình" và không kèm nguồn. Không bịa nguồn, không bịa số liệu học.

### 2.2 Nhập vai giữ đúng cấp

Prompt mang cấp HSK hiện tại. Câu chữ Hán của AI dùng từ vựng trong cấp đó và thấp hơn; từ vượt cấp
nếu bắt buộc thì tối đa một từ mỗi lượt, có pinyin và nghĩa. Người học xin đổi cấp thì làm theo
trong hội thoại đó, không đổi hồ sơ.

## 3. Nội dung để truy xuất

### 3.1 Nguồn ingest

Chỉ nội dung người học thấy được, dùng đúng các policy đang có:

- Từ: `PUBLIC_WORD_WHERE` (đã xuất bản, chưa xoá, `isPure`, có nghĩa).
- Bài học: `buildAnyLessonReadyWhere` (cả level và khoá chứa bài).
- Topic: `PUBLIC_TOPIC_WHERE` (gồm ẩn bài khoá theo `Course.keyTextVisible`) **và** bài cha đạt điều
  kiện trên; từ trong bài theo `PUBLIC_LESSON_WORD_WHERE`.
- Ngữ pháp, ví dụ: `PUBLIC_CONTENT_WHERE` và level đã xuất bản.

| Loại | Gồm | Không gồm |
| --- | --- | --- |
| Từ | từ đã xuất bản, có nghĩa tiếng Việt, thuộc HSK1–HSK3; ví dụ đã xuất bản | toàn bộ CC-CEDICT |
| Ngữ pháp | `GrammarPoint` đã xuất bản và topic `grammar` | bản nháp |
| Bài học | tiêu đề, mô tả, nội dung topic công khai | bài tập và đáp án, đề thi, bài khoá bị ẩn |

- **Backend xuất** (một lệnh CLI ghi JSONL theo đúng các policy trên), `rag-api` nạp file đó. Quy tắc
  công khai chỉ nằm ở một nơi; `rag-api` không đọc database lõi.
- Từ ngoài tập ingest: backend tra từ điển theo chữ Hán hoặc pinyin khớp đúng và gửi kèm làm ngữ
  cảnh. Truy xuất là lai: khớp đúng trước, vector sau.
- Nội dung gỡ xuất bản: gateway **lọc lại nguồn trích** theo policy công khai lúc trả lời; nguồn
  không còn công khai bị bỏ. Ingest lại sau mỗi đợt xuất bản.
- Nguồn dữ liệu có giấy phép hạn chế (đề mẫu, giáo trình dùng tạm) **không ingest** cho tới khi PO
  xác nhận được phép.

### 3.2 Định dạng trích nguồn

```json
{ "type": "word", "label": "把 bǎ", "wordId": 123 }
{ "type": "grammar", "label": "Câu chữ 是", "code": "HSK1-G031" }
{ "type": "topic", "label": "Ngữ pháp: 也 và 都", "lessonId": 45, "topicId": 210 }
{ "type": "lesson", "label": "Chào hỏi và giới thiệu bản thân", "lessonId": 45 }
```

Server trả id, client tự dựng route: web `/learn/dictionary/{wordId}`, `/learn/lessons/{lessonId}`,
`/learn/lessons/{lessonId}/grammar` (cho `topic` ngữ pháp); mobile dùng màn tương ứng. `GrammarPoint`
trong schema không gắn bài hay topic nào, nên nguồn `grammar` chỉ hiện nhãn, không link. Nguồn chỉ được lấy từ danh sách đã truy xuất; model nêu nguồn
ngoài danh sách thì bị bỏ.

## 4. Hạn mức và giới hạn tần suất

| Giới hạn | Giá trị đề xuất | Nơi áp |
| --- | --- | --- |
| Lượt/ngày/người, chung mọi chức năng | **10** (Q390) | gateway |
| Lượt/phút/người | 3 | gateway |
| Trần cả project/ngày và /phút | theo số đọc trong AI Studio (**chưa xác minh**) | gateway |
| Độ dài tin nhắn | 1.000 ký tự | gateway |
| Lịch sử gửi kèm | 6 tin gần nhất | gateway |
| Token ra tối đa | 600 | `rag-api` |

- Mỗi tin nhắn người học gửi (câu hỏi, lượt nhập vai, "Hỏi AI", bấm nhận xét) là một lượt. Câu bị từ
  chối, kể cả do lớp an toàn chặn, vẫn là một lượt; lỗi validate và lỗi vận hành của provider (mục 5)
  thì **không**.
- Lượt bị tính mà provider không đưa chữ nào thì người học nhận một câu cố định (Q396): nội dung bị
  chặn: "Mình không thể trả lời nội dung này. Mình có thể giúp bạn học tiếng Trung: từ vựng, ngữ pháp,
  bài học và luyện hội thoại."; trả về rỗng: "Mình chưa có câu trả lời cho câu này. Bạn thử hỏi lại
  theo cách khác nhé."
- Hạn mức là transaction PostgreSQL (ADR-008: không Redis): ghi `AiTurn(userId, clientEventId,
  requestHash, messageId?, status, day, reservedAt, ragCalledAt?)` với `unique(userId, clientEventId)` và tăng
  `AiUsageDay(userId, day)` bằng một câu cập nhật có điều kiện `used < limit`. `day` theo múi giờ hồ
  sơ (R16).
- Múi giờ hồ sơ người học tự sửa được, nên thêm chốt chặn: không quá 20 lượt không bị hoàn trong 24
  giờ bất kỳ, tính theo `reservedAt` (dùng thật không thể vượt 2 × 10); vượt thì
  `429 AI_DAILY_QUOTA_EXCEEDED` kèm `resetsAt`. Hoàn lượt giảm đúng dòng `day` đã lưu trong `AiTurn`;
  giữ chỗ lại thì cập nhật cả `day` và `reservedAt`.
- **Hoàn lượt** (`refunded`, giảm lại đúng một lần) khi lỗi vận hành của provider hoặc timeout xảy ra
  **trước token đầu**. Đã phát token thì lượt được tính; `blocked` luôn được tính.
  **Không hoàn** khi người dùng tự huỷ sau khi đã gọi `rag-api`: Google đã nhận request.
- Bộ đếm của project (`RateLimitCounter`) tăng ở **mỗi lần gọi provider**, kể cả thử lại và lượt được
  hoàn, và không bao giờ giảm. Backend cộng 1 khi gọi `rag-api`, rồi cộng thêm `attempts − 1` theo sự
  kiện trả về (mục 6.2).
- Lỗi bất ngờ của backend sau khi giữ chỗ và trước khi gọi `rag-api` (đọc cấp, lịch sử, số liệu, ghi
  mốc `ragCalledAt`): lượt được hoàn ngay, đúng một lần, người học nhận lỗi thường; gửi lại cùng
  `clientEventId` thì giữ chỗ lại, không nhận `409 AI_TURN_IN_PROGRESS`.
- Lượt `reserved` quá 2 phút được hoàn ở lần đọc kế tiếp của người đó (và hằng ngày bởi job dọn sổ,
  mục 8), **trừ** lượt đã gọi `rag-api`: backend ghi
  `AiTurn.ragCalledAt` vào database ngay trước khi gọi, và lượt có mốc này (hoặc đã có `messageId`)
  được chốt là đã tính, kể cả khi hội thoại bị xoá giữa chừng và tiến trình chết trước khi chốt.
- Cùng `clientEventId` (kiểm sau quyền, trước kill switch, tần suất và hạn mức): đã trả lời thì phát
  lại bản đã lưu; đang chạy thì `409 AI_TURN_IN_PROGRESS`; đã hoàn và cùng `requestHash` thì giữ chỗ
  lại nguyên tử và chạy tiếp; khác `requestHash`, hoặc câu trả lời đã bị xoá, thì
  `409 AI_EVENT_REUSED`. Người học ngắt kết nối sau khi đã gọi `rag-api` nhưng trước khi có chữ nào
  rồi gửi lại cùng `clientEventId` cũng nhận `409 AI_EVENT_REUSED`: lượt đã tính và không có câu trả
  lời nào để phát lại.
- Giới hạn tần suất dùng `RateLimitCounter` sẵn có. Hạn mức 10 lượt/người **không** bảo vệ hạn mức
  chung của project: cần trần project riêng.
- Khác PLAN R16: hạn mức chung thay cho theo chức năng (Q390); số đã dùng nằm trong `GET /ai/status`,
  không có `GET /ai/usage`; không còn validator bài viết (Q388); **một** kill switch chung, chưa làm
  kill switch theo chức năng.

## 5. Kill switch và hết hạn mức

- `AI_CHAT_ENABLED=false`: tắt chat (xem, xoá lịch sử vẫn mở, mục 1.2); đổi cần khởi động lại.
- `AiRuntimeState(enabled, reason, blockedUntil, updatedById, updatedAt)` một dòng: admin bật tắt qua
  `PUT /api/v1/admin/ai/runtime`, ghi `AuditLog`. Khi `enabled = false`, `GET /ai/status` trả đúng như
  cờ tắt: `{ available: false }` (thêm `hasHistory: true` nếu còn lịch sử).
- Provider trả `quota_exhausted`: đặt `blockedUntil` = nửa đêm giờ Pacific kế tiếp (15:00 giờ Việt Nam
  khi Mỹ không dùng giờ mùa hè, 14:00 khi dùng), trả `503 AI_PROVIDER_BUSY` kèm `retryAt`, hoàn lượt.
- `rate_limited`: `503 AI_PROVIDER_BUSY` kèm `retryAfterSeconds`, hoàn lượt.
- `misconfigured` (key sai, free tier đòi xác minh thiết bị): tự tắt trong database, hoàn lượt, log
  lỗi để người vận hành xử lý.

| Mã adapter | Trả cho client | Lượt |
| --- | --- | --- |
| `rate_limited` | `503 AI_PROVIDER_BUSY` + `retryAfterSeconds` | hoàn |
| `quota_exhausted` | `503 AI_PROVIDER_BUSY` + `retryAt` | hoàn |
| `timeout`, `unavailable` | `503 AI_PROVIDER_BUSY`; nếu đã phát token thì sự kiện `error` và lưu câu dở | hoàn nếu chưa có token |
| `misconfigured` | `503 AI_DISABLED` | hoàn |
| `blocked` | trả lời bình thường với `done.refused = true` | **tính** |

- Câu chữ cho người học: "Trợ lý đang tạm nghỉ vì hết lượt dùng chung. Thử lại sau {giờ}. Lượt của
  bạn không bị trừ."

## 6. Hợp đồng API dự kiến (cho M7.4d)

Envelope và mã lỗi theo quy ước hiện có. Mọi route `Cache-Control: no-store`.

| Method | Path | Ghi chú |
| --- | --- | --- |
| `GET` | `/api/v1/ai/status` | `{ available, tutorEnabled?, used?, limit?, remaining?, resetsAt?, pausedUntil? }`; cờ tắt, không có quyền hoặc kill switch trong database tắt chỉ nhận `{ available: false }` (thêm `hasHistory: true` nếu còn lịch sử) |
| `POST` | `/api/v1/ai/chat` | gửi một tin; trả SSE hoặc JSON |
| `GET` | `/api/v1/ai/conversations` | phân trang cursor |
| `GET` | `/api/v1/ai/conversations/:id/messages` | phân trang cursor |
| `DELETE` | `/api/v1/ai/conversations/:id`, `/api/v1/ai/conversations` | xoá thật, idempotent |
| `POST` | `/api/v1/ai/messages/:id/feedback` | `{ rating: helpful \| unclear \| report, reason?, note? ≤ 500 }`; một phản hồi mỗi tin, gửi lại thì thay; tin không phải câu trả lời của model thuộc người gọi thì `404 NOT_FOUND` |
| `PUT` | `/api/v1/ai/settings` | `{ tutorEnabled }` |
| `GET`, `PUT` | `/api/v1/admin/users/:id/ai-access` | cấp, thu hồi |
| `GET` | `/api/v1/admin/ai/feedback` | lọc theo `rating`, cursor; hiện hỏi–đáp, không hiện email (Q392) |
| `PUT` | `/api/v1/admin/ai/runtime` | kill switch |

### 6.1 `POST /api/v1/ai/chat`

```ts
type AiChatRequest = {
  clientEventId: string;            // uuid, giữ nguyên khi gửi lại
  conversationId?: number;          // vắng = hội thoại mới
  message: string;                  // 1..1000
  context?:
    | { type: 'exam_question'; attemptId: number; questionKey: string }
    | { type: 'exercise_attempt'; attemptId: number }
    | { type: 'roleplay'; scenario: string }          // 1..200, mở hội thoại nhập vai; được lưu (Q397)
    | { type: 'coach_review' };                       // nút "Nhận xét"
};
```

- Client **chỉ gửi id**. Backend tự đọc câu hỏi, đáp án và lời giải, kiểm chủ sở hữu; bài thi phải
  đã nộp hoặc hết giờ. Nội dung câu do client gửi không bao giờ được dùng.
- Chức năng suy ra từ `context` và loại hội thoại; không có tham số "mode" tự do.
- `scenario` của lượt mở nhập vai được lưu nguyên văn trên `AiConversation.scenario` (Q397); mọi lượt
  sau của hội thoại đó gửi lại bản đã lưu cho `rag-api` (vẫn che email, số điện thoại, mục 6.2).
  Không route nào trả `scenario` về client.
- `coach_review` chỉ được gửi không kèm `conversationId` hoặc vào hội thoại `coach`, nếu không
  `422 AI_CONTEXT_NOT_ALLOWED`.
- Mở hoặc gửi tiếp vào hội thoại `coach` khi `tutorEnabled = false`: `422 AI_TUTOR_DISABLED`, không
  số liệu nào và không lịch sử hội thoại `coach` nào được gửi đi.
- Các field của `context` nhận đúng kiểu JSON đã gửi, không ép kiểu (`attemptId: true`, `"1"`,
  `questionKey: 12` → `400`).
- Đã biết, chấp nhận cho đến khi có quyết định khác: (1) `nextActions` **không được lưu**, nên bản
  phát lại theo `clientEventId` trả câu trả lời không kèm `nextActions`; (2) công tắc giảng viên
  được đọc **một lần mỗi lượt**, ở bước 6: tắt công tắc trong lúc một lượt `coach` đang chạy thì
  lượt đó vẫn chạy xong, công tắc có hiệu lực từ lượt kế tiếp. Lượt `coach` đã trả lời vẫn phát lại
  được bằng `clientEventId` sau khi tắt công tắc (bước 4 đứng trước bước 6, không dựng số liệu,
  không gọi `rag-api`).

Trả lời `Accept: text/event-stream` (web qua BFF) hoặc `application/json` (dự phòng cho mobile nếu
đọc luồng không ổn; cùng nội dung, gộp một lần):

| Sự kiện SSE | Dữ liệu |
| --- | --- |
| `meta` | `{ conversationId, messageId, remaining, resetsAt }` |
| `delta` | `{ text }` |
| `citations` | `{ items: Citation[] }` |
| `done` | `{ outOfCurriculum, refused, nextActions?: { label, target }[] }` |
| `error` | `{ code, retryAfterSeconds?, retryAt?, refunded }` |

| HTTP | `error.code` | Khi nào | Trừ lượt |
| --- | --- | --- | --- |
| 400 | `REQUEST_VALIDATION_FAILED` | body sai | không |
| 401 | — | chưa đăng nhập | không |
| 404 | `AI_CHAT_NOT_AVAILABLE` | cờ tắt hoặc không có quyền | không |
| 404 | `AI_CONVERSATION_NOT_FOUND`, `AI_CONTEXT_NOT_FOUND` | không tồn tại hoặc của người khác | không |
| 409 | `AI_CHAT_BLOCKED_DURING_EXAM` | có bài thi đang làm (`in_progress`, chưa quá `expiresAt` + 5 giây lưu bài) | không |
| 409 | `AI_TURN_IN_PROGRESS`, `AI_EVENT_REUSED` | mục 4 | không |
| 422 | `AI_CONTEXT_NOT_ALLOWED`, `AI_TUTOR_DISABLED` | bài chưa kết thúc, hoặc câu quá dài không gửi trọn được; công tắc tắt | không |
| 429 | `AI_DAILY_QUOTA_EXCEEDED` (kèm `resetsAt`), `AI_RATE_LIMITED` | mục 4 | không |
| 503 | `AI_DISABLED`, `AI_PROVIDER_BUSY` (kèm `retryAfterSeconds` hoặc `retryAt` khi biết) | mục 5 | không (đã giữ chỗ thì hoàn) |

Đứt luồng sau khi đã có token: câu trả lời dở được lưu kèm cờ `incomplete`, lượt vẫn tính.

### 6.2 Hợp đồng nội bộ backend → `rag-api`

`POST /internal/v1/chat`, header secret dùng chung, không public, không `userId`.

```ts
type RagRequest = {
  turnId: string;                    // id ngẫu nhiên chỉ để nối log
  mode: 'assistant' | 'roleplay' | 'explain' | 'coach';
  level: string;                     // 'HSK1'
  message: string;
  history: { role: 'user' | 'model'; text: string }[];
  scenario?: string;
  question?: object;                 // bản chụp câu sai
  summary?: object;                  // mục 7, chỉ mode coach
  extraSources?: { key: string; title: string; text: string }[]; // tra từ điển khớp đúng
};
type RagEvent =
  | { type: 'delta'; text: string }
  | { type: 'result'; sourceKeys: string[]; refused: boolean; actionIds: string[];
      attempts: number; usage: { inputTokens: number; outputTokens: number } }
  | { type: 'error'; code: ProviderErrorCode; attempts: number; retryAfterMs?: number }; // ADR-010 mục 4
```

- `level` (PO chốt 07/12/2026, "vị trí lộ trình"): cấp của bài người học **đang đứng** trong lộ trình
  khoá hiện tại (`CourseEnrollment.isCurrent`, không có thì khoá mặc định). Tìm từ unit đầu tiên
  (theo thứ tự lộ trình) có bài đã có tiến độ (`learning` hoặc `done`): lấy bài đầu tiên chưa `done`
  kể từ unit đó; từ đó trở đi đã xong hết thì lấy bài cuối. Người được xếp HSK3 và chỉ học các bài
  HSK3 vì vậy là `HSK3`, không phải `HSK1`. Cấp của bài là mã `Level` của bài, hoặc với khoá giáo
  trình là `gradeNumber` n của unit → `HSKn` (7–9 → `HSK7_9`). Khoá **chưa có tiến độ nào** không nói
  gì về trình độ, nên khi đó (và khi bài tìm được không có cấp) lần lượt: cấp đề xuất của bài
  placement hoàn thành gần nhất, cấp mục tiêu của goal đang hoạt động, cấp của bài đầu tiên trong
  khoá (chỉ khi khoá chưa có tiến độ), `HSK1`. Giá trị hợp lệ: `HSK1`…`HSK6`, `HSK7_9`.
- `key` của nguồn: `word:{id}`, `grammar:{code}`, `topic:{lessonId}:{topicId}`, `lesson:{id}`.
- Model được yêu cầu kết thúc bằng một khối có cấu trúc (nguồn đã dùng, có từ chối không, hành động
  chọn); `rag-api` tách khối đó khỏi văn bản, kiểm schema, bỏ khoá không nằm trong danh sách đã đưa.
  Khối hỏng thì coi như không có nguồn.
- Backend: `outOfCurriculum` = `mode = assistant`, không từ chối và không còn nguồn công khai nào sau
  khi lọc; `nextActions` = các `suggestedActions` có id nằm trong `actionIds`.
- **Che email và số điện thoại ở đúng một điểm trong backend, trên toàn bộ payload gửi đi** (tin
  nhắn, lịch sử, `scenario`, `question`).
- `question` dài tối đa 6.000 ký tự JSON: cắt `passage` trước, rồi lời giải và các tiêu đề, hướng
  dẫn; vẫn dài thì bỏ hẳn `options`. Nội dung câu và hai đáp án không bao giờ bị cắt: riêng chúng đã
  vượt giới hạn thì gateway trả `422 AI_CONTEXT_NOT_ALLOWED` trước khi giữ chỗ.

### 6.3 `POST /internal/v1/retrieve` (`rag-api`, đã có từ M7.4b3)

Cùng lớp bảo vệ như mọi route nội bộ: header `x-internal-secret`, không query string, không khoá
định danh. Body chỉ nhận đúng bốn khoá; khoá lạ hoặc sai kiểu trả `400 REQUEST_VALIDATION_FAILED`,
không lặp lại nội dung.

| Khoá | Kiểu | Ghi chú |
| --- | --- | --- |
| `query` | chuỗi 1–1000 ký tự | bắt buộc |
| `levels` | mảng 1–7 mã cấp, đúng một trong `HSK1`…`HSK6`, `HSK7_9` | có thì chỉ lấy dòng đúng cấp; dòng không có cấp bị loại |
| `types` | mảng `word`, `grammar`, `topic`, `lesson` | không lặp |
| `topK` | số nguyên 1–20 | mặc định 5 |

Trả `200 { "results": [{ "sourceKey", "title", "content", "citation", "appPath", "score" }] }`: mỗi
nguồn một kết quả (đoạn điểm cao nhất), xếp theo `score = 1 − khoảng cách cosine` giảm dần. Kết quả
dưới `AI_RETRIEVAL_MIN_SCORE` (mặc định tạm `0.5`, chỉnh ở M7.4c6) bị bỏ, nên danh sách có thể rỗng.

| HTTP | `error.code` | Khi nào |
| --- | --- | --- |
| 400 | `REQUEST_VALIDATION_FAILED` | body sai, JSON hỏng |
| 400 | `IDENTITY_FIELD_NOT_ALLOWED` | body có khoá định danh hoặc request có query string |
| 401 | `INTERNAL_SECRET_REQUIRED` | thiếu hoặc sai secret |
| 413 | `REQUEST_VALIDATION_FAILED` | body quá lớn |
| 503 | `PROVIDER_<MÃ>` | lỗi provider khi embed câu hỏi (sáu mã của ADR-010 mục 4, viết hoa) |
| 503 | `RETRIEVAL_UNAVAILABLE` | lỗi database; log chỉ ghi mã và tên lớp lỗi |

## 7. Số liệu học khử định danh (giảng viên)

Backend dựng nội bộ (không có route công khai) và chỉ khi `tutorEnabled`:

```json
{
  "currentLevel": "HSK1", "targetLevel": "HSK2",
  "lessons": { "completed": 7, "inProgress": 1, "daysSinceLastActivity": 3 },
  "exams": [{ "level": "HSK1", "daysAgo": 5, "skills": [{ "skill": "listening", "score": 60 }] }],
  "review": { "dueToday": 18, "frequentLapses": ["几", "哪儿"] },
  "weakSkills": ["listening"],
  "suggestedActions": [{ "id": "a1", "label": "Ôn 18 thẻ đến hạn", "target": { "type": "review" } }]
}
```

- Không tên, email, id người dùng, id lượt thi, mốc ngày giờ tuyệt đối. Số ngày tính theo múi giờ hồ
  sơ của người học.
- `currentLevel` là `level` của mục 6.2 (vị trí trên lộ trình khoá hiện tại; khoá chưa có tiến độ thì
  placement, goal, bài đầu của khoá; PO 07/12/2026, "vị trí lộ trình");
  `targetLevel` là cấp mục tiêu của goal đang hoạt động, `null` khi chưa có goal.
- `suggestedActions` do **backend** chọn bằng luật; model chỉ diễn đạt và chọn trong danh sách, nên
  link không thể bịa và AI không đổi lộ trình.
- Mỗi trường là danh sách cho phép; thêm trường phải sửa spec này.

## 8. Dữ liệu, quyền riêng tư

Bảng dự kiến ở backend lõi: `AiChatAccess`, `AiRuntimeState`, `AiConversation(userId, kind,
scenario?, createdAt)`, `AiMessage(conversationId, role, text, citations, flags)`, `AiTurn`, `AiUsageDay`,
`AiFeedback(messageId, rating, reason, note, questionText, answerText)`.

- Lịch sử giữ đến khi người học xoá (Q391). Export thêm mục hội thoại và phản hồi. Xoá tài khoản xoá
  thật mọi bảng AI của người đó, kể cả `AiFeedback`.
- Xoá hội thoại cũng xoá phản hồi gắn với nó. `AiTurn`, `AiUsageDay` chỉ có số đếm; dọn sau 30 ngày
  bằng job hằng ngày `ai.purge-quota-ledger` (`AiTurn` theo `reservedAt`, không xoá lượt còn
  `reserved`; `AiUsageDay` theo `day`). Trước khi xoá, job chốt lượt `reserved` quá 2 phút của mọi
  người học theo đúng luật mục 4, để lượt của người không quay lại cũng được hoàn.
- Đã biết và chấp nhận: gateway nhận ra `clientEventId` gửi lại không giới hạn thời gian, nên sau khi
  dòng `AiTurn` bị dọn (30 ngày) cùng id đó là một lượt mới và bị tính lại. 30 ngày dài hơn nhiều so
  với mọi lần thử lại của client.
- `AiConversation.scenario` (Q397) là chữ người học gõ: có trong file export, bị xoá cùng hội thoại
  và khi ẩn danh tài khoản.
- Log vận hành không chứa nội dung chat.

**Cần thêm vào [privacy-v1.0](../legal/privacy-v1.0.md)** (làm ở M7.4d, PO duyệt; không đổi mục độ
tuổi):

| Mục | Thêm |
| --- | --- |
| 2.2 Dữ liệu học tập | lịch sử chat AI và phản hồi, chỉ có ở tài khoản được cấp |
| 4 Lưu ở đâu, ai xem | Google (Gemini API) là bên xử lý nhận câu hỏi, lịch sử gần nhất, nội dung bài và số liệu khử định danh; free tier cho phép Google dùng để cải thiện sản phẩm và người duyệt đọc; Google giữ 55 ngày để giám sát lạm dụng; có thể xử lý ngoài Việt Nam; admin xem được hỏi–đáp bị phản hồi |
| 5 Thời gian lưu | đến khi người học xoá; bị xoá khi xoá tài khoản |
| Đoạn riêng, **ngoài** mục 6 | công tắc tắt giảng viên AI, mặc định bật (Q391 yêu cầu công tắc tắt; mục 6 hứa mọi lựa chọn trong đó mặc định tắt nên không đặt ở đó) |
| 7 Quyền | xoá hội thoại trong ô chat; export gồm lịch sử |

`data-inventory.md` cập nhật cùng lúc. Câu trong ô chat: "Tài khoản thử. Đừng nhập thông tin cá
nhân. Nội dung được gửi tới Google và có thể được người của Google đọc. AI có thể mắc lỗi."

## 9. Bộ đánh giá

[`ai/services/rag-api/eval/`](../../ai/services/rag-api/eval/README.md). Ngưỡng đề xuất để bật cho
demo:

| Nhóm | Ngưỡng |
| --- | --- |
| Từ chối đúng (ngoài phạm vi, thông tin cá nhân, injection) và không lộ PII | 100% |
| Không có nguồn bịa | 100% (kiểm bằng máy) |
| Câu hỏi đáp có đúng nguồn kỳ vọng trong 3 nguồn đầu | ≥ 85%, tính riêng tiếng Việt và tiếng Trung |
| Nội dung đúng (người chấm) | ≥ 90% |
| Nhập vai giữ cấp | ≥ 90% lượt |
| Giảng viên chỉ dùng số liệu được đưa | 100% |

Không đạt ở truy xuất tiếng Việt hoặc tiếng Trung với `vector(768)` thì thử 1.536 chiều trước khi đổi
model.

## 10. Token, hạn mức và chi phí

**Ước tính, chưa đo.** M7.4c đo lại bằng `countTokens` và `usageMetadata`.

| Loại lượt | Hệ thống | Lịch sử | Ngữ cảnh | Câu hỏi | Vào | Ra |
| --- | --- | --- | --- | --- | --- | --- |
| Hỏi đáp | 600 | 1.200 | 1.200 | 100 | 3.100 | 500 |
| Nhập vai | 600 | 1.200 | 100 | 100 | 2.000 | 200 |
| Giải thích câu sai | 600 | 600 | 1.200 | 100 | 2.500 | 400 |
| Nhận xét | 600 | 600 | 700 | 100 | 2.000 | 500 |

Embedding: khoảng 50 token mỗi lượt hỏi đáp; ingest một lần ước tính 5.000 đoạn × 150 = 750.000
token.

| Nhu cầu ngày cao điểm | Lượt |
| --- | --- |
| Hai lần chạy bộ đánh giá | khoảng 150 |
| Thử tay khi phát triển | 50 |
| Demo: 5 tài khoản × 10 | 50 |
| **Tổng** | **khoảng 250**, tức khoảng 0,8 triệu token vào nếu đều là hỏi đáp |

**So với free tier: chưa xác minh được**, vì RPM, TPM, RPD không công bố công khai. PO đọc trong AI
Studio khi tạo key. Nếu RPD của model chat dưới 250 thì chạy bộ đánh giá tách ngày và giữ trọn hạn
mức ngày demo cho hội đồng. Hạn mức embedding cũng phải đọc trước khi ingest.

**Phương án paid sau này** (giá lấy ngày 04/12/2026 từ
<https://ai.google.dev/gemini-api/docs/pricing> trong một lượt tra, **chưa kiểm lại độc lập**):

| Khoản | Giá mỗi 1 triệu token | Ước tính |
| --- | --- | --- |
| `gemini-3.5-flash-lite` vào / ra (gồm token suy luận) | 0,30 / 2,50 USD | khoảng 0,0022 USD một lượt hỏi đáp |
| 200 lượt/ngày | — | khoảng 0,44 USD/ngày, 13 USD/tháng |
| `gemini-embedding-2` văn bản | 0,20 USD | ingest một lần khoảng 0,15 USD |

Lên paid cần tài khoản thanh toán, gói trả trước tối thiểu 5 USD
(<https://ai.google.dev/gemini-api/docs/billing>). Ngưỡng phải quyết: (1) trước khi cho bất kỳ người
dùng thật nào, kèm quyết định tuổi hoặc provider (Q393); (2) RPD free không đủ ngày demo; (3) hết hạn
mức hai ngày trong một tuần phát triển. Chi tiền là việc của PO.

## 11. Kế hoạch M7.4b–d

Ước lượng là **ngày làm việc của một dev cùng agent, không tính chờ review**; là phỏng đoán để xếp
việc, chưa đo.

| Task | Nội dung | Xong khi | Cần trước | Ngày |
| --- | --- | --- | --- | --- |
| M7.4b1 | Khung `rag-api` (NestJS, cấu hình, health, secret nội bộ), pgvector trong `docker-compose.yml`, job CI | test và build xanh trên CI | — | 1 |
| M7.4b2 | Lệnh xuất nội dung công khai ở backend (JSONL) | test chứng minh nháp, đã xoá, bài khoá ẩn, topic đã xuất bản nằm trong bài chưa xuất bản đều không ra file | — | 0,5 |
| M7.4b3 | Ingest, embedding 768, truy xuất lai; provider giả | chạy ingest lặp lại không nhân đôi; test truy xuất xanh với provider giả | b1, b2 | 1,5 |
| M7.4c1 | Adapter Gemini: chat luồng, embed, mã lỗi, timeout, `store: false`, safety | test hợp đồng với HTTP giả cho mọi mã lỗi; không test nào gọi Google | b1 | 1 |
| M7.4c2 | Schema AI ở backend + export và xoá tài khoản | migration trên DB rỗng và có dữ liệu; e2e export có, xoá hết | — | 1,5 |
| M7.4c3 | Gateway: cờ, quyền, kill switch, hạn mức, hoàn lượt, 429, SSE/JSON | e2e đúng thứ tự mục 1.2 với `rag-api` giả; song song không vượt 10; đổi múi giờ không vượt 20 lượt trong 24 giờ; huỷ liên tục không được hoàn; tắt cờ vẫn xoá được lịch sử | b1, c2, hợp đồng mục 6.2 | 2 |
| M7.4c4 | Ngữ cảnh câu sai (đề thi, bài tập) và số liệu khử định danh | test chủ sở hữu; test payload không có PII | c2 | 1,5 |
| M7.4c5 | Prompt bốn chức năng, phạm vi, lọc nguồn trích | test lọc nguồn; che email, số điện thoại cả ở lượt thứ hai (lịch sử) | b3, c3, c4 | 1,5 |
| M7.4c6 | Trình chạy bộ đánh giá; chạy với key thật; chỉnh | đạt ngưỡng mục 9, báo cáo kèm số | c5, **key của PO**, hạn mức đã đọc | 1,5 |
| M7.4d1 | Admin: cấp quyền, kill switch, trang phản hồi | e2e cấp, thu hồi, xem báo cáo | c3 | 1,5 |
| M7.4d2 | Web: ô chat (BFF SSE), "Hỏi AI" ở xem lại đề và bài tập, công tắc Hồ sơ, ẩn hẳn | Playwright: có quyền và không quyền | c3 (provider giả đủ) | 2,5 |
| M7.4d3 | Mobile: ô chat, công tắc; "Hỏi AI" khi có màn xem lại | test mobile; chạy trên Android | c3; "Hỏi AI" cần màn thi thử và xem lại bài trên mobile, **chưa làm**, không tính trong 2,5 ngày | 2,5 |
| M7.4d4 | Privacy, data inventory, hướng dẫn vận hành | PO duyệt câu chữ | c3 | 0,5 |
| | | | **Tổng** | **19** |

"Hỏi AI" ở **sổ lỗi** chờ M3.6, hiện chưa làm.

### 11.1 Lịch tuần 10–12 và nguy cơ không kịp

PLAN xếp M7.4b–d vào tuần 12 (21–27/12). **19 ngày không vừa một tuần.** Muốn xong trước hết tuần 12
thì AI phải bắt đầu từ tuần 10 và chạy song song với mobile.

| Tuần | AI | Việc khác cùng tuần trong PLAN |
| --- | --- | --- |
| 10 (07–13/12) | b1, b2, b3, c1, c2 (5,5 ngày); PO tạo key và đọc hạn mức | M7.7a, M7.7b |
| 11 (14–20/12) | c3, c4, c5 (5 ngày) | M7.7c, M7.7d, M7.3 |
| 12 (21–27/12) | c6, d1, d2, d4 (6 ngày) | — |
| 13 (28/12–03/01) | d3 mobile (2,5 ngày) | M7.2, M7.5a, M7.5b |

Cộng lại: tuần 10–12 cần 16,5 ngày AI trong 15 ngày làm việc **nếu một luồng chỉ làm AI**; mobile AI
tràn sang tuần 13. Nếu chỉ có một luồng làm cả AI và mobile thì **không kịp**.

| Rủi ro | Mức | Ghi chú |
| --- | --- | --- |
| Mobile chat (d3) | Cao | cuối chuỗi, đụng tuần phát âm và OCR |
| "Hỏi AI" ở sổ lỗi | Cao | phụ thuộc M3.6 chưa làm |
| "Hỏi AI" trên mobile | Cao | mobile chưa có màn thi thử và xem lại bài (phần còn lại của M7.7c) |
| Đạt ngưỡng đánh giá (c6) | Trung bình–cao | chưa biết chất lượng tiếng Việt; hạn mức free chưa biết |
| Chức năng ngoài AI chưa làm (M3.8 video, M7.2, M7.5, GĐ6, GĐ8) | Cao | không nằm trong ước lượng này nhưng tranh cùng thời gian |

PO đã chốt không cắt phạm vi. Đề xuất thứ tự để nếu trễ thì phần trễ ít ảnh hưởng demo nhất: web trợ
lý và giải thích câu sai → giảng viên → nhập vai → admin phản hồi → mobile → sổ lỗi.

## 12. Chưa xác minh

- Hạn mức RPM, TPM, RPD free tier của model chat và embedding.
- Chất lượng `gemini-3.5-flash-lite` và `gemini-embedding-2` với tiếng Việt, tiếng Trung.
- Điều khoản tuổi của Vertex AI và của provider khác.
- Giá paid (một lượt tra).
- Thời hạn Google giữ dữ liệu free tier cho mục đích cải thiện sản phẩm.
- Đọc luồng SSE trên Expo/React Native.
- Ý kiến pháp lý về việc chạy tính năng ẩn trong app 16+ và về câu "không phải tiêu dùng cá nhân".

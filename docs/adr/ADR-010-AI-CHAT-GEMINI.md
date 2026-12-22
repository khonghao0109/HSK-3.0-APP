# ADR-010: Chat AI dùng Gemini sau cờ tính năng và danh sách tài khoản được phép

Status: Proposed — chờ Tech Lead review (M7.4a). Các quyết định sản phẩm trong file này đã được
Product Owner chốt (Q388–Q393, 04/12/2026).
Ngày: 04/12/2026. Baseline: `macdev` `c9b965b`.

## Context

- Phạm vi: một ô chat cho trợ lý hỏi đáp (RAG), nhập vai, giải thích câu sai và giảng viên hướng
  dẫn; chỉ văn bản; 10 lượt/ngày/người; phản hồi lưu lại cho admin
  (Q388–Q392, [learner-ui-decisions](../product/learner-ui-decisions.md)).
- [ADR-008 §6](./ADR-008-TECHNOLOGY-STACK-DECISIONS.md) đã chốt service riêng
  `ai/services/rag-api`, PostgreSQL + pgvector riêng và provider adapter, nhưng để ngỏ provider. Viết
  ADR mới thay vì nối dài §6 vì quyết định này có ràng buộc pháp lý, điều kiện thay đổi và vòng đời
  riêng.
- **Ràng buộc tuổi.** Gemini API Additional Terms, hiệu lực 23/03/2026
  (<https://ai.google.dev/gemini-api/terms>, đọc 04/12/2026): người dùng API phải đủ 18 tuổi, và
  không được dùng dịch vụ trong một ứng dụng "is likely to be accessed by individuals under the age
  of 18". Điều khoản nằm ở mục độ tuổi, trước phần tách free và paid, nên trả phí không gỡ được.
  Hán Lộ cho đăng ký từ 16 tuổi.
- **Ràng buộc free tier** (cùng trang): Google dùng nội dung gửi lên và câu trả lời để cải thiện sản
  phẩm, người duyệt có thể đọc, và điều khoản yêu cầu không gửi dữ liệu nhạy cảm, bí mật hoặc cá nhân.
- **Lưu để giám sát lạm dụng** (<https://ai.google.dev/gemini-api/docs/usage-policies>, đọc
  04/12/2026): prompt, ngữ cảnh và câu trả lời được giữ 55 ngày, cả free lẫn paid.
- **Chính sách sử dụng đổi ngày 05/01/2027**
  (<https://policies.google.com/terms/generative-ai/use-policy/update>, đọc 04/12/2026), trước ngày
  bảo vệ 17/01/2027.
- Điều khoản cũng nói Gemini API dành cho mục đích nghề nghiệp hoặc kinh doanh, không phải tiêu dùng
  cá nhân; người dùng ở EEA, Thuỵ Sĩ, Anh chỉ được phục vụ bằng paid. Việt Nam nằm trong danh sách
  vùng được hỗ trợ (<https://ai.google.dev/gemini-api/docs/available-regions>).
- Theo ghi nhận của PO ở Q393, Vertex AI có điều khoản tuổi tương tự; ADR này **chưa tự kiểm** trang
  điều khoản của Vertex AI.

## Decision

### 1. Phạm vi người dùng: chỉ tài khoản được phép (Q393)

- Giữ tuổi tối thiểu của app là 16; không sửa điều khoản hay chính sách về tuổi.
- Chat AI nằm sau cờ `AI_CHAT_ENABLED` (mặc định `false`) **và** danh sách tài khoản do admin cấp:
  tài khoản thử nội bộ và tài khoản demo cho hội đồng, đều của người lớn, chỉ chứa dữ liệu thử.
- Người dùng khác không thấy chat ở bất kỳ đâu.

**Điều kiện bắt buộc trước khi mở cho người dùng thật** (sau bảo vệ): hoặc nâng tuổi tối thiểu lên 18
và dùng paid tier, hoặc đổi sang provider có điều khoản cho phép người 16–17 tuổi. Mở rộng danh sách
cho người dùng thật trước khi chọn là vi phạm ADR này.

Giới hạn phải nói rõ: cờ và danh sách thu hẹp ai dùng được chat; chúng không biến app thành app 18+.
Cách đọc điều khoản "ứng dụng có khả năng được người dưới 18 truy cập" cho một tính năng ẩn trong app
16+ là rủi ro PO đã nhận cho phạm vi thử nội bộ và demo; ADR không khẳng định đã có ý kiến pháp lý.

### 2. Provider và model

| Việc | Chọn | Lý do |
| --- | --- | --- |
| Chat | `gemini-3.5-flash-lite` | Bản stable, có free tier, chưa có ngày ngừng, mức suy luận mặc định `minimal`. `gemini-3.1-flash-lite` ngừng 07/05/2027 |
| Embedding | `gemini-embedding-2`, `output_dimensionality = 768` | Bản stable, có free tier, tối đa 8.192 token, tự chuẩn hoá khi giảm chiều; 768 là một trong các cỡ được khuyến nghị và đủ nhỏ cho chỉ mục pgvector |
| Cột vector | `vector(768)` | Theo dòng trên |
| API | Interactions API với `store: false` | Là API được khuyến nghị cho dự án mới. Mặc định `store` là `true`, nên bắt buộc tắt; hệ quả là không dùng `previous_interaction_id`, backend tự gửi lịch sử |
| Lịch sử | Adapter gộp các lượt trước thành văn bản trong **một** bước `user_input` | Tài liệu yêu cầu khi gửi lại lượt của model phải kèm nguyên các bước `thought` và chữ ký của chúng (<https://ai.google.dev/gemini-api/docs/text-generation>, <https://ai.google.dev/gemini-api/docs/thinking>, đọc 07/12/2026); backend chỉ lưu văn bản nên không gửi bước `model_output` nào. Chất lượng đo ở M7.4c6 |
| Safety | Đặt rõ ngưỡng chặn mức trung bình trở lên cho mọi nhóm | Mặc định của dòng 2.5 trở đi là tắt; không được dựa vào mặc định |

Nguồn (đọc 04/12/2026): <https://ai.google.dev/gemini-api/docs/models>,
<https://ai.google.dev/gemini-api/docs/embeddings>, <https://ai.google.dev/gemini-api/docs/interactions>,
<https://ai.google.dev/gemini-api/docs/safety-settings>, <https://ai.google.dev/gemini-api/docs/thinking>,
<https://ai.google.dev/gemini-api/docs/deprecations>. Tên model là cấu hình, không viết cứng trong code.

**Chưa xác minh:** trang Gemini API chỉ nói `gemini-embedding-2` hỗ trợ hơn 100 ngôn ngữ, không nêu
đích danh tiếng Việt và tiếng Trung; chất lượng chat và truy xuất của hai ngôn ngữ này phải đo bằng
bộ đánh giá trước khi chấp nhận model.

Định dạng embedding theo tài liệu: truy vấn `task: search result | query: {content}`, tài liệu
`title: {title} | text: {content}`.

### 3. Chia trách nhiệm giữa backend và `rag-api`

- **Backend lõi** giữ mọi dữ liệu gắn với người dùng: quyền được dùng, kill switch, hội thoại, tin
  nhắn, hạn mức, phản hồi, xuất và xoá dữ liệu. Lý do: Q391 yêu cầu lịch sử có trong export và bị xoá
  khi xoá tài khoản, mà hai luồng đó đã ở backend.
- **`rag-api`** chỉ nhận câu hỏi, vài lượt lịch sử gần nhất, ngữ cảnh đã khử định danh; truy xuất
  trong pgvector của nó; gọi provider; trả luồng câu trả lời kèm nguồn. Nó **không nhận `userId`,
  email, tên hay token của người dùng**, không đọc database lõi, không public ra ngoài.
- Gemini key chỉ nằm trong môi trường của `rag-api`.
- Hợp đồng nội bộ giữa hai bên (gồm cách xác định từ chối, nguồn, hành động gợi ý):
  [chat-spec](../ai/chat-spec.md) mục 6.2. `ChatChunk` dưới đây chỉ là tầng provider.

### 4. Adapter provider

Giao diện tối thiểu trong `rag-api`; backend và client không biết provider nào đứng sau, nên đổi
provider không sửa app.

```ts
interface ChatProvider {
  chat(input: ChatInput, signal: AbortSignal): AsyncIterable<ChatChunk>;
  embed(texts: readonly EmbedText[], kind: 'query' | 'document', signal: AbortSignal): Promise<number[][]>;
  // M3.8d, M3.8e, mục 8.
  draftVideoSubtitles(youtubeUrl: string, signal: AbortSignal): Promise<{
    lines: VideoSubtitleDraftLine[]; durationSeconds: number; droppedLines: number;
    attempts: number; inputTokens: number; outputTokens: number;
  }>;
  // M1.2c, mục 9.
  draftWordMeanings(words: readonly WordMeaningInput[], signal: AbortSignal): Promise<{
    items: WordMeaningDraftItem[]; dropped: number; missing: number;
    attempts: number; inputTokens: number; outputTokens: number;
  }>;
}
// Tài liệu có tiêu đề gửi dạng `title: {title} | text: {text}` (mục 2); chuỗi trần là `title: none`.
// Truy vấn không có tiêu đề: chỉ dùng `text`.
type EmbedText = string | { title: string; text: string };
type ChatInput = { system: string; turns: { role: 'user' | 'model'; text: string }[]; maxOutputTokens: number };
type ChatChunk =
  | { type: 'delta'; text: string }
  // `attempts`: số lần gọi provider của lượt này, để backend cộng vào bộ đếm project (chat-spec mục 4, 6.2).
  | { type: 'usage'; inputTokens: number; outputTokens: number; attempts: number };
type ProviderErrorCode =
  | 'rate_limited'      // 429 theo phút/giây; có thể kèm retryAfterMs
  | 'quota_exhausted'   // 429 hết hạn mức ngày
  | 'blocked'           // bị lớp an toàn chặn
  | 'timeout'
  | 'unavailable'       // 5xx, mạng
  | 'misconfigured'     // 401/403 gồm cả yêu cầu xác minh free tier, 400 do cấu hình
  | 'video_unsupported' // chỉ bản nháp phụ đề (mục 8)
  ;
```

- Timeout: 10 giây tới token đầu, 45 giây cả lượt; hết giờ thì huỷ request.
- Thử lại tối đa một lần, có backoff và jitter, chỉ cho `unavailable` và `rate_limited` ngắn; không
  thử lại sau khi đã phát token cho người dùng.
- Chạy thật chỉ có adapter Gemini; adapter thứ hai là bản giả cho test (Q389).
- Mã lỗi 429 của Interactions API: `rate_limit_exceeded`, `quota_exceeded`, `too_many_requests`
  (<https://ai.google.dev/gemini-api/docs/api-errors>).

### 5. Khi free tier hết hạn mức

Hạn mức RPM, TPM, RPD của free tier cho model chat và embedding **chưa xác minh**: Google không công
bố công khai, chỉ xem được trong AI Studio của đúng project. Hạn mức tính theo project (không theo
key), hạn mức ngày đặt lại lúc nửa đêm giờ Pacific
(<https://ai.google.dev/gemini-api/docs/rate-limits>). **Việc của PO:** đọc số thật trong AI Studio
khi tạo key (tuần 10) và đặt `AI_PROJECT_DAILY_CAP`, `AI_PROJECT_PER_MINUTE_CAP` thấp hơn số đó.

- `rate_limited`: báo "đang bận, thử lại sau ít phút", **không trừ lượt**.
- `quota_exhausted`: đặt `blockedUntil` = lần đặt lại kế tiếp, mọi request sau đó trả lỗi ngay mà
  không gọi Google; báo giờ mở lại; không trừ lượt.
- Lỗi vận hành của provider (`rate_limited`, `quota_exhausted`, `timeout`, `unavailable`,
  `misconfigured`) xảy ra trước token đầu thì hoàn lượt (R16); đã phát token thì tính. `blocked` là một câu bị từ chối và **tính lượt**, để không thể
  dò nội dung cấm miễn phí. Bộ đếm trần project không bao giờ giảm
  ([chat-spec](../ai/chat-spec.md) mục 4–5).
- **Kill switch hai lớp:** biến môi trường `AI_CHAT_ENABLED` (tắt chat và các route AI của người học, trừ `status` và xem, xoá lịch sử) và trạng thái trong
  database do admin bật tắt không cần deploy.

### 6. Dữ liệu gửi ra ngoài, lưu trữ và log

- Gửi: câu hỏi của người dùng, vài lượt lịch sử trong cùng hội thoại, đoạn nội dung **đã xuất bản**,
  và tuỳ chức năng là câu làm sai hoặc số liệu học đã khử định danh. Không tên, email, id (Q391).
- Người dùng tự gõ nên không thể bảo đảm không lọt dữ liệu cá nhân. Giảm thiểu: chỉ tài khoản thử,
  cảnh báo ngay trong ô chat, backend che mẫu email và số điện thoại trên toàn bộ payload (kể cả lịch sử) trước khi chuyển đi. Đây là giảm
  thiểu, không phải bảo đảm.
- **Lịch sử chat giữ đến khi người học xoá** (Q391), không tự hết hạn; có trong export; bị xoá thật
  khi xoá tài khoản (khác dữ liệu học, vốn giữ lại sau ẩn danh).
- Log của backend và `rag-api` không chứa nội dung chat: chỉ id lượt, model, số token, độ trễ, mã lỗi.
- Khi chuyển paid: tắt log phía developer của Gemini API hoặc đặt thời hạn khớp chính sách bảo mật
  (<https://ai.google.dev/gemini-api/docs/logs-policy>); không tham gia Contributor Tier vì tier đó áp
  điều khoản dữ liệu của free.

### 7. Biến môi trường (đề xuất tên; không tạo hay sửa file `.env` trong task này)

| Biến | Nơi | Ý nghĩa |
| --- | --- | --- |
| `AI_CHAT_ENABLED` | backend | `true` mới mở chat (xem, xoá lịch sử luôn mở); mặc định `false` |
| `AI_RAG_URL`, `AI_RAG_SHARED_SECRET` | backend; secret cả hai | gọi nội bộ |
| `AI_VIDEO_MODEL` | `rag-api` | model của phụ đề nháp (mục 8); không đặt thì dùng `AI_CHAT_MODEL` |
| `AI_VIDEO_RESOLUTION` | `rag-api` | `low`, `medium` hoặc `high`: phụ đề nháp gửi cả khung hình; không đặt thì chỉ gửi tiếng |
| `VIDEO_SUBTITLE_DRAFT_ENABLED` | backend | `true` mới mở phụ đề nháp từ YouTube (mục 8); mặc định `false`, không phụ thuộc `AI_CHAT_ENABLED` |
| `AI_DAILY_TURNS` | backend | mặc định 10 (Q390) |
| `AI_PROJECT_DAILY_CAP`, `AI_PROJECT_PER_MINUTE_CAP` | backend | trần chung theo số đọc trong AI Studio |
| `AI_PROVIDER` | rag-api | `gemini` hoặc `fake` |
| `GEMINI_API_KEY` | rag-api | PO cấp ở tuần 10 |
| `AI_CHAT_MODEL`, `AI_EMBEDDING_MODEL`, `AI_EMBEDDING_DIMENSIONS` | rag-api | `gemini-3.5-flash-lite`, `gemini-embedding-2`, `768` |
| `GEMINI_API_KEY_FALLBACK` | rag-api | tuỳ chọn (Q571, mục 10): 1–3 key dự phòng cách nhau bằng dấu phẩy, thử lần lượt khi gặp 429 |
| `AI_FALLBACK_MODEL` | rag-api | tuỳ chọn (Q571, mục 10): model thử lại một lần khi model chính quá tải (503); không dùng cho embedding |
| `AI_CHAT_THINKING_LEVEL` | rag-api | tuỳ chọn: `minimal`, `low`, `medium`, `high`, `xhigh`; không đặt thì adapter không gửi mức suy luận (mặc định của model) |
| `AI_FAKE_SCRIPT_FILE` | rag-api | tuỳ chọn, chỉ khi `AI_PROVIDER=fake`: đường dẫn tuyệt đối tới file JSON kịch bản câu trả lời của provider giả |
| `AI_DATABASE_URL` | rag-api | PostgreSQL + pgvector riêng |
| `AI_RAG_PORT`, `AI_RAG_HOST` | rag-api | tuỳ chọn; mặc định `3300` và `127.0.0.1` (dịch vụ nội bộ) |
| `AI_RETRIEVAL_MIN_SCORE` | rag-api | tuỳ chọn, 0–1; mặc định `0.5`; truy xuất bỏ kết quả có điểm thấp hơn |

### 8. Mục đích thứ hai: phụ đề nháp cho video YouTube (M3.8d, Q561, 22/12/2026)

- **Ai dùng:** chỉ admin, trong màn soạn video. Người học không gọi được và không thấy, nên ràng buộc
  tuổi và danh sách tài khoản ở mục 1 không áp cho luồng này.
- **Gửi gì:** chỉ link của một video YouTube **công khai**, dựng lại từ id 11 ký tự, và một câu lệnh cố
  định. Không dữ liệu cá nhân, không id tài khoản. Điều khoản dữ liệu của free tier vì vậy chấp nhận được.
- **Nhận gì:** chữ Hán, pinyin, nghĩa Việt kèm mốc thời gian, chỉ để điền bảng nháp. Người vận hành sửa
  rồi gửi duyệt; duyệt và xuất bản không đổi. Hệ thống không tải video hay phụ đề của YouTube.
- **Cách gọi** (sửa ở M3.8e, 22/12/2026): Interactions API nhận link YouTube làm đầu vào `video`, chế độ
  `static`, trả JSON theo schema, có stream. Đọc 22/12/2026:
  <https://ai.google.dev/gemini-api/docs/video-understanding>,
  <https://ai.google.dev/gemini-api/docs/media-resolution>,
  <https://ai.google.dev/gemini-api/docs/audio>,
  <https://ai.google.dev/gemini-api/docs/structured-output>. Tính năng link YouTube đang ở bản preview;
  free tier tối đa 8 giờ video mỗi ngày; chỉ video công khai.
  - **Chỉ gửi tiếng** (`content_layers: ["audio"]`). Lượt đo thật của M3.8d gửi cả khung hình và model
    chép từ vựng chèn trên hình thay cho lời nói. Đặt `AI_VIDEO_RESOLUTION` thì gửi lại cả khung hình.
  - **Cắt đoạn 5 phút** (`start_offset`, `end_offset`), tối đa 4 đoạn cùng lúc, tối đa 60 phút. Đoạn bắt đầu
    sau cuối video bị Gemini trả `400`; đó là cách biết video hết ở đâu.
  - **Mốc `MM:SS`** đúng dạng tài liệu dùng, nên chỉ chính xác tới giây. Dòng bắt đầu ngoài đoạn bị loại.
  - Chép, pinyin và dịch trong một lượt mỗi đoạn, như ví dụ chép lời và dịch ở trang `audio`.
  - `gemini-transcribe-1` không dùng: tài liệu chỉ nêu đầu vào là file âm thanh, không nêu link YouTube.
- **Giới hạn:** cờ `VIDEO_SUBTITLE_DRAFT_ENABLED` mặc định tắt; 10 lượt/giờ/admin; 170 giây cho provider.
  Lượt này **không** tính vào `AI_PROJECT_DAILY_CAP`, `AI_PROJECT_PER_MINUTE_CAP` và không theo kill
  switch của chat, nhưng dùng chung key nên vẫn ăn vào hạn mức thật của project.
- **Log:** một dòng gồm kết quả, số lần gọi, số dòng, số dòng bị loại, thời gian và khi lỗi là `upstream=<HTTP>:<tên lỗi của
  provider>`; không link, không nội dung phụ đề.
- **Chưa xác minh với Gemini thật:** chỉ gửi tiếng và cắt đoạn có áp cho link YouTube không, và đoạn quá
  cuối video có trả `400` như tài liệu nói không (tài liệu chỉ minh hoạ bằng file tải lên); chất lượng sau
  M3.8e; mốc trong đoạn tính từ đầu đoạn hay từ đầu video (tài liệu không nói, adapter hiểu cả hai); mã
  lỗi khi video riêng tư hoặc không tồn tại (tài liệu không ghi; adapter coi `invalid_request`, `not_found`, `permission_denied` là
  `video_unsupported`, trừ khi lời lỗi nhắc tới key, model, project hay schema; đoán sai thì xem
  `upstream` trong log của `rag-api`).

### 9. Mục đích thứ ba: nghĩa tiếng Việt nháp cho từ điển (M1.2c, Q567, 22/12/2026)

- **Ai dùng:** chỉ người vận hành (TL), chạy lệnh `npm run content:draft:meanings` của backend. Không có
  route backend, người học và admin trên web không gọi được.
- **Gửi gì:** mỗi lượt tối đa 50 từ: chữ Hán, pinyin có dấu, nghĩa tiếng Anh công khai của CC-CEDICT (cắt
  ở 500 ký tự) và mã cấp HSK, kèm một câu lệnh cố định. Không dữ liệu người dùng, không id.
- **Nhận gì:** một nghĩa tiếng Việt ngắn và từ loại cho mỗi từ, JSON theo schema (`response_format`,
  `mime_type: application/json`, đọc 22/12/2026: <https://aistudio.google.com/docs/structured-output>).
  `rag-api` chỉ giữ dòng có `index` và `hanzi` khớp từ đã gửi, mỗi từ một dòng; backend kiểm lại bằng
  luật nghĩa của lô M1.2a. Dòng bị loại và từ thiếu được đếm, không thử bịa lại.
- **Sau đó:** lệnh ghi một file lô (`gemini-vi-YYYYMMDD-NN`, `DataSource` `GEMINI_VI_DRAFT_YYYYMMDD_NN`,
  ghi rõ là bản dịch máy) ở thư mục ngoài repo, `review.status = "pending"`, không ghi DB. Chỉ lô
  `approved` có người duyệt, ngày và hash khớp mới nạp được bằng `content:import:meanings`; gỡ cả lô bằng
  `--rollback`. Chưa duyệt thì không hiện cho người học.
- **Giới hạn:** một lần thử lại như phụ đề nháp (hạn mức theo phút chờ tối đa 30 giây trong `rag-api`;
  lệnh chờ thêm một lần tối đa 120 giây rồi dừng), 55 giây mỗi lần gọi, 120 giây cả hai lần. Không tính vào hạn
  mức chat, dùng chung key. Log của `rag-api` một dòng: kết quả, số lần gọi, số từ, số dòng giữ/loại/thiếu,
  token vào/ra, thời gian; không chữ Hán, không nghĩa. Lệnh in số token mỗi lượt và tổng.
- **Chưa xác minh với Gemini thật** (cần key): chất lượng nghĩa, số token thật, model có giữ đúng
  `index` và `hanzi` không.

### 10. Key và model dự phòng (Q571, 22/12/2026)

- **Bối cảnh:** các lần soạn nghĩa lỗi ngày 22/12 đều là `upstream=503:service_unavailable` (một lần là
  200 kèm lỗi `service_unavailable` trong stream): model quá tải, không phải hết hạn mức. Tài liệu lỗi
  (<https://aistudio.google.com/docs/api-errors>, đọc 22/12/2026) ghi 503 là "temporarily overloaded or
  down", 429 là hạn mức theo phút (`rate_limit_exceeded`) hoặc theo ngày (`quota_exceeded`).
- **Key dự phòng** (`GEMINI_API_KEY_FALLBACK`, 1–3 key, PO yêu cầu key 2 và key 3): gặp 429 hay hết hạn
  mức ngày, lần thử sau dùng key kế tiếp theo thứ tự, cùng model, không chờ `Retry-After` của key cũ; mỗi
  key một lần; hết key thì trả lỗi như cũ. Key vừa bị 429 xếp cuối trong 60 giây hoặc lâu hơn nếu
  `Retry-After` đòi, để lượt sau không thử nó trước (bộ nhớ trong tiến trình, mất khi khởi động lại).
  Hạn mức tính **theo project, không theo key** (<https://aistudio.google.com/docs/rate-limits>, đọc
  22/12/2026): key cùng project không thêm hạn mức.
- **Model dự phòng** (`AI_FALLBACK_MODEL`): gặp `unavailable` (503, `service_unavailable`, `overloaded`,
  lỗi stream mang mã đó, stream đứt) thì thử lại một lần bằng model này, cùng key. Phụ đề nháp cũng dùng
  model này thay `AI_VIDEO_MODEL`, nên model dự phòng phải nhận được link YouTube.
- **Embedding** chỉ đổi key, không đổi model: vector của model khác không so được với vector đã lưu.
- **Key sai** (`misconfigured`: 401, 403, key không hợp lệ) không chuyển sang key dự phòng, để lỗi cấu
  hình không bị che. Key dự phòng sai thì lỗi `misconfigured` được báo kèm `fallback=keyN`.
- **Chat** chỉ đổi key hay model khi chưa phát chữ nào cho người học, như retry cũ, để không ghép câu từ
  hai model.
- **Số lần thử:** không cấu hình dự phòng thì vẫn tối đa 2. Mỗi lần đổi key hoặc model là một lần thử
  thêm, không tính vào lần thử lại thường; tối đa 1 + số key dự phòng + 1 (5 khi có 3 key và model), vẫn
  trong timeout hiện có (chat 45 giây cả lượt, phụ đề 170 giây, nghĩa 55 giây mỗi lần và 120 giây cả
  lượt). `attempts` gửi về backend đếm mọi lần gọi, nên bộ đếm project của backend tính cả lần dự phòng.
- **Log:** thêm `fallback=none|key2|key3|key4|model|key2+model…` ở cuối dòng của chat, phụ đề nháp và
  soạn nghĩa: vị trí key, không bao giờ giá trị. Retrieval (embedding) không có dòng log riêng.
- **Dữ liệu:** cùng nội dung, cùng người nhận (Google); không thêm loại dữ liệu nào.
- **Điều khoản:** key dự phòng nên thuộc cùng chủ tài khoản. Tạo nhiều project chỉ để vượt hạn mức miễn
  phí có thể trái điều khoản của Google; PO tự chịu trách nhiệm chọn key (runbook mục 16).

## Phải kiểm lại trước bảo vệ

- [ ] Đọc lại chính sách sử dụng mới (hiệu lực 05/01/2027) và Additional Terms.
- [ ] Kiểm model còn được cung cấp và còn free tier.
- [ ] Đọc lại hạn mức thật trong AI Studio.
- [ ] Danh sách được phép chỉ còn tài khoản thử và demo của người lớn.

## Alternatives Considered

| Phương án | Vì sao không chọn lúc này |
| --- | --- |
| Nâng toàn app lên 18+ và dùng paid | Là một trong hai đường để mở cho người dùng thật; PO giữ 16+ cho đồ án |
| Provider khác cho phép 16–17 | Chưa nghiên cứu điều khoản; là đường còn lại, adapter giữ chỗ |
| Vertex AI | Theo Q393 có điều khoản tuổi tương tự |
| Mở cho mọi người học trên free tier | Vi phạm điều khoản tuổi và điều khoản dữ liệu cá nhân |
| Đưa RAG vào backend lõi, hoặc đưa dữ liệu người dùng vào `rag-api` | Trái `AGENTS.md` và ADR-008 §6; làm export và xoá tài khoản phải trải hai database |

## Consequences

- Demo hội đồng chạy trên tài khoản được cấp; không thể mời hội đồng tự đăng ký rồi dùng chat ngay.
- Thêm một danh sách quyền, một màn admin và các nhánh "ẩn hẳn" ở web và mobile.
- Mọi câu trả lời phụ thuộc hạn mức chưa biết; thiết kế chịu được việc hết hạn mức nhưng demo cần
  kịch bản dự phòng (câu trả lời đã lưu từ lần chạy thử, hoặc paid cho đúng ngày bảo vệ nếu PO duyệt).

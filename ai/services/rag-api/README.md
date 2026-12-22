# rag-api

Service nội bộ của chat AI (ADR-008 §6, ADR-010; đặc tả ở [chat-spec](../../../docs/ai/chat-spec.md)).
Nó giữ nội dung đã xuất bản trong PostgreSQL + pgvector riêng, truy xuất, dựng prompt, gọi provider và
trả luồng câu trả lời. Nó **không** đọc database lõi, không nhận `userId`, email, tên hay token của
người học, và không public ra ngoài: chỉ backend lõi gọi nó.

Vận hành (biến cấu hình, thứ tự khởi động, ingest, nạp lại sau khi gỡ xuất bản, kill switch): xem
[AI_CHAT_RUNBOOK](../../../docs/operations/AI_CHAT_RUNBOOK.md).

## Route

Mọi route trừ `GET /health` đòi header `x-internal-secret`; không nhận query string; body có khoá định
danh (`userId`, `email`, `name`, `token`) ở bất kỳ tầng nào bị trả `400 IDENTITY_FIELD_NOT_ALLOWED`.

| Route | Việc |
| --- | --- |
| `GET /health` | còn sống hay không, không kiểm phụ thuộc |
| `POST /internal/v1/retrieve` | truy xuất thuần (chat-spec §6.3) |
| `POST /internal/v1/chat` | một lượt chat, trả luồng sự kiện |
| `POST /internal/v1/video-subtitles/draft` | phụ đề nháp từ link YouTube cho admin (chat-spec §6.4) |
| `POST /internal/v1/word-meanings/draft` | nghĩa tiếng Việt nháp cho 1–50 từ, chỉ lệnh `content:draft:meanings` của người vận hành gọi (M1.2c, ADR-010 mục 9) |

## `POST /internal/v1/chat`

Body là `RagRequest` (chat-spec §6.2), kiểm theo danh sách cho phép ở **mọi tầng**: khoá lạ, sai kiểu
hoặc quá cỡ trả `400 { "error": { "code": "REQUEST_VALIDATION_FAILED" } }`, không lặp lại nội dung.

| Khoá | Giới hạn |
| --- | --- |
| `turnId` | 1–64 ký tự `A-Z a-z 0-9 -`; chỉ để nối log |
| `mode` | `assistant`, `roleplay`, `explain`, `coach` |
| `level` | `HSK1`…`HSK6`, `HSK7_9` |
| `message` | 1–1.400 **code point** (một cặp surrogate như emoji tính là một, giống `@Length` của gateway), không toàn khoảng trắng (1.000 của gateway × 7/5: che email có thể làm chuỗi dài ra) |
| `history` | tối đa 6 phần tử, đúng `{ role: 'user' \| 'model', text }`, `text` 1–2.000 đơn vị UTF-16 (xem "Cỡ body") |
| `scenario` | 1–280 code point; chỉ với `roleplay` |
| `question` | đúng các khoá của `RagQuestion`, JSON tối đa 6.000 ký tự; bắt buộc và chỉ với `explain` |
| `summary` | đúng hình dạng chat-spec §7 (tối đa 10 đề, 10 kỹ năng mỗi đề, 20 từ hay quên, 10 kỹ năng yếu, 10 hành động; `target.type` của hành động là `review`, `exam` hoặc `lesson`: backend hiện chỉ sinh `review`, hai giá trị kia dành cho bộ đánh giá và luật backend có thể thêm); bắt buộc và chỉ với `coach` |
| `extraSources` | tối đa 5 phần tử, đúng `{ key, title, text }`, `key` dạng `word:<số>` (≤ 32 ký tự), `title` 1–200, `text` 1–2.000 |

Trường của mode khác (ví dụ `summary` ngoài `coach`) là lỗi `400`, không bị lờ đi. Chỉ `message` và
`scenario` đếm theo code point; mọi giới hạn "ký tự" khác trong bảng là đơn vị UTF-16 (`String.length`).

**Cỡ body.** Bộ đọc JSON của Nest giữ giới hạn mặc định 100 kB (102.400 byte) và không được nâng; body
lớn hơn trả `413 { "error": { "code": "REQUEST_VALIDATION_FAILED" } }`. Body hợp lệ lớn nhất là lượt
`coach` kèm `extraSources` với mọi giới hạn ở mức cao nhất: 102.368 byte, dưới giới hạn 32 byte. Trong
đó giới hạn đếm theo đơn vị UTF-16 tốn nhiều nhất 3 byte mỗi đơn vị (6 lượt lịch sử: 36.000 byte), còn
`message` đếm theo code point nên tốn 4 byte mỗi code point (5.600 byte). Nâng bất kỳ giới hạn nào cũng
phải tính lại tổng này. Backend cắt mỗi lượt lịch sử còn 2.000 đơn vị UTF-16 trước khi gửi; lượt dài
hơn bị `400`. Phép tính không tính ký tự điều khiển và surrogate lẻ (JSON viết chúng thành 6 byte):
body như vậy có thể vượt và nhận `413`.

Trả lời luôn là `200 text/event-stream`, mỗi dòng `data: <json>` và một dòng trống:

- `{ "type": "delta", "text" }`: không bao giờ rỗng, không bao giờ chứa khối cấu trúc;
- rồi **đúng một** sự kiện cuối: `{ "type": "result", "sourceKeys", "refused", "actionIds", "attempts",
  "usage": { "inputTokens", "outputTokens" } }` hoặc `{ "type": "error", "code", "attempts",
  "retryAfterMs"? }`. `retryAfterMs`, khi có, luôn là số nguyên không âm (làm tròn lên).

Lỗi của provider (kể cả khi embed câu hỏi, kể cả trước chữ đầu tiên) là sự kiện `error` mang mã của
provider. Lỗi khác (database, lỗi lập trình) là `error` với mã `unavailable`; log chỉ ghi mã và tên lớp
lỗi. Backend ngắt kết nối thì lượt gọi provider bị huỷ và không ghi thêm gì.

### Truy xuất và ngân sách

- Chỉ `assistant` và `explain` truy xuất và được trích nguồn; `roleplay` và `coach` không truy vấn
  database và không có nguồn (`extraSources` gửi kèm cũng bị bỏ qua).
- **Không lọc theo cấp** (Q401): truy xuất tìm trong mọi nội dung đã ingest, kể cả dòng không có
  cấp; `level` của request chỉ đi vào prompt. Câu truy vấn là `message` (với `explain`:
  `message` + nội dung câu hỏi), cắt còn 1.000 đơn vị UTF-16 mà không cắt đôi một cặp surrogate,
  surrogate lẻ được thay bằng U+FFFD để chuỗi gửi đi embed luôn hợp lệ; lấy 5 nguồn.
- Danh sách nguồn đưa cho model: `extraSources` trước, rồi kết quả truy xuất, mỗi khoá một lần.
- **Giới hạn đã biết** (chat-spec §3.1): nội dung bị gỡ xuất bản sau lần ingest gần nhất vẫn được
  truy xuất và gửi cho provider cho tới lần ingest kế tiếp; bước lọc nguồn trích của backend chỉ bỏ
  chip nguồn, không bỏ nội dung.
- Ngân sách token (lịch sử / nguồn / đầu ra): `assistant` 1.200 / 1.200 / 560; `roleplay` 1.200 / – /
  260; `explain` 600 / 1.200 / 460; `coach` 600 / – / 560. Đầu ra (`maxOutputTokens`) là ước lượng của
  chat-spec §10 cộng 60 token cho khối cấu trúc, không vượt trần 600 của §4. Chưa có tokenizer nên đếm
  xấp xỉ: mỗi chữ CJK một token, bốn ký tự khác một token (M7.4c6 đo lại).
- Vượt ngân sách lịch sử thì bỏ lượt **cũ nhất** trước. Nguồn đầu tiên không vừa phần ngân sách còn lại
  thì giữ `key` và `title`, **cắt `text`** cho vừa (không cắt giữa một cặp surrogate), các nguồn sau nó
  bị bỏ; nên một lượt luôn còn ít nhất nguồn tốt nhất. Tin nhắn hiện tại, `question`, `summary`,
  `scenario` không bao giờ bị cắt ở đây.

### Prompt

Ở `src/chat/prompt.ts`, phiên bản `PROMPT_VERSION = 'c5.6'` (đổi câu chữ thì đổi phiên bản). Phần
`system` chỉ gồm hằng số, mã cấp và câu hằng về ngôn ngữ trả lời (`replyLanguage`). Mọi thứ người học gõ hoặc được truy xuất là **dữ liệu**: mỗi mẩu
nằm trong một khối `<data name="…">` chứa JSON một dòng với mọi `<` được viết thành `\u003c`, và các
dấu xuống dòng mà JSON để nguyên (U+0085, U+2028, U+2029) được viết thành `\u0085`, `\u2028`,
`\u2029`, nên nội dung không thể tự đóng khối hay tách khối thành nhiều dòng. Các lượt trước cũng được
bọc như vậy (khối `turn`).

### Khối cấu trúc cuối câu trả lời

Model được yêu cầu kết thúc bằng một dòng `<<<HSK_RESULT>>>` rồi một đối tượng JSON:

```json
{"sources":["word:101"],"refused":false,"actions":["a1"]}
```

`rag-api` tách khối này khỏi văn bản ngay trong lúc phát luồng (kể cả khi dòng đánh dấu bị cắt giữa
các mẩu), kiểm đúng ba khoá và kiểu của chúng, chỉ giữ khoá nguồn đã đưa cho model ở lượt này và
`actionIds` có trong `summary.suggestedActions` (ngoài `coach` luôn rỗng), bỏ trùng, giữ thứ tự. Khối
thiếu hoặc hỏng: không nguồn, không hành động, `refused = false`.

Hai quy tắc của bộ tách (`AnswerSplitter`):

- Luồng kết thúc khi mới có phần đầu của dòng đánh dấu (provider dừng ở `maxOutputTokens`, ví dụ
  `<<<HSK_RES`): phần đó bị bỏ, không gửi cho người học. Giới hạn đã biết: câu trả lời thật sự kết thúc
  bằng `<` cũng mất ký tự đó.
- Model mở hàng rào code (một dòng ` ``` ` hoặc ` ```json `) ngay trước dòng đánh dấu: dòng đó bị bỏ
  khỏi văn bản. Chỉ bỏ khi nó là hàng rào **mở** (số dòng hàng rào trước dòng đánh dấu là lẻ); ví dụ
  code đã đóng trong câu trả lời thì giữ nguyên, kể cả khi dòng đóng nằm ngay trước dòng đánh dấu.

### Log

Mỗi lượt một dòng: `turnId`, mode, phiên bản prompt, cấp, số lượt lịch sử giữ lại, số nguồn, độ dài
tin nhắn và câu trả lời, kết quả, số lần gọi provider, số token. Lượt có `result` ghi thêm
`block=valid|invalid|missing` (khối cấu trúc có và hợp lệ, hỏng, hay vắng) và `droppedSources=N`,
`droppedActions=N`: số khoá nguồn và id hành động model nêu mà lượt này không đưa (M7.4c6, trình đánh
giá đọc ba số này). Không bao giờ có nội dung.

## Provider giả

`AI_PROVIDER=fake` (chỉ khi `NODE_ENV` là `test` hoặc `development`) không gọi mạng. Mặc định nó trả
`fake: <tin nhắn>` kèm khối cấu trúc hợp lệ trích mọi nguồn có trong prompt và, ở `coach`, hành động
gợi ý đầu tiên, đủ để chạy thử cả đường đi. Trong test, gán `provider.script` để đặt câu trả lời, cách
cắt mẩu, lỗi trước hoặc sau chữ đầu tiên, số liệu usage; `provider.chatInputs` giữ mọi prompt đã nhận.

Để đặt kịch bản cho provider giả của **một tiến trình khác** (lượt chạy bộ đánh giá không cần key),
biến `AI_FAKE_SCRIPT_FILE` trỏ tới một file JSON `{ "<nguyên văn tin nhắn>": { text?, sources?,
refused?, actions?, block?: false, error? } }`, đọc lại ở mỗi lượt; trường vắng thì làm như mặc định.
Biến này được kiểm ở `src/config/env.ts` như mọi biến khác: phải là đường dẫn tuyệt đối và chỉ được
đặt khi `AI_PROVIDER=fake` (tức `NODE_ENV` là `test` hoặc `development`); đặt cùng `gemini` thì
service từ chối khởi động.

## Key và model dự phòng (Q571)

Cả hai tuỳ chọn; không đặt thì hành vi như trước.

- `GEMINI_API_KEY_FALLBACK`: 1 đến 3 key, cách nhau bằng dấu phẩy (`<key2>,<key3>`). Mỗi key phải là
  ký tự ASCII nhìn thấy được (không khoảng trắng), không trùng nhau, không trùng `GEMINI_API_KEY`; sai
  thì service từ chối khởi động và chỉ nêu tên biến. Gặp 429 (hạn mức theo phút hoặc theo ngày), lần thử
  sau dùng key kế tiếp, cùng model; mỗi key một lần. Key vừa bị 429 xếp cuối trong 60 giây (hoặc lâu hơn
  nếu `Retry-After` đòi), bộ nhớ trong tiến trình. Key sai (`misconfigured`) không chuyển sang key khác.
- `AI_FALLBACK_MODEL`: gặp 503 hay lỗi quá tải (kể cả lỗi trong stream), thử lại một lần bằng model
  này, cùng key. Áp cho chat, phụ đề nháp và soạn nghĩa; embedding không đổi model (vector khác model
  không so được với vector đã lưu), chỉ đổi key.

Chat chỉ đổi khi chưa phát chữ nào cho người học. Không có dự phòng thì vẫn tối đa 2 lần thử như cũ; có
dự phòng thì mỗi lần đổi key hoặc model thêm một lần thử, tối đa 1 + số key dự phòng + 1, vẫn trong các
timeout hiện có. Log ghi `fallback=none|key2|key3|key4|model|key2+model…` (vị trí key, không bao giờ là
key). Chi tiết: ADR-010 mục 10.

## Bộ đánh giá

64 câu và trình chạy ở [`eval/`](eval/README.md): `eval/prepare.sh` dựng database đánh giá từ nội dung
đã commit, `eval/run.sh` chạy cả bộ qua backend thật và `rag-api` thật (`npm run eval:run`),
`npm run eval:merge` gộp phiếu người chấm vào báo cáo. Mã ở `src/eval/`.

## Phụ đề nháp từ YouTube

`AI_VIDEO_MODEL` chọn model riêng (không đặt thì dùng `AI_CHAT_MODEL`). `AI_VIDEO_RESOLUTION`
(`low`, `medium`, `high`) gửi thêm khung hình; không đặt thì chỉ gửi tiếng, để model không chép chữ trên
hình. Lý do và nguồn tài liệu: ADR-010 mục 8.

Đo chất lượng với provider mà môi trường đang cấu hình (gọi Gemini thật, tốn hạn mức của key):

```bash
npm run eval:video-draft -- <url> [<url>...]
# trong container: node dist/scripts/eval-video-draft.js <url> [<url>...]
```

Mỗi video in một dòng JSON số liệu, rồi 8 dòng đầu, 4 dòng giữa, 4 dòng cuối dạng
`start-end hanzi | pinyin | nghĩa` (giây). Mã thoát 1 khi có video lỗi (`error`, `upstream`).

## Chạy test

```bash
npm run typecheck && npm run lint:check && npm run format:check
npx jest                       # test đơn vị, không cần database
npm run test:db                # *.db-spec.ts, cần PostgreSQL có pgvector
```

`test:db` đọc địa chỉ database từ biến `AI_TEST_DATABASE_URL`; tên database phải kết thúc bằng
`test`, `e2e`, `verify`, `disposable` hoặc `hardening`; mỗi file spec xoá rồi tạo lại database riêng
của nó (tên database gốc thêm hậu tố). Không test nào gọi Google, không test nào cần key. Tên các biến môi trường của service nằm ở
`src/config/env.ts`.

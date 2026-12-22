# Đặc tả chat AI (M7.4)

Trạng thái: 🟡 chờ review (M7.4a, 04/12/2026). Đã có code sau M7.4c5b (07/12/2026): gateway ở
backend (c3), ngữ cảnh câu sai và số liệu khử định danh (c4), route chat và prompt bốn chức năng ở
`rag-api` (c5a), truy xuất không lọc cấp (Q401), backend gửi `extraSources`, lọc lại nguồn trích
theo policy công khai và trả `label` (c5b). Chưa chạy với Gemini thật (M7.4c6); chưa có giao diện
(M7.4d).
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

**Ngoại lệ: trang Quyền riêng tư** (Q444). Mục "Trợ lý AI" trên `/privacy` hiện cho mọi người, kể cả
khách và tài khoản chưa được cấp, vì chính sách phải công khai trước khi cấp quyền. Câu đầu của mục
nói rõ chỉ tài khoản được cấp mới dùng được. Trang này tĩnh, không gọi `/ai/status`, không phải
`LegalDocumentVersion`.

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

**Giới hạn đã biết (Q402, PO 07/12/2026):** lời xin đổi cấp chỉ nằm trong lịch sử gửi kèm (6 tin
gần nhất, còn bị cắt theo ngân sách lịch sử), nên sau khoảng ba lượt hỏi đáp AI có thể quên nó;
người học xin lại. Không lưu cấp theo từng hội thoại. Xem lại sau M7.4c6.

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
  cảnh (`extraSources`, mục 6.2). Truy xuất là lai: khớp đúng trước, vector sau; `rag-api` xếp
  `extraSources` lên đầu. Chỉ ở lượt `assistant` và `explain`, và chỉ tra trong **tin nhắn hiện
  tại** của người học, không bao giờ trong lịch sử:
  - **Chữ Hán:** mỗi dãy chữ Hán liền nhau dài nhất được tra **nguyên dãy** với `Word.hanzi`, khớp
    đúng. "我喜欢你" chỉ khớp một từ viết đúng là 我喜欢你, không khớp 喜欢.
  - **Pinyin:** một từ chữ Latin chỉ được coi là pinyin khi **chắc chắn** là pinyin: có nguyên âm
    mang dấu ngang hoặc dấu móc (ā ē ī ō ū ǖ ǎ ě ǐ ǒ ǔ ǚ; dấu đó nằm trên phụ âm như "Škoda" thì
    không tính), hoặc viết bằng số thanh, mỗi âm tiết kết thúc bằng số 1–5, giữa các âm tiết được
    có **một** dấu nháy (`xi3huan1`, `xi1'an1`; hai dấu nháy liền nhau thì không phải pinyin). `ü`
    viết là `ü` hoặc `v` (`nü3`, `nv3`, `lv4`). Dấu hai chấm **luôn kết thúc một từ**: "vi du:ma3"
    cho đúng một ứng viên là `ma3`. Từ
    chỉ có dấu sắc, dấu huyền hoặc không dấu **không bao giờ** là pinyin vì trùng với tiếng Việt:
    "bà", "mà", "ba", "an ninh", "là" không cho kết quả nào. Từ viết bằng số thanh chỉ gồm **một
    chữ cái và một chữ số** ("A2", "a1", "e4", "ü4", "v4") **không** được coi là pinyin vì trùng tên cấp độ (TL
    chốt, M7.4c5b). Giới hạn đã biết: từ viết bằng số thanh có từ hai chữ cái trở lên vẫn được coi
    là pinyin dù không phải pinyin ("ipad3", "level5", một mẩu của mã hay email); **mỗi** mẩu chữ
    Latin có dạng pinyin ghi số thanh là một ứng viên ("user1@mail5.com" cho hai ứng viên) và
    thường không khớp từ nào. Từ pinyin được khớp theo đúng cách
    chuẩn hoá của tìm kiếm từ điển (khớp trọn từ theo khoá pinyin viết liền; thanh nào người học
    ghi thì phải khớp), tối đa 2 từ cho mỗi từ pinyin, theo thứ tự xếp hạng của tìm kiếm từ điển.
    Muốn gọi tên một từ nhiều âm tiết thì pinyin phải **viết liền** ("nǐhǎo", "ni3hao3"); viết
    cách ra ("ni3 hao3") thì mỗi âm tiết được tra riêng như một từ một âm tiết.
  - Chỉ lấy từ đạt `PUBLIC_WORD_WHERE` (policy của route chi tiết từ công khai) **và** có nghĩa
    tiếng Việt (cùng điều kiện về nghĩa với dòng từ của lệnh xuất). **Khác lệnh xuất, không có
    điều kiện về cấp:** lệnh xuất còn đòi từ thuộc một level đã xuất bản trong HSK1–HSK3,
    `extraSources` thì không. Tối đa **5** từ, theo thứ tự xuất hiện
    lần đầu trong tin nhắn, mỗi từ một lần. Một dãy chữ Hán có thể đưa vào tới 5 từ đồng tự (cùng
    chữ Hán, khác dòng `Word`); giới hạn 2 từ chỉ áp cho từ pinyin.
  - Giới hạn đã biết: chỉ **20 ứng viên đầu tiên** của tin nhắn được tra (mỗi dãy chữ Hán và mỗi từ
    pinyin là một ứng viên, tính cả ứng viên không khớp từ nào; ứng viên lặp lại chỉ tính một lần,
    nên 20 là 20 ứng viên **khác nhau**). Dán một đoạn văn có từ 20 vế chữ
    Hán trở lên rồi mới hỏi một từ thì từ đó không được tra.
  - `key` là `word:{id}`; `title` và `text` do **cùng một hàm** với dòng từ của lệnh xuất
    `content:export:ai` dựng, rồi cắt theo giới hạn của `rag-api` (200 / 2.000 ký tự).
  - Tối đa **2** lệnh Prisma thêm mỗi lượt (một `$queryRaw` tìm id, một `findMany` đọc nội dung;
    số câu SQL của `findMany` do Prisma quyết định); tin nhắn không có ứng viên nào thì 0 lệnh. Tra lỗi thì
    xử lý như mọi lỗi trước khi gọi `rag-api`: lượt được hoàn đúng một lần (mục 4).
- Nội dung gỡ xuất bản: gateway **lọc lại nguồn trích** theo policy công khai mỗi khi trả nguồn cho
  người học (mục 3.2); nguồn không còn công khai bị bỏ. Ingest lại sau mỗi đợt xuất bản **và mỗi
  đợt gỡ xuất bản**. Lệnh ingest **từ chối** file xuất có ít hơn một nửa số nguồn đang lưu trong
  bảng của `rag-api`, trừ khi chạy kèm `--confirm-shrink`; sau một đợt gỡ xuất bản lớn phải chạy
  ingest với cờ đó.
  **Giới hạn đã biết (M7.4c5b):** việc lọc lại chỉ bỏ *nguồn trích*, không bỏ *nội dung*. Bảng của
  `rag-api` giữ đúng những gì lần ingest gần nhất nạp vào (sau một lần ingest, bảng khớp đúng file
  xuất, không có gì ngoài nội dung công khai). Dòng bị gỡ xuất bản hoặc bị xoá sau lần ingest đó vẫn
  được truy xuất, vẫn gửi cho provider và có thể được diễn đạt lại cho người học, cho tới lần ingest
  kế tiếp; từ khi bỏ lọc cấp (Q401) điều này đúng với mọi dòng và mọi người học. Ingest hiện là
  **lệnh chạy tay**, chưa gắn vào thao tác xuất bản/gỡ và chưa có lịch, nên **độ trễ tối đa chưa có
  chặn trên**: bằng khoảng thời gian tới lần người vận hành chạy ingest. Gắn ingest vào job xuất
  bản/gỡ hoặc đặt lịch là việc còn lại trước khi có người dùng thật.
- Nguồn dữ liệu có giấy phép hạn chế (đề mẫu, giáo trình dùng tạm) **không ingest** cho tới khi PO
  xác nhận được phép.

### 3.2 Định dạng trích nguồn

```json
{ "type": "word", "label": "把 bǎ", "wordId": 123 }
{ "type": "grammar", "label": "Câu chữ 是", "code": "HSK1-G031" }
{ "type": "topic", "label": "也 và 都", "lessonId": 45, "topicId": 210 }
{ "type": "lesson", "label": "Chào hỏi và giới thiệu bản thân", "lessonId": 45 }
```

Server trả id, client tự dựng route: web `/learn/dictionary/{wordId}`, `/learn/lessons/{lessonId}`,
`/learn/lessons/{lessonId}/grammar` (cho `topic` ngữ pháp); mobile dùng màn tương ứng. `GrammarPoint`
trong schema không gắn bài hay topic nào, nên nguồn `grammar` chỉ hiện nhãn, không link. Nguồn chỉ được lấy từ danh sách đã truy xuất; model nêu nguồn
ngoài danh sách thì bị bỏ.

`label` là trường **bắt buộc**, tối đa 120 ký tự, do backend dựng:

| Loại | `label` |
| --- | --- |
| `word` | `<hanzi> <pinyin>`, pinyin có dấu thanh dựng từ `Word.pinyinTone` |
| `grammar` | tiêu đề của điểm ngữ pháp |
| `topic` | tiêu đề của topic (backend chưa có tên loại topic bằng tiếng Việt nên chưa có tiền tố `<tên loại>:`; thêm tiền tố là việc cần TL/PO quyết) |
| `lesson` | tiêu đề bài học |

- Database chỉ lưu id của nguồn (không migration); `label` được tính **lúc đọc**. **Một** hàm nhận
  danh sách id và trả danh sách đã lọc kèm `label`, dùng ở ba chỗ: (1) lúc trả lời, trước khi lưu
  và trước sự kiện `citations`; (2) lúc phát lại câu trả lời đã lưu theo `clientEventId`; (3) lúc
  đọc lịch sử, gộp theo trang (không truy vấn theo từng tin nhắn).
- Ở cả ba chỗ, nguồn không còn công khai hoặc không còn tồn tại bị **bỏ lặng lẽ**. Policy: từ theo
  `PUBLIC_WORD_WHERE`; ngữ pháp theo trạng thái của `PUBLIC_CONTENT_WHERE` và level đã xuất bản;
  topic theo `PUBLIC_TOPIC_WHERE` (gồm bài khoá bị ẩn theo `Course.keyTextVisible`) **và** bài cha
  đạt `buildAnyLessonReadyWhere`; bài học theo `buildAnyLessonReadyWhere`. Tối đa một truy vấn cho
  mỗi loại nguồn có mặt.
- `outOfCurriculum` được tính **sau** khi lọc (mục 6.2), lúc trả lời. Giới hạn đã biết: bản phát lại
  và lịch sử trả cờ `outOfCurriculum` đã lưu lúc trả lời, không tính lại khi nguồn bị gỡ về sau (tin
  nhắn không lưu mode của lượt), nên một câu trả lời cũ có thể không còn nguồn mà cờ vẫn `false`.
- File xuất dữ liệu cá nhân (`aiChat`) trả id của nguồn **như đã lưu lúc trả lời**, không có
  `label` và không lọc lại theo policy công khai.
- "Nguồn ngoài danh sách bị bỏ" là việc của `rag-api` (mục 6.2).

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
  **TL chốt (M7.4c5b):** lần gọi embedding câu hỏi **không** được cộng vào bộ đếm project của chat
  (`attempts` của `result` chỉ đếm model chat). Ở M7.4c6, trần project mỗi ngày được đặt không cao
  hơn số nhỏ hơn trong hai hạn mức ngày (model chat, model embedding), vì mỗi lượt
  `assistant`/`explain` gọi embedding đúng một lần.
- Lỗi bất ngờ của backend sau khi giữ chỗ và trước khi gọi `rag-api` (đọc cấp, lịch sử, số liệu, ghi
  mốc `ragCalledAt`): lượt được hoàn ngay, đúng một lần, người học nhận lỗi thường; gửi lại cùng
  `clientEventId` thì giữ chỗ lại, không nhận `409 AI_TURN_IN_PROGRESS`.
- **Giới hạn đã biết (TL, M7.4c6: giữ nguyên):** lỗi của backend khi lọc nguồn trích lúc trả lời (mục 3.2, một
  lần đọc database), tức sau khi chữ đã phát: lượt **được
  tính**, phần chữ đã phát được giữ dưới dạng câu trả lời dở (`incomplete`), không có sự kiện
  `citations` hay `done`, người học nhận `error` `AI_PROVIDER_BUSY` với `refunded: false` (JSON:
  `incomplete: true` kèm `error`). Gửi lại cùng `clientEventId` thì phát lại đúng bản dở đó (chữ đã
  lưu rồi `error`), không gọi lại `rag-api`, không có nguồn trích: câu trả lời dù provider đã trả
  trọn vẹn vẫn không bao giờ thành câu hoàn chỉnh và nguồn của nó không được lưu.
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
| `GET` | `/api/v1/ai/conversations` | phân trang cursor; mỗi hội thoại kèm `title`, `preview` (M7.4c6) |
| `GET` | `/api/v1/ai/conversations/:id/messages` | phân trang cursor; `order=asc\|desc` (M7.4c6) |
| `DELETE` | `/api/v1/ai/conversations/:id`, `/api/v1/ai/conversations` | xoá thật, idempotent |
| `POST` | `/api/v1/ai/messages/:id/feedback` | `{ rating: helpful \| unclear \| report, reason?, note? ≤ 500 }`; một phản hồi mỗi tin, gửi lại thì thay; tin không phải câu trả lời của model thuộc người gọi thì `404 NOT_FOUND` |
| `PUT` | `/api/v1/ai/settings` | `{ tutorEnabled }` |
| `GET`, `PUT` | `/api/v1/admin/users/:id/ai-access` | cấp, thu hồi |
| `GET` | `/api/v1/admin/ai/feedback` | lọc theo `rating`, cursor; hiện hỏi–đáp, không hiện email (Q392) |
| `GET`, `PUT` | `/api/v1/admin/ai/runtime` | kill switch: `GET` đọc trạng thái (chưa có dòng thì `enabled: true`, ba field còn lại `null`; không ghi `AuditLog`), `PUT` bật tắt (M7.4d1) |

Lịch sử cho màn danh sách và màn hội thoại (M7.4c6):

- Mỗi hội thoại trong danh sách có `title` (tin đầu tiên của người học, một dòng, tối đa 80 ký tự) và
  `preview` (phần đầu câu trả lời đầu tiên của model, kể cả câu bị từ chối hoặc dở, một dòng, tối đa
  120 ký tự; "ký tự" ở đây là đơn vị UTF-16, một emoji ngoài BMP tính 2); cả hai là `null` khi chưa
  có tin như vậy, luôn có trong phản hồi; trong OpenAPI là tuỳ chọn cho tới khi contract của mobile
  khai báo. Client không cần gọi thêm route tin nhắn cho
  từng dòng.
- Route tin nhắn nhận `order=asc|desc`, mặc định `asc` (cũ nhất trước). `desc` trả tin mới nhất
  trước, để mở lại hội thoại chỉ cần đọc trang đầu. `cursor` là `id` của tin cuối trang trước, đúng ở
  cả hai chiều: tin mới đến giữa hai trang không làm lặp hay sót tin nào.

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
- Hỏi tiếp về một câu sai: client gửi lại **đúng `context` đó** ở lượt sau của cùng hội thoại
  `assistant`. Backend đọc lại câu ở mỗi lượt có `context` (`mode = explain`, có `question`); lượt
  không kèm `context` là lượt `assistant` thường, không có `question`, chỉ còn lịch sử hội thoại.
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

- `level` (Q398, PO 07/12/2026; thay luật "bài chưa xong đầu tiên" của M7.4c4): cấp của bài người học
  **vừa học gần nhất** trong khoá hiện tại (`CourseEnrollment.isCurrent`, không có thì khoá mặc định),
  tức bài có `Progress.lastActivityAt` mới nhất; trạng thái `learning` hay `done` và thứ tự bài trên
  lộ trình không còn được xét. Học lại một bài HSK1 sau bài HSK3 thì là `HSK1`. Cấp của bài là mã
  `Level` của bài, hoặc với khoá giáo trình là `gradeNumber` n của unit → `HSKn` (7–9 → `HSK7_9`).
  Chưa có hoạt động ở bài nào của khoá (tiến độ ở khoá khác không tính), hoặc bài gần nhất không có
  cấp, thì lần lượt: cấp đề xuất của bài placement hoàn thành gần nhất, cấp mục tiêu của goal đang
  hoạt động, `HSK1`. Giá trị hợp lệ: `HSK1`…`HSK6`, `HSK7_9`. Hai bài có cùng `lastActivityAt` thì
  dòng `Progress` có id lớn hơn thắng (TL).
- `key` của nguồn: `word:{id}`, `grammar:{code}`, `topic:{lessonId}:{topicId}`, `lesson:{id}`.
- Model được yêu cầu kết thúc bằng một khối có cấu trúc (nguồn đã dùng, có từ chối không, hành động
  chọn); `rag-api` tách khối đó khỏi văn bản, kiểm schema, bỏ khoá không nằm trong danh sách đã đưa.
  Khối hỏng thì coi như không có nguồn.
- Backend: `outOfCurriculum` = `mode = assistant`, không từ chối và không còn nguồn công khai nào sau
  khi lọc (mục 3.2); `nextActions` = các `suggestedActions` có id nằm trong `actionIds`.
- `extraSources` (mục 3.1) đi qua `buildRagRequest`, điểm cho phép duy nhất: chỉ `key`, `title`,
  `text` rời backend. Chữ từ điển là nội dung đã xuất bản nên không chạy qua bước che dữ liệu cá
  nhân.
- **Che email và số điện thoại ở đúng một điểm trong backend, trên toàn bộ payload gửi đi** (tin
  nhắn, lịch sử, `scenario`, `question`).
- Backend **không gửi `question.passage`** lấy từ `content` của nhóm câu (M7.4c5): web và mobile
  chưa hiển thị `content` của nhóm, nên không khoá nào trong đó là chữ người học đã thấy. Chỉ gửi
  lại khi `content` có schema và có màn hiển thị nó. Các chữ của chính câu hỏi (tiêu đề, hướng dẫn,
  nội dung, lựa chọn, đáp án, lời giải) không đổi.
- `question` dài tối đa 6.000 ký tự JSON. Nếu câu, `type`, `skill`, hai đáp án và `options` cộng lại
  đã vượt giới hạn thì bỏ hẳn `options` trước; sau đó cắt lần lượt `passage` (nếu có), lời giải, rồi
  các hướng dẫn và tiêu đề. Nội dung câu và hai đáp án không bao giờ bị cắt: riêng chúng đã vượt
  giới hạn thì gateway trả `422 AI_CONTEXT_NOT_ALLOWED` trước khi giữ chỗ.

#### Phía `rag-api` (M7.4c5; chi tiết ở [README](../../ai/services/rag-api/README.md))

Body được kiểm theo danh sách cho phép ở mọi tầng; khoá lạ, sai kiểu hoặc quá cỡ trả `400`, không lặp
lại nội dung. Giới hạn rộng hơn gateway 7/5 vì che email có thể làm chuỗi dài ra (`a@b.c` → `[email]`).

| Khoá | Giới hạn |
| --- | --- |
| `turnId` | 1–64 ký tự `A-Z a-z 0-9 -` |
| `mode`, `level` | bốn mode trên; `HSK1`…`HSK6`, `HSK7_9` |
| `message` | 1–1.400 code point (như `@Length` của gateway: một cặp surrogate tính là một ký tự), không toàn khoảng trắng |
| `history` | tối đa 6 phần tử `{ role, text }`, `text` 1–2.000 đơn vị UTF-16 (backend cắt mỗi lượt còn 2.000 ký tự đầu sau khi che, để body lớn nhất hợp lệ vẫn dưới giới hạn 100 kB của `rag-api`; phép tính không gồm ký tự điều khiển và surrogate lẻ, JSON viết chúng thành 6 byte nên body toàn ký tự như vậy có thể nhận `413`) |
| `scenario` | 1–280 code point; chỉ với `roleplay` |
| `question` | đúng các khoá của bản chụp câu, JSON tối đa 6.000 ký tự; bắt buộc và chỉ với `explain` |
| `summary` | đúng hình dạng mục 7; bắt buộc và chỉ với `coach` |
| `extraSources` | tối đa 5 phần tử `{ key, title, text }`, `key` dạng `word:<số>`, `title` 1–200, `text` 1–2.000 |

Trường của mode khác (ví dụ `summary` ngoài `coach`) là lỗi `400`, không bị lờ đi.

- **Trả lời** luôn là `200 text/event-stream`: các `delta` (không bao giờ rỗng), rồi **đúng một**
  `result` hoặc `error`. Lỗi của provider, kể cả trước chữ đầu tiên, là sự kiện `error` mang mã của
  provider chứ không phải mã HTTP; lỗi khác (database, lỗi lập trình) là `error` mã `unavailable`.
- `retryAfterMs` của `error` luôn là số nguyên không âm (làm tròn lên): `parseRagEvent` của backend bỏ
  giá trị lẻ.
- `attempts` của `result` chỉ đếm số lần gọi model chat; lần gọi embedding câu hỏi không được đếm.
  Lỗi provider ở bước embedding được chuyển tiếp nguyên sự kiện `error`, với `attempts` của lần gọi đó.
- **Khối cấu trúc:** một dòng `<<<HSK_RESULT>>>` rồi một đối tượng JSON
  `{"sources":[],"refused":false,"actions":[]}`. `rag-api` cắt khối khỏi văn bản ngay khi phát
  luồng, kể cả khi dòng đánh dấu bị chia giữa hai mẩu. Schema chặt: đúng ba khoá, đúng kiểu. Chỉ giữ
  khoá nguồn đã đưa cho model ở lượt này và id có trong `summary.suggestedActions`. Khối thiếu hoặc
  hỏng: không nguồn, không hành động, `refused = false`. Phần đầu dòng đánh dấu còn dở khi luồng kết
  thúc không tới người học; một dòng mở code fence dạng ` ``` ` hoặc ` ```<chữ> ` đứng ngay trước
  dòng đánh dấu đầy đủ cũng bị bỏ. Giới hạn đã biết: câu trả lời thật sự kết thúc bằng `<` mất ký tự
  đó; fence viết kiểu khác (`~~~`, bốn dấu, trong trích dẫn, hoặc nhãn có ký tự ngoài chữ, số, `_`)
  hoặc fence đứng trước một dòng đánh dấu còn dở thì vẫn tới người học (chỉ là một dòng thừa, khối
  và dòng đánh dấu không bao giờ lọt).
- **Truy xuất** chỉ ở `assistant` và `explain`; `roleplay` và `coach` không truy vấn và không có
  nguồn. **Không lọc theo cấp** (Q401, PO 07/12/2026): tìm trong toàn bộ nội dung đã ingest, kể cả
  dòng không có cấp; `level` chỉ nằm trong prompt để AI chọn từ ngữ và ví dụ. Câu truy vấn là
  `message` (với `explain`: `message` + nội dung câu), cắt còn 1.000 ký tự; lấy 5 nguồn. Danh sách
  đưa cho model: `extraSources` trước, rồi kết quả truy xuất, mỗi khoá một lần. Ngân sách ở mục 10.
  Câu truy vấn được đưa về Unicode hợp lệ (không surrogate lẻ) trước khi embedding.
- **Prompt:** phần `system` chỉ gồm hằng số, mã cấp và một trong hai câu hằng về ngôn ngữ trả lời (Việt hoặc Trung,
  `rag-api` suy từ chữ viết của tin nhắn). Mọi thứ khác (tin nhắn, lượt trước, `scenario`,
  `question`, `summary`, nguồn) nằm trong khối dữ liệu `<data name="…">` chứa JSON một dòng đã thoát
  ký tự `<`, nên nội dung không tự đóng khối được. Khối dữ liệu cũng thoát U+0085, U+2028 và U+2029.
- **Log:** mỗi lượt một dòng có `turnId`, phiên bản prompt, mode, cấp, các số đếm và độ dài; không bao
  giờ có nội dung.

| HTTP | `error.code` | Khi nào |
| --- | --- | --- |
| 400 | `REQUEST_VALIDATION_FAILED` | body sai, JSON hỏng, trường của mode khác |
| 400 | `IDENTITY_FIELD_NOT_ALLOWED` | body có khoá định danh hoặc request có query string |
| 401 | `INTERNAL_SECRET_REQUIRED` | thiếu hoặc sai secret |
| 413 | `REQUEST_VALIDATION_FAILED` | body quá lớn |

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

### 6.4 `POST /internal/v1/video-subtitles/draft` (`rag-api`, M3.8d, M3.8e)

Không thuộc chat: phụ đề nháp cho màn soạn video của admin (ADR-010 mục 8, api.md A.8c). Cùng lớp bảo vệ
như 6.3. Body đúng một khoá `{ "youtubeUrl": "https://www.youtube.com/watch?v=<id 11 ký tự>" }`; dạng link
khác bị từ chối vì backend luôn dựng lại link từ id.

Trả `200 { "lines": [{ "startMs", "endMs", "hanzi", "pinyin", "meaningVi" }] }` (`pinyin`, `meaningVi` rỗng
là `null`; có thể không có dòng nào). Dòng bắt đầu ngoài video bị loại, dòng cuối bị cắt ở cuối video
(M3.8e). Backend kiểm luật dòng.

| HTTP | `error.code` | Khi nào |
| --- | --- | --- |
| 400 | `REQUEST_VALIDATION_FAILED`, `IDENTITY_FIELD_NOT_ALLOWED` | như 6.3 |
| 401 | `INTERNAL_SECRET_REQUIRED` | thiếu hoặc sai secret |
| 422 | `PROVIDER_VIDEO_UNSUPPORTED` | video riêng tư, không còn, bị chặn hoặc quá dài |
| 503 | `PROVIDER_<MÃ>` | các mã còn lại của ADR-010 mục 4; kèm `retryAfterMs` nếu provider cho biết |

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
- `currentLevel` là `level` của mục 6.2 (cấp của bài vừa học gần nhất trong khoá hiện tại; chưa học
  bài nào của khoá thì placement, goal, `HSK1`; Q398, PO 07/12/2026);
  `targetLevel` là cấp mục tiêu của goal đang hoạt động, `null` khi chưa có goal.
- Ngưỡng (Q399, PO 07/12/2026; chỉnh sau khi chạy bộ đánh giá với Gemini thật, M7.4c6):
  - `exams`: **3** lượt thi đã kết thúc và đã chấm gần nhất. Lượt mà đề không thuộc `HSK1`…`HSK6`,
    `HSK7_9` bị bỏ, nên có thể ít hơn 3. Kỹ năng không có điểm tối đa bị bỏ; `score` là phần trăm,
    làm tròn.
  - `weakSkills`: kỹ năng có tổng điểm trên các lượt thi đó **dưới 60%** (phần trăm đã làm tròn; đúng
    60 không tính), yếu nhất đứng trước.
  - `frequentLapses`: tối đa **5** từ có thẻ ôn đã quên **từ 2 lần** trở lên, quên nhiều nhất đứng
    trước.
  - `suggestedActions`: luật duy nhất là `Ôn N thẻ đến hạn` (`id: "a1"`, `target.type: "review"`) với
    N = `review.dueToday`, chỉ khi N > 0; N = 0 thì danh sách rỗng.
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

**Cần thêm vào [privacy-v1.0](../legal/privacy-v1.0.md)** (làm ở M2.1f; đã nhập nguyên văn 12 câu Q444 vào mục "Trợ lý AI" của văn bản, GĐ4-CLOSE; PO duyệt; không đổi mục độ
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

**`rag-api` áp ngân sách sau (M7.4c5), tính bằng token:**

| Mode | Lịch sử | Nguồn truy xuất | Ra tối đa |
| --- | --- | --- | --- |
| `assistant` | 1.200 | 1.200 | 560 |
| `roleplay` | 1.200 | – | 260 |
| `explain` | 600 | 1.200 | 460 |
| `coach` | 600 | – | 560 |

- "Ra tối đa" (`maxOutputTokens`) = cột "Ra" ở bảng trên + 60 token cho khối cấu trúc, không bao giờ
  vượt trần 600 của mục 4.
- Chưa có tokenizer nên đếm xấp xỉ: mỗi chữ CJK một token, bốn ký tự khác một token (M7.4c6 đo lại).
- Lịch sử vượt ngân sách: bỏ lượt **cũ nhất** trước.
- Nguồn: nguồn nào không vừa phần ngân sách còn lại thì **phần chữ** của nó bị cắt cho vừa (giữ `key`
  và `title`) và các nguồn sau nó bị bỏ; một lượt vì thế luôn giữ ít nhất nguồn tốt nhất, trừ khi
  ngân sách bằng 0.
- Tin nhắn hiện tại, `question`, `summary` và `scenario` **không bao giờ bị `rag-api` cắt** (backend
  đã giới hạn chúng). `question` tới 6.000 ký tự JSON nên một lượt `explain` có thể vượt ước tính
  "Vào" ở bảng trên.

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

Việc vận hành (khởi động, ingest, nạp lại sau khi gỡ xuất bản theo Q405, cấp quyền, kill switch, hết
hạn mức, đổi key) nằm ở [AI_CHAT_RUNBOOK](../operations/AI_CHAT_RUNBOOK.md); mục "Chưa có" của file đó
liệt kê phần vận hành còn thiếu.

- Hạn mức RPM, TPM, RPD free tier của model chat và embedding.
- Chất lượng `gemini-3.5-flash-lite` và `gemini-embedding-2` với tiếng Việt, tiếng Trung.
- Điều khoản tuổi của Vertex AI và của provider khác.
- Giá paid (một lượt tra).
- Thời hạn Google giữ dữ liệu free tier cho mục đích cải thiện sản phẩm.
- Đọc luồng SSE trên Expo/React Native.
- Ý kiến pháp lý về việc chạy tính năng ẩn trong app 16+ và về câu "không phải tiêu dùng cá nhân".
- Kiểm ở M7.4c6, khi chạy với Gemini thật (cập nhật 08/12/2026 theo tài liệu, **chưa gọi API**):
  1. Cấu hình suy luận (thinking): **tài liệu đã trả lời, còn phải đo.** Adapter gửi
     `generation_config.thinking_level` khi đặt biến `AI_CHAT_THINKING_LEVEL`; không đặt thì không
     gửi gì, vì mặc định của `gemini-3.5-flash-lite` theo tài liệu đã là `minimal`. Lượt chạy thật
     phải đọc `total_thought_tokens` và trạng thái `incomplete` với `max_output_tokens` 260–560.
  2. Phần `system` dài khoảng 3.300 ký tự, so với ước tính 600 token ở mục 10: **cần chạy thật**
     (đếm bằng cách ở mục "Đếm token" bên dưới).
  3. Các lượt trước của model được gửi trong khối `<data name="turn">`, trong khi prompt cấm model
     tự viết khối `<data>`: **cần chạy thật**, tài liệu không nói gì.
  4. Model có thật sự kết thúc bằng khối `<<<HSK_RESULT>>>` hay không: **cần chạy thật**.

**Suy luận trong Interactions API** (đọc 08/12/2026; `ai.google.dev/gemini-api/docs/…` nay chuyển
hướng sang `aistudio.google.com/docs/…`; câu trích lấy qua công cụ tải trang, chưa so từng ký tự):

- Trường: `generation_config.thinking_level`
  (<https://ai.google.dev/gemini-api/docs/thinking>, mục "Controlling thinking"; ví dụ REST:
  `"generation_config": { "thinking_level": "low" }`). Tham chiếu API
  (<https://ai.google.dev/api/interactions-api>) ghi kiểu `ThinkingLevel` với các giá trị `minimal`,
  `low`, `medium`, `high`, `xhigh`: "The level of thought tokens that the model should generate."
  Trang này không nhắc `thinking_budget`.
- `gemini-3.5-flash-lite` **có** trong bảng model của trang thinking: "Default Thinking" là
  "On (minimal)", "Levels Supported" là "minimal, low, medium, high". Model này cũng có trong bảng
  model của trang Interactions (<https://ai.google.dev/gemini-api/docs/interactions>).
- `minimal`: "Near-off thinking, lowest latency"; không được hỗ trợ trên các model Gemini 4 và
  `gemini-3.8-flash`. Trang không nêu cách tắt hẳn suy luận cho model đã chọn.
- Token suy luận **tính vào** `max_output_tokens`: "sets the maximum number of tokens a response can
  generate, including thought tokens." Chạm trần khi đang suy luận thì trạng thái là `incomplete`
  ("The interaction is completed, but contains incomplete results (e.g. hitting max_tokens)."), câu
  trả lời có thể cụt hoặc rỗng và token suy luận vẫn bị tính tiền ("response pricing is the sum of
  output tokens and thinking tokens."). Tài liệu khuyên: "lower `thinking_level` (`low` or
  `medium`) instead of setting a small `max_output_tokens`."
- Tài liệu **không nói**: gửi một mức model không hỗ trợ thì provider trả gì (adapter chỉ kiểm giá
  trị thuộc năm mức trên, không kiểm theo model); `minimal` thực tế tốn bao nhiêu token suy luận.

**Đếm token cho pha 2** (đọc 08/12/2026, <https://ai.google.dev/gemini-api/docs/tokens>,
<https://ai.google.dev/api/tokens>):

- Có `models.countTokens`: "POST /v1beta/models/{model}:countTokens", "Runs a model's tokenizer on
  input `Content` and returns the token count." Ví dụ REST của tài liệu:

  ```sh
  curl -X POST "https://generativelanguage.googleapis.com/v1beta/models/<model>:countTokens" \
    -H "x-goog-api-key: $GEMINI_API_KEY" \
    -H "Content-Type: application/json" \
    -H "Api-Revision: 2026-05-20" \
    -d '{"contents": [{"parts": [{"text": "The quick brown fox."}]}]}'
  ```

- Thân yêu cầu dùng `contents` của `generateContent`, **không** nhận `input` hay
  `system_instruction` của Interactions API; tham chiếu Interactions chỉ có tạo, huỷ, lấy, xoá. Với
  system instruction, tài liệu chỉ hướng dẫn gọi `interactions.create` rồi đọc
  `usage.total_input_tokens`, tức là tốn một lượt sinh.
- **Không tìm thấy** câu nào nói `countTokens` miễn phí hay không tính vào RPM/TPM/RPD (trang tokens,
  trang tham chiếu, <https://ai.google.dev/gemini-api/docs/rate-limits>); tên trường kết quả trong
  phản hồi REST cũng không có trong phần đã đọc (SDK ghi `total_tokens` / `totalTokens`).
- Cách dùng ở pha 2: đếm phần `system` và một transcript mẫu bằng `countTokens`, mỗi thứ là một
  phần `text` trong `contents` (số gần đúng: không gồm phần bọc của Interactions); coi mỗi lần đếm
  là **một request** trong hạn mức cho tới khi AI Studio cho thấy khác; số chính thức lấy từ
  `usage.total_input_tokens`, `total_output_tokens`, `total_thought_tokens` của chính các lượt
  trong bộ đánh giá, không chạy lượt riêng chỉ để đếm.

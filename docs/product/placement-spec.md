# Đặc tả bài xếp trình độ (placement) — M2.3a Pha 1

Trạng thái: 🟡 chờ review (TL) và chờ PO trả lời mục 7. Chưa có code. Đặc tả này thay
dòng dự kiến `POST /onboarding/placements`, `/onboarding/placements/:id/complete` ở
`docs/api/api.md` (bảng route dự kiến): theo R1, server tự kết thúc bài, nên không có route
`complete` do client gọi.

Nguồn: `docs/PLAN.md` M2.3, M2.3a, M2.3b, mục 5.1 R1/R2, quyết định mở #13;
`docs/product/learner-ui-decisions.md` Q8, Q87; `docs/api/api.md` A.6, A.9b–A.9d;
`backend/prisma/schema.prisma` (`PlacementAttempt`, `LearningPlan`, `UserGoal`, `Level`,
`Question`); `docs/process/content-pipeline.md` §10; mockup (gitignored)
`docs/ui_reference/mobile/onboarding-placement-choice.html`, `onboarding-placement-confirm.html`,
`placement-test.html`, `placement-result.html` và `web/placement-choice.html`,
`web/placement-test.html`, `web/placement-result.html`.

Ghi chú về schema: repo **không có** model `QuestionRevision`. Câu có `version` và
`contentHash` ngay trên `Question`; đặc tả dùng hai trường này để đóng băng câu đã hỏi.

## 0. Giả định (TL/PO sửa nếu sai)

1. Placement đo theo thang **HSK 3.0** (`Level.curriculumVersion = HSK_3_0`, `HSK1`…`HSK6`,
   `HSK7_9` band 7/8/9). Nó không đo cấp sách giáo trình HSK 2.0.
2. Kết quả chỉ là **gợi ý**: không đổi `UserGoal`, `LearningPlan` hay enrollment khi chưa có
   thao tác xác nhận của người học (R1, #13 đề xuất "luôn xác nhận").
3. Ngân hàng chỉ dùng câu đã `published` qua CMS. Câu HSK 3.0 của M4.6b nạp vào ở trạng thái
   `draft` (content-pipeline §10), nên phải được duyệt và xuất bản trước khi placement dùng được.
4. Chưa có câu Nghe (Q369), nên bài chỉ gồm Đọc và Viết tự chấm.
5. Tính năng đi sau feature flag `PLACEMENT_ENABLED` (mặc định tắt). Flag tắt → các route
   placement trả `404`, onboarding giữ đúng luồng Q8 hiện tại.

## 1. Luồng người dùng

### 1.1 Lối vào

| Lối vào | Điều kiện | Màn |
| --- | --- | --- |
| Onboarding bước 3/4 "Bạn muốn bắt đầu thế nào?" | flag bật, khoá loại `topic` (mục 1.3) | `onboarding-placement-choice` → `onboarding-placement-confirm` (4/4) → `placement-test` |
| Hồ sơ / Cài đặt tài khoản: "Làm bài xếp trình độ" | flag bật, đã đăng nhập | vào thẳng `placement-test` (bỏ 2 màn chọn) |
| Màn kết quả: "Làm lại" | đã có bài `completed` | tạo bài mới (mục 1.4) |

Màn chọn có hai thẻ: "Làm bài xếp trình độ (~15 phút · 20 câu)" và "Bắt đầu từ HSK 1". Chọn
"Bắt đầu từ HSK 1" giữ đúng luồng hiện tại: mục tiêu → tạo lộ trình → `/learn` (Q8).

### 1.2 "Làm sau" và thoát giữa chừng

- **Làm sau** (R2): người học bỏ qua placement, onboarding đi tiếp như chọn "Bắt đầu từ HSK 1".
  Không tạo `PlacementAttempt`. Lối vào ở Hồ sơ vẫn còn. `GET /onboarding/status` vẫn trả
  `hasCompletedPlacement: false`; `nextStep` **không** thêm giá trị mới, để placement không chặn
  onboarding.
- **Thoát giữa bài:** hộp thoại của mockup ghi "Kết quả các câu đã làm sẽ không được lưu". Client
  gọi `POST …/abandon`, bài chuyển `abandoned`. Câu đã trả lời vẫn nằm trong `detailSnapshot`
  để thống kê nội bộ, nhưng không bao giờ hiện thành kết quả.
- **Đóng tab hoặc mất mạng** (không bấm Thoát): bài vẫn `in_progress`. Lần vào sau, `POST
  /onboarding/placements` trả lại chính bài đó và câu đang chờ trả lời (resume). Bài
  `in_progress` quá 24 giờ kể từ `startedAt` bị coi là bỏ: lần gọi kế tiếp chuyển nó sang
  `abandoned` rồi tạo bài mới (abandon lười, giống timeout lười ở A.9d).

### 1.3 Khoá chủ đề và khoá giáo trình khác nhau thế nào

| | Khoá chủ đề (`CourseKind.topic`, lộ trình theo Level HSK 3.0) | Khoá giáo trình (`textbook`, HSK 2.0 theo sách) |
| --- | --- | --- |
| Có màn chọn placement trong onboarding | Có (bước 3/4) | Không; luồng textbook đã bỏ màn Mục tiêu (TL 24/11) |
| Kết quả dùng để | gợi ý `targetLevel` của `UserGoal` và tạo lại `LearningPlan` | chỉ hiện ở Hồ sơ như thông tin tham khảo |
| Tự ghi đè | Không (mục 5) | Không; không đổi enrollment hay khoá đang học |

Gợi ý quyển sách hay khoá giáo trình theo kết quả placement là câu hỏi PO-3.

### 1.4 Làm lại

- Mỗi user có tối đa **một** bài `in_progress` (khoá row `User` khi tạo).
- Làm lại = tạo bài mới. Các bài `completed` cũ giữ nguyên; màn kết quả và `hasCompletedPlacement`
  dựa trên bài `completed` mới nhất.
- Giãn cách giữa hai lần làm lại là câu hỏi PO-5. Đặc tả mặc định không giãn cách, chỉ giới hạn
  theo rate limit ở mục 4.6.

## 2. Thuật toán bậc thang

### 2.1 Thang bậc (rung)

| Rung | Level | Band |
| --- | --- | --- |
| 1–6 | `HSK1`…`HSK6` | `null` |
| 7, 8, 9 | `HSK7_9` | 7, 8, 9 |

Một rung chỉ **dùng được** khi Level của nó `published`, chưa xoá, và có ít nhất
`MIN_POOL_PER_RUNG = 6` câu đủ điều kiện (mục 2.4). Với HSK7_9, chưa có trường nào phân biệt
band trên `Question`, nên rung 7–9 chỉ dùng được khi có quy ước chọn band (câu hỏi PO-6). Từ nay
tới lúc đó, rung 7–9 được coi là không dùng được.

`R_max` = rung dùng được cao nhất. Với ngân hàng hiện tại (mục 6), `R_max = 3`.

### 2.2 Rung bắt đầu

`R_start = clamp(min(goalRung − 1, 2), 1, R_max)`, trong đó `goalRung` là rung của `targetLevel`
trong goal đang active. Chưa có goal (vào từ Hồ sơ) → `R_start = 2`.

Lý do: bắt đầu thấp hơn mục tiêu một bậc và không cao quá HSK2. Như vậy người mới không gặp câu
quá khó ngay câu đầu, mà người giỏi vẫn chỉ mất 1–2 câu để vượt lên.

### 2.3 Lên và xuống bậc (1 lên – 1 xuống)

Mỗi câu ở rung `r`:

- **Đúng** → rung kế tiếp là `min(r + 1, R_max)`.
- **Sai** → rung kế tiếp là `max(r − 1, 1)`.

**Đổi chiều (reversal):** câu đổi hướng di chuyển so với câu trước, ghi lại rung của câu vừa
làm. Cụ thể: đúng sau một chuỗi sai là **đáy** (valley), sai sau một chuỗi đúng là **đỉnh**
(peak). Câu đầu tiên không tính là đổi chiều.

### 2.4 Chọn câu từ ngân hàng

Câu **đủ điều kiện** khi thoả tất cả:

- `Question.status = published`, `deletedAt IS NULL`, `Level` của câu published và chưa xoá;
- `skill ∈ {reading, writing}`, `audioId IS NULL` (không có câu Nghe, Q369);
- `type ∈ {mcq, true_false, fill_blank, arrange_sentence}`: các loại server tự chấm được bằng bộ
  chấm thi thử hiện có (A.9d). Loại `listening`, `reading`, `writing`, `speaking` cũ và viết tự do
  không dùng;
- **tự đứng được:** câu không cần ảnh hay đoạn văn của nhóm đề. Câu `mcq` có phương án chỉ là
  nhãn chữ cái thì phải có `imageId` của chính câu. Nhóm PM-02 (tag `pm-02`, tranh nằm ở nhóm đề)
  vì vậy bị loại; câu SC-08/SC-07 đã ghép đoạn văn vào `content` nên dùng được.

Câu **không lặp:**

- không lặp trong cùng một bài;
- giữa các lần làm lại, ưu tiên câu người học chưa gặp trong 2 bài gần nhất. Hết câu chưa gặp thì
  mới cho lặp.

Cách bốc câu ở rung `r`:

- bốc ngẫu nhiên đều trong các câu đủ điều kiện của Level ứng với `r`;
- cân bằng kỹ năng: nếu ở rung đó có cả reading và writing, câu thứ 3 / 6 / 9… của bài ưu tiên
  skill ít xuất hiện hơn;
- dùng seed lưu trong `detailSnapshot.seed`, để test và điều tra chạy lại ra đúng chuỗi câu.

Câu được chọn được đóng băng vào snapshot: `questionId`, `version`, `contentHash`, và phần hiển
thị đã bỏ đáp án. Sửa câu trong CMS sau đó không ảnh hưởng bài đang làm; chấm theo đáp án đã đóng
băng.

### 2.5 Điều kiện dừng (`finishReason`)

Server kiểm theo thứ tự sau mỗi câu trả lời:

| `finishReason` | Điều kiện |
| --- | --- |
| `converged` | Đã có ≥ 2 lần đổi chiều, và hai lần đổi chiều gần nhất là một đỉnh và một đáy ở hai rung kề nhau (`|peak − valley| = 1`): đó là "đổi chiều hai lần quanh một cấp" |
| `floor` | Sai 2 câu liên tiếp ở rung 1 |
| `ceiling` | Đúng 2 câu liên tiếp ở `R_max` |
| `max_questions` | Đã trả lời 20 câu |
| `bank_exhausted` | Rung cần hỏi tiếp không còn câu đủ điều kiện chưa dùng |

### 2.6 Ước lượng và quy ra Level/band

| `finishReason` | Rung ước lượng `R_est` |
| --- | --- |
| `converged` | rung đáy, tức rung thấp hơn trong cặp đổi chiều cuối |
| `floor` | 1 |
| `ceiling` | `R_max`, kèm `atLeast: true` (nghĩa là "ít nhất HSK `R_max`") |
| `max_questions`, `bank_exhausted` | rung cao nhất có tỉ lệ đúng ≥ 50% và ≥ 2 câu đã làm; không có rung nào như vậy → 1 |

Quy ra kết quả:

- `recommendedLevelId` = Level của `R_est`;
- `recommendedBand` = `R_est` khi `R_est ≥ 7`, ngược lại `null`;
- `score` = số câu đúng (0–20), lưu để thống kê. Màn kết quả không coi đây là điểm đạt/chưa đạt;
  mockup ghi "Bài kiểm tra không tính điểm đạt/chưa đạt".

### 2.7 Cờ "kết quả tạm" và "đủ tin cậy"

`confidence = "sufficient"` (UI: "đủ tin cậy") khi **tất cả** thoả:

- `finishReason ∈ {converged, floor}`;
- đã trả lời ≥ 8 câu;
- ở `R_est` có ≥ 2 câu đã làm.

Mọi trường hợp khác là `confidence = "provisional"` (UI: "kết quả tạm"), kèm lý do trong
`confidenceReasons`:

- `too_few_questions`;
- `ceiling_reached` (ngân hàng chưa có cấp cao hơn);
- `not_converged`;
- `bank_exhausted`.

Riêng `floor`: với sàn 8 câu (Q373), `floor` chỉ dừng khi đã làm ≥ 8 câu (sai liền từ rung 2 thì
dừng ở câu 8, rung 1 đã làm 7 câu), nên đạt `sufficient`. `ceiling` và `bank_exhausted` không áp
sàn: có thể dừng sớm và luôn `provisional`.

### 2.8 Ba ví dụ chạy tay

Cả ba ví dụ đều có `R_max = 3` (ngân hàng hiện tại) và `R_start = 2`.

**Ví dụ A — hội tụ ở HSK2, áp sàn 8 câu (Q373).** Chuỗi trả lời: Đ, S, Đ, S, Đ, S, Đ, S.

| Câu | Rung | Kết quả | Đổi chiều | Rung kế |
| --- | --- | --- | --- | --- |
| 1 | 2 | Đ | — | 3 |
| 2 | 3 | S | đỉnh 3 | 2 |
| 3 | 2 | Đ | đáy 2 | 3 |
| 4–7 | 3, 2, 3, 2 | S, Đ, S, Đ | đỉnh 3 / đáy 2 xen kẽ | — |
| 8 | 3 | S | đỉnh 3 | — |

Không có sàn thì bài đã dừng `converged` sau câu 3 (đỉnh 3, đáy 2 kề nhau) với 3 câu, kết quả tạm.
Sàn 8 câu (Q373) giữ bài tới câu 8: cặp đổi chiều cuối (đáy 2 ở câu 7, đỉnh 3 ở câu 8) kề nhau →
`converged`.

Kết quả: `R_est = 2` (HSK2), ở rung 2 đã làm 4 câu → `sufficient`. Đây là ca e2e
`[P3]` của `backend/test/placement.e2e-spec.ts`; unit test ở `placement-ladder.spec.ts`.

**Ví dụ B — với sàn tối thiểu 8 câu (Q373).** Chuỗi trả lời: Đ, Đ, S, Đ, Đ, S, Đ, S.

| Câu | Rung | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| 1 | 2 | Đ | lên 3 |
| 2 | 3 | Đ | đã ở `R_max` nên ở lại 3; đúng liên tiếp lần 1 ở `R_max` |
| 3 | 3 | S | đỉnh 3; xuống 2 |
| 4 | 2 | Đ | đáy 2; lên 3 (đủ 2 đổi chiều nhưng mới 4 câu < 8, làm tiếp) |
| 5 | 3 | Đ | ở lại 3 |
| 6 | 3 | S | đỉnh 3; xuống 2 |
| 7 | 2 | Đ | đáy 2; lên 3 |
| 8 | 3 | S | đỉnh 3; đủ 8 câu, cặp đổi chiều cuối (đáy 2, đỉnh 3) kề nhau → `converged` |

Kết quả: `R_est = 2` (HSK2), ở rung 2 đã làm 3 câu → `sufficient`.

**Ví dụ C — chạm trần ngân hàng.** Chuỗi trả lời: Đ, Đ, Đ.

| Câu | Rung | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| 1 | 2 | Đ | lên 3 |
| 2 | 3 | Đ | đúng liên tiếp lần 1 ở `R_max` |
| 3 | 3 | Đ | đúng liên tiếp lần 2 ở `R_max` → `ceiling` |

Kết quả: HSK3 với `atLeast: true` (UI: "Ít nhất HSK 3"), `provisional` với
`ceiling_reached` và `too_few_questions`. Sàn 8 câu của PO-2 không áp dụng cho `ceiling`: hỏi
thêm câu HSK3 không cho thêm thông tin.

## 3. Dữ liệu

### 3.1 `detailSnapshot` (JSON, phiên bản `placement-v1`)

```json
{
  "algorithm": "placement-v1",
  "seed": "<hex 16>",
  "flag": { "minQuestions": 8, "maxQuestions": 20 },
  "rungs": { "min": 1, "max": 3, "start": 2, "available": [1, 2, 3] },
  "goalAtStart": { "goalId": 12, "targetLevelId": 4, "targetBand": null },
  "items": [
    {
      "index": 1,
      "rung": 2,
      "levelId": 2,
      "questionId": 345,
      "questionVersion": 1,
      "contentHash": "<sha256>",
      "skill": "reading",
      "type": "mcq",
      "tags": ["hsk30", "sc-08"],
      "presented": { "content": "…", "answers": [{ "id": "a", "text": "…" }], "imageId": null },
      "correctAnswer": { "choice": "b" },
      "servedAt": "2026-12-03T10:00:00.000Z",
      "answer": { "choice": "b" },
      "answeredAt": "2026-12-03T10:00:21.000Z",
      "isCorrect": true,
      "idempotencyKey": "<uuid>"
    }
  ],
  "reversals": [{ "index": 2, "rung": 3, "kind": "peak" }],
  "finishReason": "converged",
  "estimate": { "rung": 2, "atLeast": false },
  "confidence": "sufficient",
  "confidenceReasons": [],
  "skills": {
    "reading": { "answered": 6, "correct": 4 },
    "writing": { "answered": 2, "correct": 1 }
  },
  "vocabularyEstimate": null,
  "grammarEstimate": null
}
```

- Snapshot **có** đáp án đúng. Nó chỉ ở server: mọi response đều serialize qua một view riêng
  không chứa `correctAnswer`, `isCorrect` hay `explanation` khi bài còn `in_progress` (R1, R11).
- `vocabularyEstimate`/`grammarEstimate` là ước lượng R1 yêu cầu. Phase 1 để `null`: ngân hàng
  chưa gắn `QuestionWord`/`QuestionGrammarPoint` cho câu HSK 3.0 (M4.6b không nạp liên kết này).
  Cách tính khi có dữ liệu là câu hỏi PO-4.
- Câu chờ trả lời là `items` cuối có `answer: null`. Server chỉ chấp nhận câu trả lời cho đúng câu
  đó.

### 3.2 Có cần migration không

**Có, một migration nhỏ, chỉ thêm (chưa viết, để TL duyệt).** `PlacementAttempt` đã có
`status`, `score`, `detailSnapshot`, `recommendedLevelId`, `recommendedBand`, `startedAt`,
`completedAt`; `LearningPlan.generatedFromPlacementId` cũng đã có. Phần còn thiếu:

- cột `idempotencyKey String?` + `@@unique([userId, idempotencyKey])`: bắt buộc để
  `POST /onboarding/placements` idempotent theo mẫu của các model khác (mục 4.6);

- partial unique index `PlacementAttempt(userId) WHERE status = 'in_progress'`. Index này bảo đảm
  bất biến "tối đa một bài đang làm" ở mức DB, thay vì chỉ dựa vào khoá row `User`;
- cột `confirmedAt DateTime?` trên `PlacementAttempt`, ghi lúc người học bấm xác nhận áp dụng kết
  quả (mục 5). Nếu không thêm cột thì ghi vào `detailSnapshot.appliedAt`. **Pha B chọn cách thứ
  hai:** `detailSnapshot.applied = { appliedAt, idempotencyKey, requestHash, goalId,
  learningPlanId }`, không có migration; `LearningPlan.generatedFromPlacementId` đã có sẵn.

## 4. API đề xuất (mục A.6b mới của `api.md`)

### A.6b Placement — học viên (M2.3a, JWT, feature flag)

Envelope §1. `userId` luôn lấy từ JWT. Account phải `active` và chưa soft-delete. Mọi response
2xx có `Cache-Control: no-store`. `:id` qua pipe số nguyên dương `1..2147483647` (sai → `400`).
Flag `PLACEMENT_ENABLED` tắt → mọi route trả `404 PLACEMENT_DISABLED`. Bài của user khác trả cùng
`404 PLACEMENT_NOT_FOUND` như bài không tồn tại (owner-only, không lộ id). Mọi write khoá row
`User FOR UPDATE`.

| Method | Path | Body | `data` | Status |
| --- | --- | --- | --- | --- |
| `POST` | `/onboarding/placements` | `{ "idempotencyKey": "<uuid>" }` | `PlacementView` | `201` bài mới; `200` khi trả lại bài đang làm hoặc replay key |
| `GET` | `/onboarding/placements/current` | — | `PlacementView` hoặc `null` (bài `in_progress` còn hạn) | `200` |
| `POST` | `/onboarding/placements/:id/answers` | `{ "questionKey": "<string>", "answer": <Answer>, "idempotencyKey": "<uuid>" }` | `PlacementAnswerView` | `200` |
| `POST` | `/onboarding/placements/:id/abandon` | `{}` | `{ id, status: "abandoned" }`; idempotent | `200` |
| `GET` | `/onboarding/placements/latest-result` | — | `PlacementResultView` của bài `completed` mới nhất hoặc `null` | `200` |
| `GET` | `/onboarding/placements/:id/result` | — | `PlacementResultView` | `200` |
| `POST` | `/onboarding/placements/:id/apply` | `{ "idempotencyKey": "<uuid>", "expectedGoalId": <int \| null> }` | `{ placementId, goal: UserGoal, learningPlan: LearningPlan }` | `201`; replay → `201` cùng kết quả |

R1 viết `{attemptId, questionId, answer, idempotencyKey}`. Ở đây `attemptId` nằm trên path; client
gửi `questionKey` (khoá mờ do server sinh cho từng câu, như `questionKey` của A.9d) thay cho
`questionId`, để client không đoán được id ngân hàng.

### 4.1 `PlacementView`

```json
{ "id": 7, "status": "in_progress", "startedAt": "…", "expiresAt": "…", "serverNow": "…",
  "answeredCount": 3, "maxQuestions": 20,
  "question": { "key": "pq_…", "index": 4, "type": "mcq", "skill": "reading",
                "content": "…", "answers": [{ "id": "a", "text": "…" }], "image": null | { "mediaId": 12 } } }
```

- Không có `rung`, `levelCode`, `correctAnswer`, `isCorrect`, `explanation`, hay số câu đúng.
- Câu `fill_blank` có `answers: []`. Ảnh lấy qua media grant theo cùng cơ chế A.9d (route
  `GET /onboarding/placements/:id/media-grants`, chỉ cấp cho câu đang chờ trả lời).
- Thanh tiến độ dùng `answeredCount / maxQuestions`. Bài có thể dừng trước 20 câu: UI ghi "tối đa
  20 câu", không ghi "còn N câu" (khác web mockup "Câu 8/20 · còn 12 câu", câu hỏi PO-1).

### 4.2 `Answer`

Cùng định dạng `SaveExamAnswer.answer` của A.9d theo `type`:

- `mcq`: `{ "choice": "<id option>" }`;
- `true_false`: `{ "value": boolean }`;
- `fill_blank`: `{ "text": "<1–200 code point>" }` (chuẩn hoá NFC, trim);
- `arrange_sentence`: `{ "order": [<hoán vị đủ mọi token id đã che cho bài>] }`.

Chấm `fill_blank` dùng cùng `lessonExerciseTextMatchKey` như thi thử.

Sai shape/id → `400 PLACEMENT_ANSWER_INVALID` với `details.field` (như `EXAM_ANSWER_INVALID`). **Không** có "bỏ qua câu" (web mockup có dòng
"Bạn có thể bỏ qua câu khó…", câu hỏi PO-1): bậc thang cần một kết quả cho mỗi câu.

### 4.3 `PlacementAnswerView`

```json
{ "id": 7, "accepted": true, "replayed": false, "answeredCount": 4,
  "status": "in_progress" | "completed",
  "nextQuestion": <PlacementView.question> | null }
```

- Không trả đúng/sai của câu vừa nộp. R1: không lộ đáp án hay đúng/sai trước khi nộp câu; với bậc
  thang, đúng/sai của câu trước cũng làm lộ hướng di chuyển, nên giữ kín cho tới màn kết quả.
- `status: "completed"` thì `nextQuestion: null`; client gọi `GET …/result`.
- Server chấm, cập nhật bậc thang, kiểm điều kiện dừng và chọn câu kế trong **một transaction**.

### 4.4 `PlacementResultView`

```json
{ "id": 7, "status": "completed", "completedAt": "…", "durationSeconds": 760,
  "recommendedLevel": { "id": 2, "code": "HSK2", "name": "HSK 2" }, "recommendedBand": null,
  "atLeast": false, "confidence": "sufficient" | "provisional", "confidenceReasons": [],
  "finishReason": "converged", "answeredCount": 8, "correctCount": 5,
  "skills": [{ "skill": "reading", "answered": 6, "correct": 4 }, { "skill": "writing", "answered": 2, "correct": 1 }],
  "applied": { "appliedAt": null | "…", "learningPlanId": null | 9 },
  "currentGoal": { "id": 12, "targetLevelId": 4, "targetBand": null } | null }
```

- `skills` chỉ có kỹ năng thật sự được hỏi. Không có Nghe hay Từ vựng như radar 5 trục của mockup
  (câu hỏi PO-1).
- Từng câu cùng đáp án nằm ở route riêng `GET /onboarding/placements/:id/review`, chỉ cho bài
  `completed` của chính người học (Q378, PO-7 chọn B). Route này đọc bản câu đã đóng băng trong
  `detailSnapshot`, không đọc ngân hàng.
- Bài chưa `completed` → `409 PLACEMENT_NOT_COMPLETED`.

### 4.5 `apply`: xác nhận đặt trình độ (#13)

Endpoint này chỉ chạy khi người học bấm nút xác nhận ("Bắt đầu học HSK N"). Trong một transaction:

0. Sau bước replay idempotency (§4.6) và kiểm trạng thái bài: người học đang theo khoá
   `textbook` đang xuất bản → `409 PLACEMENT_NOT_APPLICABLE`, không đổi gì (§1.3, Q374, Q384).
   Replay của một lần áp dụng đã thành công vẫn trả lại kết quả cũ.
1. Đọc goal active. Nếu `goal.id ≠ expectedGoalId` (goal đã đổi ở tab khác) → `409
   PLACEMENT_GOAL_CHANGED`.
2. Có goal → tạo goal mới với `targetLevelId`/`targetBand` theo kết quả, giữ `dailyMinutes`,
   nhắc giờ, mục đích và `startDate = hôm nay`; goal cũ chuyển `isActive = false` (cùng cách
   `POST /onboarding/goals`). Chưa có goal → `409 PLACEMENT_GOAL_REQUIRED`: client đưa người học
   qua màn mục tiêu với cấp đã điền sẵn.
3. Tạo `LearningPlan` như `POST /learning-plans`, với `generatedFromPlacementId = id`; plan
   active cũ chuyển `cancelled`.
4. Ghi `appliedAt`. Áp dụng lần hai cho cùng bài (key khác) → `409 PLACEMENT_ALREADY_APPLIED`.

`apply` dùng lại đúng các lỗi của A.6: `409` khi Level không còn Lesson ready.

### 4.6 Idempotency, đồng thời, rate limit

- `idempotencyKey` (UUID) nằm trong body, giống A.9d. Thiếu hoặc sai định dạng → `400`.
- Cùng key + cùng payload → trả lại kết quả gốc (`replayed: true` hoặc `200`). Cùng key + payload
  khác → `409 IDEMPOTENCY_KEY_REUSED`.
- Repo không có bảng idempotency chung; mỗi model tự giữ cột `idempotencyKey` với
  `@@unique([userId, idempotencyKey])`. Placement làm theo cùng mẫu:
  - `answers`: key lưu trong `detailSnapshot.items[].idempotencyKey`; an toàn vì mọi write đã khoá
    row `User` và chỉ có một câu đang chờ;
  - `POST /onboarding/placements`: cần cột `PlacementAttempt.idempotencyKey` + unique (mục 3.2);
  - `apply`: key lưu vào `detailSnapshot.applyKey` trong cùng transaction khoá `User`.
  Giữ key suốt đời của bài.
- Trả lời câu không phải câu đang chờ → `409 PLACEMENT_QUESTION_MISMATCH`, kèm `PlacementView`
  hiện tại trong `error.details` để client tự đồng bộ.
- Bài đã `completed`/`abandoned` → `409 PLACEMENT_NOT_IN_PROGRESS`. Quá 24 giờ → tự chuyển
  `abandoned` rồi trả `409 PLACEMENT_EXPIRED`.
- Rate limit (`CustomThrottlerGuard`, theo user):
  - `POST /onboarding/placements`: 10/giờ;
  - `answers`: 60/phút;
  - `apply`: 10/giờ;
  - route đọc: 60/phút.

### 4.7 Mã lỗi

| Status | Code | Khi |
| --- | --- | --- |
| `400` | `REQUEST_VALIDATION_FAILED` | body, `:id` sai |
| `400` | `PLACEMENT_ANSWER_INVALID` | shape/id của `answer` sai |
| `401` | — | chưa đăng nhập, account không active |
| `404` | `PLACEMENT_DISABLED` | flag tắt |
| `404` | `PLACEMENT_NOT_FOUND` | không có hoặc không phải của mình |
| `409` | `PLACEMENT_QUESTION_MISMATCH`, `PLACEMENT_NOT_IN_PROGRESS`, `PLACEMENT_EXPIRED`, `PLACEMENT_NOT_COMPLETED`, `PLACEMENT_ALREADY_APPLIED`, `PLACEMENT_NOT_APPLICABLE`, `PLACEMENT_GOAL_CHANGED`, `PLACEMENT_GOAL_REQUIRED`, `IDEMPOTENCY_KEY_REUSED` | như trên |
| `409` | `PLACEMENT_BANK_UNAVAILABLE` | lúc tạo bài, rung bắt đầu không có đủ `MIN_POOL_PER_RUNG` câu |
| `429` | — | vượt rate limit |

### 4.8 `/onboarding/status`

Giữ nguyên shape. `hasCompletedPlacement` vẫn là "có bài `completed`". Thêm field
`placementAvailable: boolean` (flag bật **và** ngân hàng đủ cho rung bắt đầu **và** người học
không đang học khoá giáo trình, Q374), để client quyết định có hiện màn chọn 3/4 hay không. Đây
là thay đổi chỉ thêm field. Pha B luôn trả field này (không tuỳ chọn). Chỉ tính khoá giáo trình
đang published (cùng luật với `apply`, ADR-009).

Thêm tiếp `placementEnabled: boolean` (M2.3b Pha B): flag bật **và** ngân hàng đủ cho rung bắt
đầu, **không** xét loại khoá. Hồ sơ dùng nó cho lối vào "Làm bài xếp trình độ" (§1.1), nơi khoá
giáo trình cũng thấy (Q374). Luôn trả (không tuỳ chọn).

## 5. Ảnh hưởng tới `LearningPlan` và mục tiêu

- **Không tự ghi đè** (R1, #13): hoàn thành placement chỉ ghi `PlacementAttempt`, không đụng
  `UserGoal`, `LearningPlan`, `CourseEnrollment`.
- Màn kết quả có một nút xác nhận chính, gọi `apply`, và nút "Để sau" chỉ đóng màn. Cấp đề xuất
  thấp hơn mục tiêu hiện tại thì nút xác nhận ghi rõ: "Học từ HSK N (thấp hơn mục tiêu HSK M)".
- `apply` thay `targetLevel` của goal. Đó là "cấp bắt đầu học". Mục tiêu dài hạn vẫn là goal hiện
  tại hay theo kết quả placement là câu hỏi PO-8: đặc tả hiện tại theo mô hình có sẵn, trong đó goal
  chỉ có một cấp (`targetLevelId`) và lộ trình là các bài của đúng cấp đó.
- Plan tạo từ placement có `generatedFromPlacementId`. Plan cũ chuyển `cancelled`; tiến độ học
  (`LessonProgress`) không bị xoá.
- Bài `abandoned` không bao giờ tạo plan.

## 6. Ngân hàng hiện có đủ chưa

**Nguồn số liệu:** output converter M4.6b (`~/hsk-evidence/m46b/convert2.log`, lệnh
`npm run content:convert:hsk30-exam`). Đây là **đếm từ converter**, không phải đếm trên DB.

Lý do không đếm DB:

- DB disposable của Pass 2 M4.6b đã drop;
- câu nạp vào luôn là `draft`, nên một DB disposable dựng lại theo lệnh M4.6b sẽ có **0 câu
  `published`** nếu không xuất bản thủ công;
- không đếm trên `hsk_demo_test`.

| Cấp | Câu Đọc/Viết tự chấm (converter) | Theo dạng | Loại vì PM-02 cần ảnh nhóm (mục 2.4) | Dùng được cho placement |
| --- | --- | --- | --- | --- |
| HSK1 | 120 | reading mcq: pm-02 30, pm-03 30, pm-04 30, sc-08 30 | 30 | **90** (reading) |
| HSK2 | 210 | reading mcq: pm-02 30, pm-03 60, pm-04 30, sc-08 30; writing: pm-06 mcq 30, te-02 fill_blank 30 | 30 | **180** (reading 120, writing 60) |
| HSK3 | 210 | reading mcq: pm-03 60, pm-04 60, sc-08 36, sc-07 24; writing te-02 fill_blank 30 | 0 | **210** (reading 180, writing 30) |
| HSK4–6, HSK7_9 | 0 | — | — | **0** |

Câu Nghe bỏ qua theo Q369: 120 / 150 / 180. Viết tự do HSK3 bỏ qua: 30.

So với chỉ tiêu ≥ 60 câu:

- **Tổng: đạt** (480 câu dùng được, sau khi xuất bản);
- **theo cấp:** HSK1–3 đều ≥ 60;
- **HSK4 trở lên: 0**, nên placement hiện chỉ phân biệt được tới "ít nhất HSK3" (`ceiling`);
- **kỹ năng:** HSK1 chỉ có Đọc. Nghe = 0 ở mọi cấp.

Điều kiện trước khi bật flag:

1. TL/content xuất bản các câu này qua CMS. Hiện chỉ demo có bài published, và đếm ở demo là ngoài
   phạm vi đặc tả.
2. Chạy lại đếm bằng query trên DB disposable sau khi xuất bản (thêm vào M2.3a).
3. Câu từ đề mẫu là câu người học có thể gặp lại khi thi thử cùng đề. Có tách bể placement khỏi bể
   thi thử không là câu hỏi PO-9.

## 7. Câu hỏi cho PO

| # | Câu hỏi | Phương án | Khuyến nghị |
| --- | --- | --- | --- |
| PO-1 | Mockup (test: 12 câu Nghe + 6 Đọc + 2 Viết, có "bỏ qua câu", "Câu 8/20 · còn 12 câu"; kết quả: radar 5 kỹ năng, lộ trình 12 tuần) không khớp bậc thang chỉ Đọc/Viết. Màn nào được đổi? | A. Giữ khung mockup, bỏ phần Nghe, bỏ "bỏ qua câu", tiến độ "tối đa 20 câu", radar chỉ hiện kỹ năng đã hỏi; B. Chờ có câu Nghe rồi mới làm placement; C. Làm đúng mockup bằng đề cố định 20 câu (không bậc thang) | **A**. R1 đã chốt bậc thang; Q369 chưa có Nghe |
| PO-2 | Có sàn tối thiểu số câu trước khi được dừng sớm không? | A. Không sàn (dừng ngay khi đổi chiều 2 lần, có thể 3 câu); B. Sàn 8 câu; C. Sàn 12 câu | **B** (ví dụ A, B ở mục 2.8) |
| PO-3 | Người học khoá giáo trình (HSK 2.0) có thấy placement không, và kết quả dùng làm gì? | A. Không hiện trong onboarding textbook, chỉ ở Hồ sơ, kết quả để tham khảo; B. Hiện và gợi ý quyển/cấp sách; C. Ẩn hẳn với textbook | **A** |
| PO-4 | Ước lượng từ vựng/ngữ pháp (R1) | A. Để `null` tới khi câu gắn từ/ngữ pháp; B. Suy từ cấp (VD HSK2 ≈ 1.200 từ theo HSK 3.0); C. Bỏ khỏi R1 | **A**; hiện số từ theo cấp chỉ là đoán |
| PO-5 | Giới hạn làm lại | A. Không giới hạn (chỉ rate limit 10/giờ); B. 1 lần/ngày; C. 3 lần/tuần | **A** cho bản đầu |
| PO-6 | HSK7_9: band 7/8/9 chọn thế nào khi chưa có câu cấp cao? | A. Chưa hỗ trợ, trần là HSK cao nhất có câu; B. Thêm tag band (`band-7`…) khi nạp câu 7–9; C. Một rung HSK7_9, band = 7 | **A** bây giờ, **B** khi có nội dung |
| PO-7 | Màn kết quả có xem lại từng câu và đáp án không? | A. Không (chỉ cấp + kỹ năng); B. Có, sau khi xong; C. Chỉ câu sai | **A**: giữ câu ngân hàng kín, vì nó dùng chung với thi thử |
| PO-8 | Xác nhận kết quả đổi gì? | A. Đổi cấp học của goal và tạo lại lộ trình (mô hình hiện tại, một cấp); B. Giữ mục tiêu cũ, chỉ đổi cấp bắt đầu (cần thêm trường, có migration); C. Chỉ hiện gợi ý, người học tự sửa ở Mục tiêu | **A** |
| PO-9 | Câu đề mẫu HSK 3.0 vừa dùng cho thi thử vừa dùng cho placement? | A. Dùng chung (chấp nhận gặp lại); B. Dành riêng một phần (VD đề 05–06 chỉ cho placement); C. Chờ ngân hàng riêng | **A** cho bản đầu, theo tinh thần "matching lộ đáp án: chấp nhận" |
| PO-10 | Kết quả "kết quả tạm" có được xác nhận áp dụng không? | A. Được, có nhãn "kết quả tạm"; B. Không, phải làm lại; C. Được, nhưng cảnh báo khi `ceiling_reached` | **A** (R2 chỉ yêu cầu nhãn) |

### 7.1 Quyết định PO 03/12/2026

| # | Chọn | Ghi ở |
| --- | --- | --- |
| PO-1 | A: giữ khung mockup, bỏ Nghe và "bỏ qua câu", radar chỉ kỹ năng đã hỏi | Q372 |
| PO-2 | B: sàn 8 câu | Q373 |
| PO-3 | A: khoá giáo trình chỉ thấy ở Hồ sơ | Q374 |
| PO-4 | A: ước lượng từ vựng/ngữ pháp để `null` | Q375 |
| PO-5 | A: không giới hạn làm lại, chỉ rate limit | Q376 |
| PO-6 | A: trần = cấp cao nhất có câu; tag band khi có nội dung 7–9 | Q377 |
| PO-7 | **B** (khác khuyến nghị): xem lại từng câu và đáp án sau khi bài `completed`. Cần thêm route xem lại, chỉ cho bài `completed`, owner-only; mục 4.4 sửa theo | Q378 |
| PO-8 | A: đổi cấp của goal và tạo lại lộ trình | Q379 |
| PO-9 | A: dùng chung ngân hàng với thi thử, chấp nhận lộ đáp án | Q380 |
| PO-10 | A: kết quả tạm được áp dụng, kèm nhãn | Q381 |

## 8. Chia task và ước lượng

| Task | Nội dung | Ước lượng | Phụ thuộc |
| --- | --- | --- | --- |
| M2.3a-0 | Xuất bản câu HSK 3.0 (CMS) + query đếm trên DB disposable | 0,5 ngày | PO-9 |
| M2.3a-1 | Module `placement`: service bậc thang thuần (unit test cho bảng mục 2.5–2.7 và 3 ví dụ ở 2.8), bộ chọn câu theo mục 2.4, seed | 2 ngày | PO-2, PO-6 |
| M2.3a-2 | Controller A.6b, DTO, view không đáp án (test contract theo R11), idempotency, rate limit, flag, `openapi.json` + typegen frontend | 2 ngày | M2.3a-1 |
| M2.3a-3 | `apply` + `placementAvailable` trong `/onboarding/status`; migration khuyến nghị (mục 3.2) nếu TL duyệt | 1 ngày | PO-8 |
| M2.3a-4 | e2e: chuỗi trả lời cố định theo seed, replay key, câu lệch, hết hạn, owner-only, flag tắt | 1,5 ngày | M2.3a-2 |
| M2.3b-1 | Web: màn chọn 3/4 và xác nhận 4/4 trong onboarding, lối vào Hồ sơ | 1,5 ngày | PO-1, PO-3 |
| M2.3b-2 | Web: màn làm bài (resume, thoát/abandon, mất mạng, gửi lại cùng key) | 2 ngày | M2.3a-2 |
| M2.3b-3 | Web: màn kết quả (nhãn tạm/đủ tin cậy, radar có `<desc>`, xác nhận, "Để sau", "Làm lại"), Playwright 4 viewport | 2 ngày | M2.3a-3, PO-1 |
| M7.7-placement | Mobile: 4 màn tương ứng, dùng lại client API và view model của web | 3 ngày | M2.3b |

Tổng ước lượng: backend ~7 ngày, web ~5,5 ngày, mobile ~3 ngày. Ước lượng chưa tính vòng review và
chờ PO.

# Pipeline nội dung pilot HSK1 (M2.9a)

Tài liệu này là kết quả **Pha 1** của M2.9a: khảo sát pipeline nội dung hiện có, chốt định dạng
file nội dung, mô tả script nạp dữ liệu cho Pha 2 và quy trình chạy cho PO ở Pha 3. **Pha 1
không viết code**: mọi lệnh trong tài liệu là lệnh *dự kiến*, chưa chạy.

- Task: `docs/PLAN.md:281` (và bản lặp `docs/PLAN.md:588`), cải tiến R21 `docs/PLAN.md:752`.
- Bài mẫu: `backend/content/pilot/hsk1/lesson-01.json`.
- Dải mã của M2.9a: **Q172–Q179 và TL-210…TL-229** (TL-224 đã dùng, TL-225 trở đi còn trống); **Q194** là mã do
  TL cấp riêng cho luật `fill_blank` ở Pha 2 (nằm ngoài dải Q172–Q179, không phải quyết định PO).
- "Pha 1b" = vòng sửa tài liệu + bài mẫu sau review của TL đối với Pha 1. Các mã này **chưa được ghi** vào `docs/PLAN.md` hay
  `docs/product/learner-ui-decisions.md`; đề xuất bổ sung ở §8.

### Quyết định đã chốt (áp dụng trong toàn bộ tài liệu)

| Mã | Nội dung |
| --- | --- |
| Q172 | Nội dung pilot là bản nháp gốc do AI soạn; mọi bản ghi ở `draft`; chỉ người (PO hoặc reviewer PO chỉ định) approve và publish |
| Q173 | Pilot chỉ dùng `mcq`, `fill_blank`, `arrange_sentence`; không `listening_choice` (chưa có audio) và không `speaking_repeat` (không publish được; từ Q531 publish được khi có audio, pilot vẫn không dùng) |
| Q174 | Placeholder M1.3 xử lý bằng **archive qua CMS API**, không hard-delete; danh sách archive phải được PO duyệt |
| Q175 | Giữ block `text` + `vocabulary_list`. Renderer và việc thêm `vocabulary_list` vào union `TopicContentBlock` thuộc **task mới M2.5f**. **Người học chưa thấy nội dung topic cho tới M2.5f** — hiện chỉ thấy số đếm section và bài tập |
| Q176 | `mcq` đúng **4 option = 1 đáp án + 3 distractor** (R21 "≥ 4 mục" hiểu là 4 option tổng) |
| Q177 | **Không** thao tác DB trực tiếp với Story; 14 story placeholder chờ **M5.4** (khi CMS Story có archive) |
| Q178 | `DataSource` pilot tạo bằng **(a) migration forward** insert theo `code` với `ON CONFLICT DO NOTHING` |
| Q179 | `LessonWord` ghi bằng **(a) script Prisma** trong 1 transaction: `SELECT … FROM "Lesson" WHERE id=$1 FOR UPDATE`, chỉ ghi khi lesson `draft` và chưa archive, ngược lại fail-fast; **danh sách từ của bài nằm trong checklist của người duyệt** |
| Q194 | `fill_blank.acceptedTexts` gồm **chữ Hán + pinyin có dấu + pinyin không dấu** (viết liền, chữ thường); prompt ghi rõ "(gõ chữ Hán hoặc pinyin)" |
| TL-210 | Mỗi bài là một file JSON `backend/content/pilot/hsk1/lesson-NN.json`, có `"schemaVersion": 1` |
| TL-211 | Từ vựng tham chiếu bằng `hanzi` kèm `pinyin` có dấu thanh, không dùng id DB |
| TL-212 | `sourceKey` bài tập dạng `pilot-hsk1:lNN:eNN`, cố định qua các lần chạy |
| TL-213 | Slug bài không trùng placeholder (`${levelSlug}-lesson-${n}`) |
| TL-214 | (`orderIndex` lesson pilot = 1001–1005) — **chấp nhận** |
| TL-215 | (slug `hsk1-pilot-lNN-<chủ-đề>`) — **chấp nhận** |
| TL-216 | (**sửa**) Các thành phần của `Idempotency-Key` nối bằng ký tự ngăn cách cố định (ví dụ `\n`) hoặc hash `canonicalJson([dataSourceId, fileName, rows])`. Replay chỉ hợp lệ với **cùng tài khoản admin** (khác tài khoản → `409`). Bài đã nhập chỉ sửa qua **revision CMS**; nhập lại chỉ cho row có `sourceKey` mới |
| TL-217 | (**sửa**) Chỉ dùng lại Topic khi khớp **slug/title VÀ `status = draft`**; khác đi → fail-fast, không dùng lại theo `orderIndex` đơn thuần |
| TL-218 | (**sửa**) Chuẩn hoá đúng như `normalizePinyin` (`backend/src/common/utils/normalize-pinyin.ts`). Pipeline từ điển giữ **một pinyin cho mỗi `(hanzi, pinyin bỏ dấu)`**, nên dấu thanh trong file phải khớp `Word.pinyin` đã lưu; lệch → fail-fast, không tự ánh xạ |
| TL-219 | (resolve `Word` theo `(hanzi, pinyin)`, fail-fast khi thiếu) — **chấp nhận** |
| TL-220 | (`LessonExercise` không unique `(lessonId, orderIndex)`; script tự giữ duy nhất) — **chấp nhận** |
| TL-221 | (thứ tự publish vận hành Topic → Exercise → Lesson) — **chấp nhận** |
| TL-222 | (khoá stage theo task) — **bác**: hash theo path + `git commit -- <paths>` đã đủ |
| TL-223 | (chuyển `check.mjs` thành test trong `backend/test/` ở Pha 2) — **chấp nhận** |

**Ghi chú về tên riêng trong `key_text`:** được phép ghép từ các từ HSK1 (ví dụ `小雨` = `小` +
`雨`); tên riêng không tính là từ vựng của bài và phải ghi rõ trong `review.notice` của file JSON.

Các điểm từng là câu hỏi mở ở vòng trước nay đã chốt: (1) đường ghi `LessonWord` → Q179;
(2) nguồn `DataSource` → Q178; (3) block nội dung → Q175; (4) 14 Story placeholder → Q177.

## 0. Kết luận điều kiện tiên quyết

| Câu hỏi | Kết luận | Bằng chứng |
| --- | --- | --- |
| Pilot có làm được chỉ với API hiện có? | **Có**, với hai ngoại lệ đã có quyết định: `DataSource` cần một migration dữ liệu (Q178) và `LessonWord` cần script Prisma có guard (Q179) | K-A…K-H bên dưới, §4.1–§4.2 |
| `hsk1.json` có đủ từ cho chủ đề? | **Có**. 20 từ của bài 1 đều có trong `hsk1.json` **và** trong `final_words.json` (nguồn tạo bảng `Word`) với `level = HSK1`, pinyin khớp từng dấu thanh | self-check ở §5 |
| Placeholder có đang được learner dùng? | **Đang hiển thị**: 35 lesson placeholder đều `status: 'published'` và đi qua `buildLessonReadyWhere` | `backend/scripts/learning/seed-learning.ts:132`, `:141`; `backend/src/common/policies/lesson-readiness.policy.ts:20-29` |
| Có phải sửa file ngoài `docs/process/content-pipeline.md` + `lesson-01.json`? | **Pha 1/1b: không.** Pha 2 cần thêm script nạp dữ liệu, script `LessonWord` (Q179) và một migration `DataSource` (Q178) | §4 |

---

## 1. Khảo sát

Mỗi mục dưới đây trả lời đúng câu hỏi K-A…K-H của prompt, kèm `file:line`. Toàn bộ số liệu lấy
từ đọc source và đọc file dữ liệu trong repo — **không truy vấn DB** (xem §6).

### K-A — Khối nội dung trong `Topic.content`

**Block type có trong dữ liệu (seed).** Seed chỉ tạo 2 loại block, mỗi block chỉ có 1 field
`value` (string):

| `type` | Fields | Nguồn |
| --- | --- | --- |
| `text` | `value` | `backend/scripts/learning/seed-learning.ts:41-42`, `:54-55`, `:64-65` |
| `vocabulary_list` | `value: 'lesson_words'` (con trỏ tới `LessonWord` của bài, không phải danh sách từ) | `backend/scripts/learning/seed-learning.ts:44-47` |

Không có `grammar_points`, `example_sentences`, `image`, `audio` block trong seed
(`grep "type:" backend/scripts/learning/*.ts` chỉ ra 4 dòng nêu trên). `type` là string tự do:
helper ghi thẳng `content: Prisma.InputJsonValue` (`backend/scripts/learning/seed-learning-topic.ts:11`, `:23`).

**Nơi frontend parse.** Frontend **không parse block nào** của `Topic.content`:

- Contract của lesson page chỉ giữ `sections` counts, không có `topics[].content`
  (`frontend/src/features/learner-lesson/lesson-activity-contract.ts:12-35`, `sections` ở `:27-34`).
- Contract của player chỉ giữ topic `{ id, orderIndex, exercises }` — **không `content`, không
  `type`**; Zod `z.object` strip key lạ (`frontend/src/features/learner-lesson/lesson-player-contract.ts:30-38`).
- `frontend/src/features/learner-lesson/lesson-player-model.ts:56-70` (`readChoices`) và `:88-112`
  (`toPlayerExercise`) chỉ đọc `exercise.content` để lấy `options`/`tokens`; không có hàm nào
  đọc `Topic.content`.
- Trang bài học dựng 3 row từ counts, không từ content (`frontend/src/features/learner-lesson/lesson-sections.ts:48-93`;
  render ở `frontend/src/app/(learner)/learn/lessons/[id]/page.tsx:140-216`).
- Grep `vocabulary_list` toàn repo: chỉ có `backend/scripts/learning/seed-learning.ts:45`.
- Hệ quả: `text`, `vocabulary_list` đều **bị bỏ qua** (không render, cũng không lỗi). `image`
  và `audio` chỉ tồn tại trong DTO backend, cũng không render.

**Backend có validate shape không?** Không. Cột là JSON tuỳ ý (`backend/prisma/schema.prisma:733`);
DTO chỉ bound kích thước: `@Validate(BoundedJsonPayload)` = object|array, depth ≤ 20, canonical
≤ 100 000 byte (`backend/src/modules/cms/dto/create-topic-revision.dto.ts:36-39`;
`backend/src/modules/cms/dto/bounded-json-payload.validator.ts:8-9`, `:14`, `:17-18`). Service cast
thẳng `content as Prisma.InputJsonValue` (`backend/src/modules/cms/cms.service.ts:1189-1207`, cast ở `:1202`).
`backend/src/common/validation/` không có validator nào cho Topic.

**DTO khai báo lệch với seed.** `TopicContentBlock` chỉ khai báo `text{value}`, `image{url,alt?}`,
`audio{url,title?}` — **thiếu `vocabulary_list`** (`backend/src/modules/learning/dto/topic-response.dto.ts:5-19`);
`GET /learning/topics` vẫn cast `content as TopicContentBlock[]` mà không kiểm
(`backend/src/modules/learning/learning.service.ts:226`).

**Dữ liệu thực tế có 3 dạng `content`**, không chỉ mảng block: (i) mảng block như trên
(`backend/scripts/learning/seed-learning.ts:154`, `:160`); (ii) **chuỗi trơn**
(`backend/scripts/learning/seed-detail.ts:101`, `:123` — Topic và Story); (iii) object bất kỳ,
vì DTO chỉ đòi object|array (`backend/src/modules/cms/dto/bounded-json-payload.validator.ts:14`).
Vì vậy pipeline **không được** giả định `Topic.content` là mảng.

**Quyết định Q175:** giữ 2 block `text` + `vocabulary_list`; việc thêm `vocabulary_list` vào union
`TopicContentBlock` và viết renderer thuộc **task M2.5f**. Hệ quả: **người học chưa thấy nội dung
topic** cho tới M2.5f.

**`TopicType`** (`backend/prisma/schema.prisma:95-101`): `vocabulary | grammar | key_text | quiz | ai_speaking`.

| `TopicType` | Learner hiển thị? | Bằng chứng |
| --- | --- | --- |
| `vocabulary` | **Gián tiếp, một phần**: topic `vocabulary` tăng `sections.vocabulary.topicCount` (dùng cho trạng thái "đã học" của row), nhưng row "Từ vựng" chỉ hiện khi `wordCount > 0`, tức phải có `LessonWord` | `backend/src/modules/learning/activity/lesson-activity-progress.ts:124-136`; `frontend/src/features/learner-lesson/lesson-sections.ts:59-71` |
| `grammar` | **Gián tiếp**: góp vào `sections.grammar.topicCount` → row "Ngữ pháp" | `backend/src/modules/learning/activity/lesson-activity-progress.ts:134-135`; `lesson-sections.ts:72-81` |
| `key_text` | **Không** (không đếm, không render) | `lesson-activity-progress.ts:133-136` không có nhánh |
| `quiz` | **Không** như topic; exercise bên trong vẫn vào player | `frontend/src/features/learner-lesson/lesson-player-model.ts:115-130` |
| `ai_speaking` | **Không** | như trên |

Backend activity trả mọi topic public bất kể `type` (`backend/src/modules/learning/activity/lesson-activity.service.ts:63-75`, map ở `:641-648`)
nhưng frontend strip `type`/`content`. Kết luận K-A: **không block type nào được learner render**;
`vocabulary`/`grammar` chỉ ảnh hưởng tới con số trên 2 row.

### K-B — `LessonWord`

**Nơi learner đọc.** Chỉ một endpoint: `GET /api/v1/lessons/:id`
(`backend/src/modules/learning/lessons.controller.ts:23-29`) → `getLessonDetail`
(`backend/src/modules/learning/learning.service.ts:108-189`, select `lessonWords` ở `:135-157`,
filter `PUBLIC_LESSON_WORD_WHERE` ở `:136`) → serializer map sang key `words`
(`backend/src/modules/learning/public-lesson.serializer.ts:50-60`). Response chỉ có
`{ id, hanzi, traditional, pinyin, pinyinTone, meanings[{en, vi}] }` — **không** `orderIndex`,
**không** câu ví dụ (`public-lesson.serializer.ts:50-60`; `backend/src/modules/learning/dto/lesson-response.dto.ts:28-35`).
Filter public: `Word` published + chưa xoá (`backend/src/common/policies/lesson-readiness.policy.ts:3-11`).
Endpoint `/activity` mà learner page dùng chỉ trả `wordCount`
(`backend/src/modules/learning/activity/lesson-activity.service.ts:583-585`) và frontend hiện
không render mảng `words` (chỉ tồn tại trong generated types
`frontend/src/lib/api/backend-generated-types.ts:2512-2520`).

**Có nằm trong revision/snapshot của Lesson không? KHÔNG.**

- `LessonSnapshot` chỉ gồm `{ title, description, orderIndex, slug }`
  (`backend/src/modules/cms/cms.service.ts:139-144`, hàm build `:1175-1187`); snapshot này là
  toàn bộ payload revision (`:261`, `:310`).
- `TopicSnapshot` **có** `content` JSON (`backend/src/modules/cms/cms.service.ts:146-154`) — tức
  chỉ nội dung Topic được versioned.
- `ContentEntityType` không có `lesson_word` (`backend/prisma/schema.prisma:144-155`);
  `grep -rin "lessonword" backend/src/modules/cms` = **0 match**.
- Model `LessonWord` chỉ có `lessonId/topicId?/wordId/orderIndex`, unique `(lessonId, wordId)`,
  **không** `status`, `deletedAt`, `dataSourceId`, `createdById`
  (`backend/prisma/schema.prisma:906-922`, unique `:918`).

Hệ quả: `LessonWord` là bảng mutable **ngoài** revision/review/publish. Ghi vào lesson đã publish
thì learner thấy ngay, không có contentHash, không có actor trong revision.

**Không có API admin.** Toàn bộ route CMS (`backend/src/modules/cms/cms.controller.ts:130-735`) không
có route `lesson-words`/`words` (`grep -rin "lessonword" backend/src/modules/cms` = 0). Writer duy
nhất trong repo là 2 seed script: `backend/scripts/learning/seed-learning.ts:168-183`,
`backend/scripts/learning/seed-detail.ts:196-208` (đều `lessonWord.upsert` theo `lessonId_wordId`).

**Câu ví dụ.** Có model `Sentence` (`backend/prisma/schema.prisma:924-958`) và `LessonWordExample`
(`:960-974`) nhưng **không service/API nào đọc/ghi** (`grep -rn "prisma.sentence\|lessonWordExample\|lessonSentence" backend/src` = 0)
— bảng chết, learner không hiển thị. Câu ví dụ learner thấy được chỉ là field phẳng
`Word.example` (`:810`) do trang từ điển hiển thị (`backend/src/modules/dictionary/dictionary-word.mapper.ts:27`;
`frontend/src/features/learner-dictionary/word-detail.tsx:308-313`), 1 câu/từ, không gắn bài học.
⇒ Câu ví dụ của pilot **phải nằm trong `Topic.content`** để đi qua `TopicSnapshot.content` và
review; đây là lý do file JSON chứa `words[].example`.

**Cách ghi `LessonWord`:** đã chốt **Q179** — script Prisma trong một transaction, khoá hàng
lesson `FOR UPDATE` và chỉ ghi khi lesson `draft` (chi tiết §4.1). Hai phương án bị loại: thêm
endpoint CMS (phá R21) và không ghi `LessonWord` (mất row "Từ vựng" vì `wordCount` = 0).

### K-C — Tra `Word` bằng `hanzi`

- **Khoá unique thực tế là `(hanzi, pinyin)`**, không phải `hanzi`: `@@unique([hanzi, pinyin])`
  (`backend/prisma/schema.prisma:839`); `hanzi` chỉ có index thường (`:840`). Vì vậy hai pinyin
  khác nhau của cùng một chữ là hai row hợp lệ.
- **`WordLevel`** là bảng nối 1 row/(word, level), unique `(wordId, levelId)`
  (`backend/prisma/schema.prisma:891-904`, unique `:901`). HSK1 là **row `Level` có `code='HSK1'`**,
  không phải enum trên `Word` (`backend/scripts/dictionary/seed.ts:22-30`, upsert `:49-66`).
- **Tra theo hanzi hiện có**: `GET /api/v1/dictionary?query=` là **prefix** `LIKE 'x%'`, order theo
  Level thấp nhất rồi độ dài, `LIMIT 20`, không có logic chọn "đúng 1 row"
  (`backend/src/modules/dictionary/dictionary.service.ts:116-122`, `:35`; trả `pinyin` để client
  phân biệt homograph ở `:160-172`). Không có endpoint lookup exact theo hanzi; chi tiết từ chỉ
  theo `id` (`backend/src/modules/dictionary/dictionary.controller.ts:56-61`).
- **Từ đồng tự**: phải resolve theo cặp `(hanzi, pinyin)`. Dữ liệu: trong
  `backend/scripts/dictionary/parsed/final_words.json`, **29 hanzi HSK1 có > 1 pinyin variant**
  (ví dụ 了 `le|liao`, 哪 `na|ne|nei`, 和 `he|hu|huo`). Đây là lý do TL-211 bắt buộc kèm `pinyin`.
- **Từ có trong `hsk1.json` nhưng thiếu trong `Word`**: seed từ điển **không đọc** `hsk1.json`, nó
  đọc `parsed/final_words.json` và `createMany({ skipDuplicates: true })` — key hiệu lực là
  `(hanzi, pinyin)` (`backend/scripts/dictionary/seed.ts:20`, `:78-96`); khi map meaning/level mà
  không thấy `wordId` thì `continue` **im lặng** (`:147`). Dữ liệu: `hsk1.json` có **500 entry /
  497 hanzi**; `final_words.json` có **121 856** row, **530** row level HSK1, và **1 hanzi HSK1 vắng
  mặt** là `车上` (cụm 2 chữ, không phải headword) ⇒ không thể có `Word` row. Vì vậy script Pha 2
  phải **fail-fast** khi không tìm được `Word` theo `(hanzi, pinyin)` — không tự tạo `Word`
  (Word không có CMS route: `backend/src/modules/cms/cms.controller.ts` không có route `words`).
- **Kiểm chứng cho bài mẫu**: 20 từ của `lesson-01.json` đều tìm thấy trong `final_words.json`
  với `level = HSK1` và pinyin khớp (`/tmp/hsk-m29a/check.mjs`, §5).

### K-D — `dataSourceId` cho import (A.9 bắt buộc)

- **Chỉ có `GET /admin/cms/data-sources`**, không có POST/PATCH/PUT
  (`backend/src/modules/cms/cms.controller.ts:256-264`; service chỉ có `listDataSources` và
  `listMediaEligible` — `backend/src/modules/cms/data-sources.service.ts:35-63`, `:66-83`;
  hợp đồng `docs/api/api.md:671`).
- **Field bắt buộc** của `DataSource`: `code` (unique), `name`, `version`
  (`backend/prisma/schema.prisma:496-498`); unique phụ `(name, version)` (`:526`).
  `license`, `attribution`, `referenceUrl`, `contentHash`, `notes` là optional (`:499-505`) —
  nhưng `license` **bắt buộc nếu nguồn dùng cho media**: predicate `eligibleFor=media`
  (`backend/src/modules/cms/media-ingestion/media-ingestion.policy.ts:9-14`) và trigger snapshot
  media (`backend/prisma/migrations/20260813120000_media_provenance_provider_hardening/migration.sql:130-133`).
- **`dataSourceId` là bắt buộc trong body import**: `@IsInt @Min(1) @Max(INT4_MAX)`
  (`backend/src/modules/cms/dto/exercise-import.dto.ts:22-27`); preview kiểm tồn tại
  (`backend/src/modules/cms/exercise-import/exercise-import.service.ts:335-339`), commit khoá row
  `FOR UPDATE` (`:117-126`); ghi vào `ImportJob.dataSourceId` (`:235`) và `LessonExercise.dataSourceId`
  (`:274`). Import **không** kiểm `license`/`kind` (`grep license` trong `exercise-import/` = 0).
- **Đường tạo DataSource hiện có trong repo**:
  - Migration SQL forward, idempotent — đã dùng thật cho 8 nguồn từ điển:
    `INSERT INTO "DataSource" (...) VALUES (...) ON CONFLICT ("code") DO NOTHING`
    (`backend/prisma/migrations/20260810092000_p0_cms_provenance_import_audit/migration.sql:377-388`;
    ghi nhận ở `docs/PLAN.md:908`).
  - Test seed (chỉ DB disposable, guard `assertDisposableTestDatabase`):
    `backend/scripts/test/seed-frontend-admin-console.ts:111-120`, guard ở `:60`, npm script
    `test:seed:frontend-console` (`backend/package.json:59`).
  - **Không** có `prisma/seed.ts` hay block `prisma.seed`; **không** có route/service create.
- Ràng buộc: khi row đã bị `MediaIngestion` tham chiếu, các field
  `code/version/license/referenceUrl/attribution/contentHash` **immutable** (trigger
  `DataSource_media_provenance_guard`, `backend/prisma/migrations/20260813120000_media_provenance_provider_hardening/migration.sql:172-202`).
- **Cách tạo nguồn pilot:** đã chốt **Q178** — migration forward insert row pilot với
  `ON CONFLICT ("code") DO NOTHING` (chi tiết §4.2). Ba phương án bị loại: script one-off (không có
  migration history, dễ trỏ nhầm DB), nhét vào seed nội dung (trộn concern, seed đang publish
  placeholder), thêm endpoint (phá R21).

### K-E — Ràng buộc từng dạng bài tập + distractor R21

**Hợp đồng A.9** (`docs/api/api.md:726-737`):

| `type` | `content` | `answer` |
| --- | --- | --- |
| `mcq` | `{ options: [{ id, text }] }`, **2–100** phần tử, `id` không trùng | `{ optionId }`, phải là một `id` trong `content.options` |
| `fill_blank` | `{}` (exact-key: không field nào khác) | `{ acceptedTexts: string[] }` **1–100** + `caseSensitive?` boolean |
| `arrange_sentence` | `{ tokens: [{ id, text }] }`, 2–100, `id` không trùng | `{ tokenIds }` đủ mọi token, không trùng, **thứ tự = đáp án đúng** |
| `matching` (Pha G4b) | `{ pairs: [{ id, left, leftReading?, right }] }`, **3–5** cặp, `id` không trùng, `left`/`right` không rỗng, không trùng chữ giữa các cặp, `left` ≤ 32, `leftReading` ≤ 64, `right` ≤ 80 ký tự | `{}` (cặp đúng chính là `content.pairs`) |

Field chung: `id` 1–128 ký tự không khoảng trắng; `text`/`prompt` 1–4096; `explanation` ≤ 4096;
`orderIndex` 1–1 000 000 (`docs/api/api.md:726-728`).

**Validator** (`backend/src/common/validation/lesson-exercise-authoring.validator.ts:6-11`):
`maxStringLength 4 096`, `maxArrayLength 100`, `maxJsonBytes 65 536`, `maxDepth 8`; thêm
`orderIndex` 1..1 000 000 (`:13-16`). Áp dụng: depth (`:274-282`), canonical bytes (`:284-300`),
exact-key top-level (`:66-73`) và theo type (`:146`, `:163`, `:179`, `:181`, `:215`, `:232`),
`required_field` (`:74-76`), stable-id regex `^[\p{L}\p{N}][\p{L}\p{N}._:-]*$` (`:382-394`),
array min/max (`:347-366`). **20 từ và 8+ bài tập không vi phạm giới hạn nào**: 8 row < 100 row
tối đa của import (`backend/src/modules/cms/exercise-import/exercise-import.constants.ts:1`;
`backend/src/modules/cms/dto/exercise-import.dto.ts:42-43`). Mỗi exercise được validate độc lập
nên không cộng dồn.

**Đính chính quan trọng:** API **không** yêu cầu ≥ 4 lựa chọn — validator chỉ chặn `< 2` options
(`lesson-exercise-authoring.validator.ts:147`) và `< 2` tokens (`:216`). Con số "≥ 4 mục" của R21
là ràng buộc **phía script sinh dữ liệu**, không phải lỗi server.

**Distractor cùng Level theo R21** (`docs/PLAN.md:752`, nguyên văn):
"Script ngoài sinh file import bài tập nháp (mcq, arrange_sentence, listening_choice) từ
Word/LessonWord; distractor cùng Level, thiếu ≥ 4 mục thì báo lỗi; đi qua revision → review →
publish đã có, không thêm endpoint".

Cách hiểu và cách kiểm trong script (thiết kế, repo chưa có code distractor — `grep distractor`
chỉ ra `docs/PLAN.md:752` và `docs/archive/PRODUCT_IMPLEMENTATION_MASTER_PLAN.md:730`):

1. "Cùng Level" neo vào `WordLevel.levelId` của Level đích (`backend/prisma/schema.prisma:891-904`) —
   HSK1 là `Level.code = 'HSK1'`.
2. Candidate hợp lệ = `WordLevel` của Level đó ⋈ `Word` `published` + `deletedAt IS NULL`
   (`backend/src/common/policies/lesson-readiness.policy.ts:3-11`). **Được dùng cả từ đang có
   trong bài** (`LessonWord` của lesson đích) — R21 chỉ đòi "cùng Level"; điều kiện duy nhất là
   **không trùng đáp án** và không trùng nhau trong cùng một câu.
3. Sinh `id` cho option theo stable-id (gợi ý `w<wordId>`), không trùng trong cùng exercise.
4. **Thiếu < 4 candidate ⇒ báo lỗi, không sinh câu.** Script phải tự đếm và fail-closed *trước*
   `exercise-imports/preview`; server không enforce ngưỡng 4.
5. `arrange_sentence` không có distractor — chỉ là hoán vị token. Hai điều kiện bắt buộc:
   `content.tokens` phải **xáo trộn** (UI render token đúng thứ tự trong `content`,
   `frontend/src/features/learner-lesson/lesson-player.tsx:795`) và `id` token **không được sắp**
   theo thứ tự đáp án (dùng id ngẫu nhiên như `tkn-q7`, `tkn-b2`, không dùng `t1, t2, t3`).
   Mỗi bài chỉ được có **đúng một** thứ tự đúng ngữ pháp.

**Shape row của import** (`backend/src/modules/cms/exercise-import/lesson-exercise-import.ts:47-58`):
`sourceKey` (bắt buộc, 1–128, không khoảng trắng — `:74`, `:231-244`), `lessonId` (bắt buộc — `:75`),
`topicId?` (`:76-79`), `orderIndex` (bắt buộc 1..1e6 — `:80`), `type`, `prompt`, `content`,
`answer`, `explanation?`, `mediaId?`; key lạ → `unknown_field` tại `$.$unknown` (`:70-72`).
`ImportBody`: `dataSourceId`, `fileName` 1–255, `rows` 1–100
(`backend/src/modules/cms/dto/exercise-import.dto.ts:20-46`; `docs/api/api.md:687-689`).

### K-F — Placeholder (M1.3)

**Nhận diện bằng code seed** (`backend/scripts/learning/seed-learning.ts`):

| Thuộc tính | Giá trị | Dòng |
| --- | --- | --- |
| Số bài/level | `LESSONS_PER_LEVEL = 5` | `:7` |
| Từ/bài | `WORDS_PER_LESSON = 20` | `:8` |
| Description | prefix `Temporary lesson for testing` + tên level | `:9`, `:115` |
| Slug lesson | `${levelSlug}-lesson-${n}` với `levelSlug` = `name` bỏ mọi ký tự không `[a-z0-9]` ⇒ `hsk1-lesson-1`…`hsk1-lesson-5` (không có gạch giữa `hsk` và `1`) | `:34-36`, `:113` |
| Title lesson | `${level.name} - Lesson ${n}` | `:114` |
| `orderIndex` lesson | 1..5 | `:131`, `:140` |
| Trạng thái | `status: 'published'`, `deletedAt: null` | `:132-133`, `:141` |
| Topic | 2/bài: `Vocabulary Overview` (ord 1) + `Practice Notes` (ord 2), published | `:149-163`; `seed-learning-topic.ts:24`, `:32` |
| Slug story | `${levelSlug}-story-${n}` (loop hardcode 2) | `:190`, `:195`, `:208` |
| Story gắn lesson? | **Không** — seed không set `lessonId` ⇒ story level-scoped | `:205-212` |

Số lượng suy ra từ code (không query DB): **7 Level × 5 = 35 Lesson** (`:112`),
**35 × 2 = 70 Topic** (`:149-163`), **7 × 2 = 14 Story** (`:190`), khớp `docs/PLAN.md:101`, `:214`.
`seed-detail.ts` nếu chạy sẽ tạo thêm `hsk-1-lesson-detail-test` + 1 Topic + 1 Story
(`backend/scripts/learning/seed-detail.ts:62-131`) và xung đột `orderIndex: 1` với placeholder
của HSK1 (`:70`, `:77` vs `@@unique([levelId, orderIndex])` `backend/prisma/schema.prisma:719`).

**API archive:**

- Lesson: `POST /api/v1/admin/cms/lessons/:lessonId/archive`, **không body**
  (`backend/src/modules/cms/cms.controller.ts:450-458`; `docs/api/api.md:621`).
- Topic: `POST /api/v1/admin/cms/topics/:topicId/archive`, **không body**
  (`backend/src/modules/cms/cms.controller.ts:524-532`; `docs/api/api.md:627`).
- **Story: KHÔNG có API archive — thực tế không có endpoint admin nào cho Story**
  (`grep -n "story" backend/src/modules/cms/cms.controller.ts` = 0 match; bảng A.8 chỉ có
  Lesson/Topic — `docs/api/api.md:613-627`; Story mutation xếp M5 — `docs/api/api.md:1444`).
- Không có route unarchive/restore cho bất kỳ entity nào trong CMS controller (`backend/src/modules/cms/cms.controller.ts` không có route restore; `cms.service.ts` không có hàm unarchive).

**Cascade:** archive là soft UPDATE đúng **1 hàng** (`status: 'archived'`, `deletedAt: now()`)
(`backend/src/modules/cms/cms.service.ts:487-495` lesson, `:756-764` topic). Không archive Topic con,
không xoá `LessonWord`, không chạm `Progress`. Các `onDelete: Cascade` trong schema
(`Topic.lesson` `backend/prisma/schema.prisma:747`, `LessonWord.lesson` `:913`, `Progress.lesson` `:1086`)
chỉ chạy khi hard delete — không có hard delete nào trong `backend/src` (`grep "\.lesson\.delete"` = 0),
và `LessonExercise.lesson` còn là `onDelete: Restrict` (`:1017`). Archive không kiểm tra progress
(`cms.service.ts:476-486`), archive lần 2 trả `idempotent: true` (`:485-491`).

**Ảnh hưởng learner đang có tiến độ trên placeholder:** `Progress` **được giữ nguyên** (không mất
dữ liệu) nhưng bài không truy cập được nữa:

- `GET /learning/lessons/:id` dùng `buildLessonReadyWhere` ⇒ 404 (`backend/src/modules/learning/learning.service.ts:112`, ném ở `:185`;
  `docs/api/api.md:353`).
- `POST /learning/lessons/:id/start` gọi `requirePublicLesson` **trước** khi đọc progress ⇒ 404
  "Lesson not found or not ready." (`backend/src/modules/learning/activity/lesson-activity.service.ts:159`, `:856-865`).
- Path/home ẩn progress khỏi lộ trình (`backend/src/modules/learning/path/learning-path.reader.ts:36-52`).
- API progress vẫn đọc được row (`lesson-activity.service.ts:669-672`, `:694-696`).
- Publish Topic của lesson đã archive trả 404 `Parent lesson not found.`
  (`backend/src/modules/cms/cms.service.ts:1067-1075`, gọi ở `:704`).
- Story placeholder **không** bị ảnh hưởng (level-scoped, `backend/src/modules/learning/learning.service.ts:237-242`)
  ⇒ 14 story "Temporary short story for …" vẫn public và **không thể archive** bằng API hiện có.

### K-G — Điều kiện publish Lesson

`LESSON_NO_PUBLISHED_CHILD` chỉ throw ở một chỗ: `assertLessonPublishReady`
(`backend/src/modules/cms/cms.service.ts:1078-1107`, throw `:1101-1106`), gọi từ
`publishLessonRevision` (`:435`).

Điều kiện đúng:

1. Level phải `published` + `deletedAt IS NULL` (`cms.service.ts:1084-1087`) → nếu không:
   `LESSON_LEVEL_NOT_PUBLISHED` (`:1095-1099`, `docs/api/api.md:656`).
2. `topicCount + storyCount > 0` với cả hai đếm theo `PUBLIC_CONTENT_WHERE`
   (`cms.service.ts:1088-1093`) → nếu không: `LESSON_NO_PUBLISHED_CHILD` (`:1101-1106`,
   `docs/api/api.md:657`).
3. Revision được yêu cầu là **latest** và review mới nhất `approved` — `decidePublishAction`
   (`backend/src/modules/cms/cms-workflow.ts:16-45`, throws `:24-29`, `:31-36`), gọi lại trong
   `publishLessonRevision` (`cms.service.ts:418-427`); `REVISION_NOT_LATEST` còn được kiểm ở
   `getRequestedLatestRevision` (`cms.service.ts:855-877`).
4. Entity chưa archive — `assertMutableEntity` (`cms.service.ts:1043-1054`, gọi `:405`).

Lưu ý: `Story` chỉ được đếm khi có `lessonId` (`cms.service.ts:1091-1093`), mà seed story có
`lessonId = null` ⇒ với lesson seed, `storyCount` luôn 0, chỉ Topic thỏa.

**Quan hệ thật và thứ tự publish.** `LessonExercise` có `lessonId` bắt buộc + `topicId?` optional
(`backend/prisma/schema.prisma:996-997`, FK `Restrict` `:1017-1018`); `Topic.lessonId` bắt buộc
(`:729`, `:747`).

- Exercise publish **không** đòi Topic/Lesson published — chỉ kiểm parent tồn tại
  (`backend/src/modules/cms/exercise-authoring.service.ts:639-660`, gọi `:416`).
- Topic publish chỉ kiểm lesson tồn tại, không kiểm published (`cms.service.ts:704`).
- Lesson publish **không** đếm exercise (`cms.service.ts:1088-1093`).

⇒ Thứ tự bắt buộc duy nhất là **≥ 1 Topic phải published trước khi publish Lesson**. Trình tự
khuyến nghị (để learner không thấy bài thiếu nội dung): **Topic → Exercise → Lesson**; đây là quy
ước vận hành, không phải ràng buộc cứng của server.

### K-H — Unique `slug` và `orderIndex`

- Lesson `slug` là **unique toàn cục** (`slug String @unique`, `backend/prisma/schema.prisma:691`;
  index `Lesson_slug_key` `backend/prisma/migrations/20260513095839_init_scale_ready/migration.sql:365`) —
  **không** phải `[levelId, slug]`.
- Lesson `@@unique([levelId, orderIndex])` (`backend/prisma/schema.prisma:719`;
  `20260513101532_refine_learning_indexes/migration.sql:22`).
- Topic `@@unique([lessonId, orderIndex])` (`backend/prisma/schema.prisma:759`; migration trên `:31`) —
  scope theo lesson, Topic không có slug.
- Story unique `slug` (`:774`); `orderIndex` chỉ là index thường (`:793-794`).
- Trùng unique → P2002 → `409 CONTENT_UNIQUE_CONFLICT` (`backend/src/modules/cms/cms-workflow.ts:60`,
  `backend/src/modules/cms/cms.service.ts:1147-1152`, `docs/api/api.md:658`).

**Placeholder đã archive vẫn chiếm `orderIndex` và `slug`.** Unique index chỉ gồm cột dữ liệu,
không có `WHERE deletedAt IS NULL` (migration `20260513101532`…`:22`, `:31`; `20260513095839`…`:365`);
archive là UPDATE chứ không DELETE (`cms.service.ts:487-495`); admin list không lọc `deletedAt`
(`cms.service.ts:172-183`; `backend/src/modules/cms/dto/admin-lessons-query.dto.ts:19-22`).
Ngược lại, chạy lại `seed:learning` (chỉ trên DB dev/test) sẽ **hồi sinh** placeholder đã archive (upsert theo slug rồi set
`status: 'published'`, `deletedAt: null` — `backend/scripts/learning/seed-learning.ts:123-134`).

**`orderIndex` cho pilot:** seed dùng 1..5 (`seed-learning.ts:131`, `:140`). Pilot dùng
**1001–1030** (nới từ 1001–1005 theo P8, PO 17/11/2026) (ngoài dải seed, vẫn ≤ `@Max(1_000_000)` — `backend/src/modules/cms/dto/create-lesson-revision.dto.ts:25-29`).
Không có kiểm tra "contiguous": path tự tính `position` từ index mảng đã lọc
(`backend/src/modules/learning/path/learning-path.policy.ts:68-69`, `:78`), unlock so sánh
`orderIndex` với previous ready (`backend/src/modules/learning/activity/lesson-activity.service.ts:800-814`).
Topic của lesson mới dùng 1,2,3 vì unique scope theo `lessonId`.

---

## 2. Định dạng file `lesson-NN.json`

Đường dẫn: `backend/content/pilot/hsk1/lesson-NN.json`, một file/bài, `"schemaVersion": 1` (TL-210).
Bài mẫu: `backend/content/pilot/hsk1/lesson-01.json`.

### 2.1 Cấu trúc

| Field | Kiểu | Bắt buộc | Ý nghĩa / ràng buộc |
| --- | --- | --- | --- |
| `schemaVersion` | int | ✔ | Phải `1`; script từ chối version khác |
| `lesson` | object | ✔ | Metadata bài học |
| `lesson.sourceKey` | string | ✔ | `pilot-hsk1:lNN` — định danh nội bộ của file (không gửi API, không phải `sourceKey` của exercise) |
| `lesson.levelCode` | string | ✔ | `"HSK1"`; script resolve `levelId` qua `GET /api/v1/levels` |
| `lesson.slug` | string | ✔ | kebab-case, **unique toàn cục**, phải khác `${levelSlug}-lesson-N` (TL-213). Mẫu: `hsk1-pilot-l01-chao-hoi-gioi-thieu` |
| `lesson.title` | string | ✔ | 1–200 (`LessonRevision`) |
| `lesson.description` | string | ✖ | ≤ 2000 |
| `lesson.orderIndex` | int | ✔ | 1..1 000 000; pilot dùng 1001–1030 (P8) (K-H) |
| `dataSource` | object | ✔ | `{ code, version }` — resolve sang `dataSourceId` qua `GET /admin/cms/data-sources` (K-D) |
| `words` | array | ✔ | Danh sách từ vựng; hiện **không có API** (K-B) — dữ liệu để review và để ghi theo phương án được chọn |
| `words[].hanzi` | string | ✔ | Phải có trong `hsk1.json` (TL-211) và trong bảng `Word` theo `(hanzi, pinyin)` (K-C) |
| `words[].pinyin` | string | ✔ | Có dấu thanh; dùng để phân biệt đồng tự (TL-211) |
| `words[].meaningVi` | string | ✔ | Nghĩa tiếng Việt ngắn — **người kiểm lại** |
| `words[].example` | object | ✔ | `{ hanzi, pinyin, meaningVi }`; câu ví dụ gốc, chỉ dùng từ HSK1 |
| `topics` | array | ✔ | ≥ 1 `vocabulary`; khuyến nghị có `grammar` hoặc `key_text` |
| `topics[].key` | string | ✔ | Định danh cục bộ trong file (`t01`…); dùng để nối exercise → topic |
| `topics[].type` | enum | ✔ | `vocabulary \| grammar \| key_text \| quiz \| ai_speaking` (`backend/prisma/schema.prisma:95-101`) |
| `topics[].title` | string | ✔ | 1–200 |
| `topics[].subtitle` | string | ✖ | ≤ 500 |
| `topics[].orderIndex` | int | ✔ | 1..1e6, unique theo lesson |
| `topics[].isPremium` / `isLocked` | boolean | ✔ | `TopicRevision` bắt buộc 2 field này |
| `topics[].content` | array block | ✔ | Chỉ dùng block learner hợp lệ theo K-A (xem 2.2) |
| `exercises` | array | ✔ | ≥ 8 bài, có đủ 3 loại `mcq \| fill_blank \| arrange_sentence` (Q173); `matching` được thêm, không bắt buộc (Pha G4b) |
| `exercises[].sourceKey` | string | ✔ | `pilot-hsk1:lNN:eNN` (TL-212), cố định qua các lần chạy, ≤ 128 ký tự không khoảng trắng |
| `exercises[].topicKey` | string \| null | ✔ | Trỏ tới `topics[].key`; `null` = exercise độc lập của lesson |
| `exercises[].type` | enum | ✔ | `mcq`, `fill_blank`, `arrange_sentence` (Q173) hoặc `matching` (Pha G4b); content `matching` kiểm bằng đúng `validateMatching` của CMS (`backend/src/common/validation/lesson-exercise-authoring.validator.ts`), lỗi báo mã `matching_invalid`. Ví dụ: `{"sourceKey":"pilot-hsk1:l02:e11","topicKey":null,"type":"matching","prompt":"Ghép chữ Hán với nghĩa.","content":{"pairs":[{"id":"pair-ni","left":"你","right":"bạn"},{"id":"pair-wo","left":"我","right":"tôi"},{"id":"pair-hao","left":"好","right":"tốt"}]},"answer":{},"explanation":"Mỗi chữ Hán đi với đúng một nghĩa.","orderIndex":11}` |
| `exercises[].prompt` | string | ✔ | 1–4096 |
| `exercises[].content` | object | ✔ | Theo bảng A.9 cho từng type (K-E) |
| `exercises[].answer` | object | ✔ | Theo bảng A.9 |
| `exercises[].explanation` | string | ✔ (pilot) | ≤ 4096, tiếng Việt |
| `exercises[].orderIndex` | int | ✔ | 1..1e6; `LessonExercise` **không** có unique `(lessonId, orderIndex)` (`backend/prisma/schema.prisma:1028-1039`) nên script phải tự giữ duy nhất |
| `review` | object | ✔ | `{ status: "draft", requiredChecks: string[], notice: string, notes: [] }` — nơi người duyệt ghi chú; `status` luôn `draft` cho tới khi người approve (Q172) |

### 2.2 Block nội dung được phép trong `topics[].content`

Theo K-A, **không block type nào đang được learner render**. File mẫu chỉ dùng 2 loại tồn tại
trong dữ liệu và nằm trong đường đi qua `TopicSnapshot.content`:

| `type` | Field | Trạng thái |
| --- | --- | --- |
| `text` | `value` | Nằm trong union DTO (`backend/src/modules/learning/dto/topic-response.dto.ts:7-9`) |
| `vocabulary_list` | `value: "lesson_words"` | Đúng shape seed (`backend/scripts/learning/seed-learning.ts:44-47`) nhưng **ngoài union DTO** — thiếu trong `topic-response.dto.ts:5-19`; cần bổ sung khi làm UI (xem §4.3) |

Nội dung ngữ pháp/hội thoại đặt trong các block `text` (mỗi điểm 1 block) để không phát minh type
mới khi chưa có renderer. Đây là quyết định **Q175** — xem §4.3 cho hệ quả và mốc M2.5f.

### 2.3 Ánh xạ sang API

| File | API | Ghi chú |
| --- | --- | --- |
| `lesson.levelCode` | `levelId` cho `CreateLesson` | resolve qua `GET /api/v1/levels` (public, chỉ trả Level published — `backend/src/modules/learning/learning.service.ts:36-43`) |
| `lesson.{title, description, orderIndex, slug}` | `CreateLesson` = `LessonRevision` + `levelId` (`docs/api/api.md:632`) | `POST /admin/cms/lessons` |
| `topics[i].{title, subtitle, type, content, orderIndex, isPremium, isLocked}` | `CreateTopic` = `TopicRevision` + `lessonId` (`docs/api/api.md:634-635`) | `POST /admin/cms/topics` |
| `topics[i].key` | — | không gửi API; resolve sau khi tạo (lessonId + orderIndex) |
| `exercises[j]` | `ImportBody.rows[]` (`backend/src/modules/cms/exercise-import/lesson-exercise-import.ts:47-58`) | `sourceKey, lessonId, topicId, orderIndex, type, prompt, content, answer, explanation` |
| `dataSource.{code, version}` | `ImportBody.dataSourceId` | resolve qua `GET /admin/cms/data-sources` (paging) |
| `words[]` | **không có API** (K-B) | xử lý theo §4.1 |
| `review` | — | không gửi API; trạng thái draft nằm ở DB (`ContentStatus.draft` — `backend/prisma/schema.prisma:22-26`) |

---

## 3. Trình tự gọi API của script Pha 2

Script: `backend/scripts/content/import-pilot-content.ts` (Pha 2 đã tạo), chạy bằng
`npm run content:import:pilot -- --file <path> [--dry-run]` trong `backend/`, nhận đường dẫn file
JSON + biến môi trường `API_BASE_URL`, `ADMIN_TOKEN`, `DATABASE_URL` **từ environment của tiến
trình** (không đọc/ghi `.env`, không hard-code token).

### 3.1 Các bước

| # | Bước | Endpoint | Idempotent? | Ghi chú |
| --- | --- | --- | --- | --- |
| 0 | Preflight | `GET /api/v1/levels`, `GET /admin/cms/data-sources`, `GET /admin/cms/lessons?search=<slug>` | đọc | Fail-fast nếu thiếu Level HSK1 / DataSource / slug đã tồn tại ở trạng thái không mong muốn |
| 1 | Tạo Lesson draft | `POST /admin/cms/lessons` | **Không** (`data.idempotent: false` trong hợp đồng `docs/api/api.md:617`) | Idempotent do script: nếu `search` thấy slug ⇒ dùng lại `lessonId`, không tạo mới |
| 2 | Tạo Topic draft | `POST /admin/cms/topics` (mỗi topic) | **Không** | Idempotent do script (TL-217): đọc `GET /admin/cms/lessons/:id` → `topics[]`; chỉ dùng lại `topicId` khi **khớp slug/title VÀ `status = draft`**; khác đi ⇒ fail-fast, **không** dùng lại theo `orderIndex` đơn thuần |
| 3 | Preview exercise | `POST /admin/cms/exercise-imports/preview` | đọc (không ghi DB) | Trả `previewHash`, `validRows`, `errors[]`; script **dừng** nếu `invalidRows > 0`, **trừ** trường hợp ở §3.3 (mọi lỗi là `source_key_already_exists`) |
| 4 | Commit exercise | `POST /admin/cms/exercise-imports` + `previewHash` + `Idempotency-Key` | **Có** | replay cùng key + cùng payload ⇒ `idempotent: true`, không nhân bản |
| 5 | Ghi `LessonWord` (Q179) | Prisma transaction + `SELECT … FOR UPDATE` | **Có** (`upsert` theo `(lessonId, wordId)`) | Chỉ ghi khi lesson `draft`; khác ⇒ fail-fast (§4.1) |
| 6 | Kiểm chứng | `GET /admin/cms/lessons/:id`, `GET /admin/cms/exercises?lessonId=` | đọc | Xác nhận mọi bản ghi `draft`, đếm đúng 3 topic / 10 exercise |
| 7 | Gán bài vào khoá (ADR-009 C2; từ C4 tự động) | Trước C4: `npm run content:course:backfill` (backend, `DATABASE_URL` của môi trường). Từ C4 (runbook §44): không cần | **Có** | Trước C4, bài mới tạo chưa có `courseUnitId`; script gán vào unit của Level trong khoá `HSK3_TOPIC`, chạy `-- --dry-run` trước, exit khác 0 nghĩa là còn bài thiếu unit (runbook §34). Từ C4 trigger DB gán ngay lúc tạo bài; bước này chỉ còn để kiểm |

`GET /admin/cms/lessons?search=` khớp `title`/`slug` kiểu `contains` không phân biệt hoa thường
(`backend/src/modules/cms/cms.service.ts:176-184`), nên script **phải tự so khớp tuyệt đối** `slug`
và dừng nếu có > 1 kết quả.

### 3.2 `Idempotency-Key`

Pattern bắt buộc của backend: `[A-Za-z0-9][A-Za-z0-9._:-]*`, dài 8–128, thiếu/sai → 422
(`backend/src/modules/cms/exercise-import/exercise-import.service.ts:581-592`;
`docs/api/api.md:692-694`). Preview hash là sha256 canonical của
`{contractVersion, dataSourceId, fileName?, rows, errors}` (`backend/src/modules/cms/exercise-import/lesson-exercise-import.ts:145-166`).

Công thức (TL-216) — **cố định theo intent, không theo lần chạy**; các thành phần nối bằng ký tự
ngăn cách cố định (`\n`) hoặc hash trên `canonicalJson` để không phụ thuộc thứ tự khoá:

```
key = `pilot-import:v1:${lessonSourceKey}:` +
      sha256(canonicalJson([dataSourceId, fileName, rows])).slice(0,16)
```

- Cùng nội dung ⇒ cùng key ⇒ chạy lại là replay, không nhân bản.
- Key phải ổn định giữa các máy/phiên: chỉ phụ thuộc `dataSourceId`, `fileName`, canonical rows và
  `sourceKey` bài — không phụ thuộc thời gian, `uuid`, hay thứ tự duyệt Map.
- **Replay chỉ hợp lệ với cùng tài khoản admin** (TL-216): cùng key + cùng payload nhưng khác
  tài khoản ⇒ `409` vì service so `existing.createdById !== actor.id`
  (`backend/src/modules/cms/exercise-import/exercise-import.service.ts:139-143`). CMS **không có**
  route đọc `ImportJob`, nên nếu script muốn pre-check thì đọc bảng `ImportJob` bằng Prisma client
  (cùng đường với Q179); nếu không pre-check thì coi `409` là điểm dừng và báo người chạy.
- **Bài đã nhập chỉ sửa qua revision CMS** (`POST /admin/cms/exercises/:exerciseId/revisions`,
  `backend/src/modules/cms/cms.controller.ts:295`). Nhập lại chỉ dành cho row có `sourceKey`
  **mới**; row cũ sẽ trả `SOURCE_KEY_ALREADY_EXISTS` (422, `docs/api/api.md:707`).
- Header `Idempotency-Key` chỉ tồn tại trong phạm vi CMS: ngoài `exercise-imports` chỉ có media
  ingestion đọc header này (`backend/src/modules/cms/cms.controller.ts:140-178`); create/revision/
  review/publish của Lesson/Topic **không** nhận key.

### 3.3 Chạy lại sau khi lỗi giữa chừng

| Đã xong trước khi lỗi | Trạng thái DB | Lần chạy lại |
| --- | --- | --- |
| Chưa tạo gì | trống | Chạy lại bình thường |
| Đã tạo Lesson | 1 lesson `draft` | Preflight tìm thấy slug ⇒ dùng lại `lessonId`; nếu lesson `published`/`archived` ⇒ **dừng và báo**, không sửa (tránh đè bài đã duyệt) |
| Đã tạo 1–2 Topic | lesson có 1–3 topic | Bước 2 đọc `topics[]` của lesson, khớp theo `orderIndex`; chỉ tạo topic còn thiếu. Không tạo trùng vì `@@unique([lessonId, orderIndex])` |
| Import commit xong nhưng script chết trước bước 6 | exercises `draft`, `ImportJob` đã có | Chạy lại bước 3–4 với **cùng payload** ⇒ cùng `previewHash` + cùng key ⇒ `idempotent: true`, không nhân bản |
| Import đang dở (timeout/503) | không rõ | Backend hứa retry được với cùng key (`docs/api/api.md:718`); script retry tối đa 2 lần với cùng key rồi dừng và in hướng dẫn kiểm tra |

**Luật bỏ qua điểm dừng (TL-216).** Nếu preview trả `invalidRows > 0` nhưng **mọi** lỗi đều là
`source_key_already_exists`, hoặc DB đã có `ImportJob` cùng `Idempotency-Key` cho cùng
`dataSourceId` + cùng tài khoản admin, thì script **không dừng**: gọi `commit` với **đúng key và
đúng `previewHash` cũ** để nhận `idempotent: true`. Mọi trường hợp khác (kể cả khác tài khoản
admin) vẫn dừng và báo.

Nguyên tắc: **mọi bước ghi đều phải kiểm trạng thái trước khi ghi**; script không bao giờ
`DELETE`, không bao giờ sửa bản ghi không do pilot tạo, và dừng ngay nếu gặp bản ghi đã `published`.

---

## 4. Quyết định thi hành cho Pha 2

Các câu hỏi của vòng khảo sát trước đã được chốt (bảng quyết định ở đầu tài liệu). Mục này ghi
cách thi hành + bằng chứng, để Pha 2 không phải quyết định lại.

### 4.1 Q179 — Ghi `LessonWord` bằng script Prisma có guard

`LessonWord` không có revision, không có `status`, không có API admin (K-B), nên đây là chỗ duy
nhất phải ghi thẳng DB ngoài CMS. Cách thi hành đã chốt:

1. Mở transaction và khoá hàng lesson ngay:
   `SELECT id, status, "publishedAt", "deletedAt" FROM "Lesson" WHERE id = $1 FOR UPDATE`.
2. Chỉ ghi khi `status = 'draft'` **và** `"publishedAt" IS NULL` **và** `"deletedAt" IS NULL`;
   khác đi ⇒ **fail-fast**, không ghi gì. Đây là guard chống đè bài đã duyệt.
3. `lessonWord.upsert` theo unique `(lessonId, wordId)` (`backend/prisma/schema.prisma:918`) với
   `orderIndex` lấy theo đúng thứ tự trong file nguồn, không theo thứ tự query DB.
4. (tuỳ chọn, khuyến nghị) Ghi `AuditLog` (`backend/prisma/schema.prisma:1334-1352`):
   `action = 'lesson_word.import_pilot'`,
   `correlationId` = hash file nguồn, `afterSummary` = số từ + hash.
5. Sau transaction, đọc lại lesson để xác nhận vẫn `draft`.
6. **Danh sách từ của bài nằm trong checklist của người duyệt** (Q179) — khớp
   `review.requiredChecks` trong file JSON.

Giới hạn đã biết: không có revision cho `LessonWord` (`ContentEntityType` không có `lesson_word`,
`backend/prisma/schema.prisma:144-155`), nên `AuditLog` chỉ là log tự ghi, không phải source of
truth. Hai phương án bị loại: **(b)** thêm endpoint CMS — phá R21 ("không thêm endpoint",
`docs/PLAN.md:752`), phải sửa `backend/openapi.json` + `docs/api/api.md` + DTO/test; **(c)** không
ghi `LessonWord` mà đưa từ vào `Topic.content` — đúng workflow nhưng `wordCount` = 0 nên row
"Từ vựng" biến mất (`frontend/src/features/learner-lesson/lesson-sections.ts:59-67`). Ghi lại để
M5 xem lại khi Story/Word có CMS mutation.

### 4.2 Q178 — `DataSource` pilot tạo bằng migration forward

Chỉ có `GET /admin/cms/data-sources` (K-D), nên nguồn phải tạo bằng dữ liệu. **Đã chốt (a):**
migration forward `INSERT INTO "DataSource" (...) VALUES (...) ON CONFLICT ("code") DO NOTHING`,
đúng pattern 8 nguồn từ điển
(`backend/prisma/migrations/20260810092000_p0_cms_provenance_import_audit/migration.sql:377-388`):
idempotent theo `code` unique (`backend/prisma/schema.prisma:496`), có migration history, không
thêm endpoint.

- Giá trị: `code = HSK30_PILOT_ORIGINAL_V1`, `version = 1.0.0`,
  `name = HSK 3.0 pilot content (AI-authored)`, `license`/`attribution` ghi "nội dung gốc do AI
  soạn cho HSK 3.0 APP (Q172)". File JSON dùng đúng `code`/`version` này.
- `DataSource` **không có field `kind`**; `license`/`attribution` nullable ở DB nhưng bắt buộc nếu
  nguồn dùng cho media (`backend/src/modules/cms/media-ingestion/media-ingestion.policy.ts:9-14`).
- Field provenance immutable sau khi bị media tham chiếu (trigger
  `backend/prisma/migrations/20260813120000_media_provenance_provider_hardening/migration.sql:172-202`) ⇒ giá trị phải
  trung thực ngay từ migration đầu.
- Phương án (b) script one-off và (d) thêm endpoint bị loại: (b) không có migration history, dễ
  trỏ nhầm DB; (d) phá R21.

### 4.3 Q175 — Block nội dung: giữ `text` + `vocabulary_list`, chờ M2.5f

Người học hiện **chưa thấy nội dung topic** (K-A): renderer thuộc **M2.5f**, cùng việc thêm
`vocabulary_list` vào union `TopicContentBlock`
(`backend/src/modules/learning/dto/topic-response.dto.ts:5-19` đang thiếu loại này). Vì vậy:

- Định dạng file giữ đúng 2 block `text` và `vocabulary_list` (Q175); không phát minh block mới.
- Nội dung ngữ pháp/hội thoại đặt trong các block `text`.
- Trước M2.5f chỉ kiểm được dữ liệu đã lưu + API trả về, **chưa** kiểm được "học viên nhìn thấy gì".

### 4.4 Q177 — Story placeholder chờ M5.4

14 story `${levelSlug}-story-N` đang `published` và **không thể archive**: CMS chưa có route Story
(`docs/api/api.md:1444` xếp M5). Đã chốt: **không thao tác DB trực tiếp với Story**; chờ **M5.4**
khi CMS Story có archive. Đây là phần chưa xử lý được của M1.3, phải ghi nhận khi PO duyệt danh
sách archive ở Pha 3.

### 4.5 Q176 + Q194 — Luật bài tập

- **Q176:** `mcq` đúng **4 option** = 1 đáp án + 3 distractor. Server chỉ enforce ≥ 2 options
  (`backend/src/common/validation/lesson-exercise-authoring.validator.ts:147`), nên ngưỡng 4 là
  ràng buộc phía script/preview.
- Option `mcq` là **một từ HSK1** (chữ Hán), không dùng câu đầy đủ hay nghĩa tiếng Việt; distractor
  khi đặt vào ô trống **không được** tạo câu đúng ngữ pháp.
- **Q194:** `fill_blank.acceptedTexts` có 3 dạng cho mỗi đáp án: chữ Hán, pinyin có dấu, pinyin
  không dấu viết liền chữ thường — ví dụ `["高兴", "gāoxìng", "gaoxing"]`; prompt ghi
  "(gõ chữ Hán hoặc pinyin)" và dùng ô trống thống nhất `___`.
- **R21 distractor:** lấy từ cùng Level (`WordLevel.levelId`), **được dùng cả từ trong bài**, chỉ
  không trùng đáp án và không trùng nhau trong cùng câu.
- `arrange_sentence` không có distractor: mỗi bài chỉ được có **đúng một** thứ tự đúng ngữ pháp,
  và `id` token không được sắp theo thứ tự đáp án.

### 4.6 Ghi chú nhỏ đã chốt

1. `orderIndex` pilot = **1001–1030** (TL-214, nới theo P8); file mẫu dùng 1001.
2. `words[].pinyin` lưu có dấu thanh (dạng hiển thị). Khi resolve `Word`, chuẩn hoá đúng như
   `normalizePinyin` (`backend/src/common/utils/normalize-pinyin.ts`: bỏ số thanh, trim, lowercase,
   `ü → u:`, gộp khoảng trắng) rồi so **sau khi bỏ hết khoảng trắng** (`Word.pinyin` lưu
   `"xue sheng"`); pipeline từ điển giữ một pinyin cho mỗi `(hanzi, pinyin bỏ dấu)` (TL-218).
   Lệch ⇒ fail-fast, không tự ánh xạ.
3. Giới hạn của `BoundedJsonPayload` (100 000 byte/depth 20) áp cho **từng `content`**, không phải
   toàn file JSON.
4. `sourceKey` của exercise phải khớp regex stable-id của validator
   (`^[\p{L}\p{N}][\p{L}\p{N}._:-]*$`, `backend/src/common/validation/lesson-exercise-authoring.validator.ts:382-394`),
   không khoảng trắng, ≤ 128 ký tự.
5. Endpoint chi tiết bài có **2 alias**: `GET /lessons/:id` và `GET /learning/lessons/:id`
   (`docs/api/api.md:353`).

---

## 5. Bài mẫu `lesson-01.json` và tự kiểm

**Nội dung:** chủ đề "Chào hỏi và giới thiệu bản thân"; 20 từ HSK1 (mỗi từ có `hanzi`,
`pinyin` có dấu thanh, `meaningVi`, 1 câu ví dụ gốc + pinyin + dịch); 3 topic (`vocabulary`,
`grammar`, `key_text`); 10 bài tập = 4 `mcq` + 3 `fill_blank` + 3 `arrange_sentence`; mỗi bài có
`explanation` tiếng Việt; khối `review` ghi rõ **pinyin và nghĩa tiếng Việt phải được người kiểm
lại** trước khi approve.

Bài 01–25 theo `content/hsk1/curriculum.json`: mỗi bài 20 từ, riêng bài ôn 25 có 18 từ
(`PILOT_CONTENT_LIMITS.wordsPerLessonOverride`). Một từ không được dùng ở hai bài; chữ đa âm
khác pinyin là hai từ khác nhau (地 de ở bài 23, 地 dì ở bài 25).

**Tự kiểm (từ Pha 2 — TL-223):** luật của `/tmp/hsk-m29a/check.mjs` (Pha 1/1b) đã được chuyển
thành test **trong repo**, không còn phụ thuộc `/tmp`:

| Thành phần | Đường dẫn |
| --- | --- |
| Validator dùng chung (test + script nạp) | `backend/src/modules/content-pilot/pilot-content.validator.ts` |
| Test Jest unit, không cần DB | `backend/src/modules/content-pilot/pilot-content.validator.spec.ts` |
| Fixture hỏng (84 file) cho 84 mã lỗi; 5 mã còn lại (4 `cross_lesson_*` + `word_level_mismatch`) kiểm bằng test tổng hợp — tổng 89 mã | `backend/test/fixtures/pilot-content/broken/<mã-lỗi>.json` |

Test đọc **mọi** `backend/content/pilot/hsk1/lesson-NN.json` (hiện `lesson-01`…`lesson-05`) và kiểm
cả luật liên file: 100 từ HSK1 không lặp giữa 5 bài, `slug`/`orderIndex`/`sourceKey` không trùng.
Mỗi fixture trong `broken/` mô tả **một** lỗi áp lên `lesson-01.json` thật, tên file = mã lỗi mà
test phải bắt; nhờ vậy mỗi mã lỗi có bằng chứng tái lập được trong CI.

Lệnh chạy (từ `backend/`):

```bash
npx jest pilot-content.validator.spec
```

Luật giữ nguyên từ `check.mjs`: `hanzi` ∈ `hsk1.json`; đúng 20 từ không trùng; `pinyin` khớp **dấu
thanh** với `parsed/final_words.json` sau khi chuẩn hoá như `normalizePinyin`; từ có trong
`final_words.json` với `level = HSK1`; câu ví dụ chỉ dùng chữ Hán thuộc HSK1; ≥ 2 topic có
`vocabulary` + (`grammar`|`key_text`); block chỉ `text`/`vocabulary_list`; ≥ 8 bài, ≥ 3 loại,
không `listening_choice`/`speaking_repeat`; `mcq` ≥ 4 option, `optionId` ∈ options, option chữ Hán
phải là từ HSK1, và **mỗi vị trí đáp án chỉ dùng 1 lần** trong bài (Q176); `fill_blank.acceptedTexts`
có đủ chữ Hán + pinyin có dấu + pinyin không dấu (Q194) và ô trống thống nhất `___`;
`arrange_sentence.tokenIds` là hoán vị đủ token, **id không lộ thứ tự đáp án**, `content.tokens` đã
xáo; `id` không trùng/không khoảng trắng; mọi string ≤ 4096; payload mỗi bài ≤ 65 536 byte, depth
≤ 8; `sourceKey` đúng `pilot-hsk1:lNN:eNN`; slug không trùng mẫu placeholder.

**Ngoại lệ có bằng chứng (Pha 2 — TL-224):** luật `pinyin_without_tone` chỉ áp cho
pinyin **không khớp** reading thanh nhẹ trong repo — 的 có `pinyin_tone = de5`, thanh nhẹ nên
pinyin chuẩn `de` không có dấu thanh để viết. Ngoại lệ hẹp này không nới lỏng kiểm tra vì
`pinyin_tone_mismatch` vẫn bắt mọi pinyin sai thanh. Đây là **TL-224** trong dải mã của M2.9a
(TL-224…TL-229), do Tech Lead cấp.

Kết quả (2026-11-02, 5 file): `96 tests passed`, `0 lỗi`; bản cố ý sai của Pha 1 vẫn bị bắt 20 lỗi
và nay mỗi mã lỗi có fixture riêng trong repo.

---

## 6. Kiểm chứng và giới hạn của tài liệu

- **Không kết nối DB dev**, không chạy seed, không đọc `.env`. Mọi con số về dữ liệu lấy từ file
  trong repo: `backend/scripts/dictionary/raw/hsk1.json` (500 entry / 497 hanzi),
  `backend/scripts/dictionary/parsed/final_words.json` (121 856 row; 530 row HSK1; 1 hanzi HSK1
  `车上` không có row; 29 hanzi HSK1 có > 1 pinyin).
- Số placeholder (35/70/14) suy ra từ code seed × 7 Level (`docs/PLAN.md:135`), khớp
  `docs/PLAN.md:101`, `:214` — **chưa xác minh trạng thái DB dev**.
- **Chưa xác minh:** hàng `Word` thật trong DB dev có đủ 500 HSK1; row `DataSource` pilot đã tồn
  tại chưa; DataSource nào đang được UI import liệt kê.
- Mọi endpoint trong tài liệu là endpoint **đã có trong code**; Pha 2 không thêm endpoint nào.
  Pha 2 đã thêm: migration forward `backend/prisma/migrations/20261102150000_pilot_content_data_source`
  (Q178, `ON CONFLICT ("code") DO NOTHING`), module `backend/src/modules/content-pilot/` (validator
  TL-223 + script Q179/TL-216) và CLI `backend/scripts/content/import-pilot-content.ts`
  (`npm run content:import:pilot`).
- Script nạp chỉ được chạy trên database disposable khi kiểm thử (`TEST_DATABASE_URL`, tên kết thúc
  `test|e2e|verify|disposable|hardening`); Pha 3 mới chạy trên DB dev theo kế hoạch của PO.
- Index dùng chung với hai session khác trên cùng checkout, nên `git diff --cached` có thể chứa
  file ngoài task. Commit của task này dùng `git commit -- <path>` (TL-222) để chỉ ghi 2 file của
  M2.9a; không dùng `git add -A`/`git add .`.
- Số dòng `file:line` được đối chiếu với **HEAD của repo** tại thời điểm viết (commit `0fc94a6`).
  Ba session cùng làm trên một checkout, nên nếu HEAD đổi thì phải kiểm lại trước khi dùng số dòng
  làm bằng chứng.

## 7. Quy trình Pha 3 cho PO (dự kiến — chưa chạy)

Điều kiện vào: Pha 2 xong (script nạp + 5 file nội dung + migration `DataSource`), DB dev có
backup, `ADMIN_TOKEN` của tài khoản admin. Mọi bước đọc trước, ghi sau; mỗi bước in kết quả để PO
đối chiếu.

**Thứ tự đã chốt (PO, Pha 1b):** nhập + review + approve bài pilot **TRƯỚC**; chỉ khi bài pilot
sẵn sàng publish mới **archive 5 lesson placeholder HSK1 và publish bài pilot trong cùng một lượt
thao tác**. Lý do: HSK1 không có khoảng trống nội dung, và **Q18 — khoá bài tuần tự**
(`docs/product/learner-ui-decisions.md:36`: "bài sau mở khi bài liền trước xong") khiến bài pilot
(`orderIndex` 1001) bị chặn sau 5 placeholder nếu publish khi placeholder còn `published`.

### Bước 1 — Dry-run, lập danh sách placeholder cần archive (chỉ đọc)

```bash
# 1.1 Danh sách Level + id
curl -s "$BASE/api/v1/levels" -H "Authorization: Bearer $ADMIN_TOKEN"

# 1.2 Toàn bộ lesson của HSK1 (kèm status) — lọc client-side theo dấu hiệu placeholder
curl -s "$BASE/api/v1/admin/cms/lessons?levelId=$HSK1_LEVEL_ID&limit=100&page=1" \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# 1.3 Với từng lesson nghi placeholder: lấy topics (KHÔNG có content) để đối chiếu tiêu đề seed
curl -s "$BASE/api/v1/admin/cms/lessons/$LESSON_ID" -H "Authorization: Bearer $ADMIN_TOKEN"
```

Tiêu chí nhận diện (K-F): `slug` khớp `^hsk1-lesson-[1-5]$`, `description` bắt đầu
`Temporary lesson for testing`, `title` khớp `HSK1 - Lesson N`, topic là
`Vocabulary Overview` / `Practice Notes`. Kỳ vọng: **5 lesson + 10 topic**, `status = published`.

Xuất bảng `slug | lessonId | title | status | topicIds` để PO duyệt ở bước 2.

### Bước 2 — PO duyệt danh sách archive

PO (hoặc reviewer PO chỉ định) ký duyệt danh sách ở bước 1. **Không archive gì trước khi có duyệt
bằng văn bản** (Q174). Ghi chú bắt buộc trong biên bản: 14 Story placeholder **không archive được**
và chờ M5.4 (Q177).

### Bước 3 — Import nội dung draft

```bash
cd backend
# Xem trước: chỉ kiểm, không ghi DB
npm run content:import:pilot -- --file content/pilot/hsk1/lesson-01.json --dry-run

# Ghi thật: tạo Lesson draft + Topic draft + exercise draft (preview → commit)
npm run content:import:pilot -- --file content/pilot/hsk1/lesson-01.json
```

Kỳ vọng: lesson `draft`, 3 topic `draft`, 10 exercise `draft`, `ImportJob` 1 row.

PO kiểm bằng API (không dựa vào cờ nội bộ của script):

```bash
curl -s "$BASE/api/v1/admin/cms/exercises?lessonId=$LESSON_ID&limit=100" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

Đối chiếu từng dòng: `type` ∈ {`mcq`, `fill_blank`, `arrange_sentence`}, `status = draft`, đủ 10
dòng, `sourceKey` đúng `pilot-hsk1:lNN:eNN`; với `mcq` xem `content.options` có đúng 4 option và
`answer.optionId` nằm trong đó; đọc `explanation` để kiểm tiếng Việt.

### Bước 4 — Review + approve

Trước khi gửi review, gọi lại danh sách để xác nhận đúng trạng thái (không dựa vào cờ của script):

```bash
curl -s "$BASE/api/v1/admin/cms/exercises?lessonId=$LESSON_ID&limit=100" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

Kiểm `status = draft`, đúng 10 dòng, `type` thuộc 3 loại của Q173. Sau đó người duyệt đọc nội dung
trên admin (lesson detail + từng topic/exercise) và ghi quyết định:

```bash
# Lesson
curl -s -X POST "$BASE/api/v1/admin/cms/lessons/$LESSON_ID/revisions/$REVISION_ID/reviews" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"decision":"approved","note":"..."}'
# Topic
curl -s -X POST "$BASE/api/v1/admin/cms/topics/$TOPIC_ID/revisions/$REVISION_ID/reviews" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"decision":"approved"}'
# Exercise
curl -s -X POST "$BASE/api/v1/admin/cms/exercises/$EXERCISE_ID/revisions/$REVISION_ID/reviews" \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"decision":"approved"}'
```

`decision` ∈ `approved | changes_requested | rejected` (`backend/prisma/schema.prisma:157-161`).
Pinyin, nghĩa tiếng Việt và **danh sách từ của bài** (Q179) **phải được người kiểm ở bước này**
(khoá `review.requiredChecks` trong file JSON).

### Bước 5 — Một lượt: archive 5 placeholder + publish bài pilot

```bash
# 5.1 Publish Topic trước (Lesson cần ≥1 Topic published — LESSON_NO_PUBLISHED_CHILD)
curl -s -X POST "$BASE/api/v1/admin/cms/topics/$TOPIC_ID/revisions/$REVISION_ID/publish" \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# 5.2 Publish Exercise
curl -s -X POST "$BASE/api/v1/admin/cms/exercises/$EXERCISE_ID/revisions/$REVISION_ID/publish" \
  -H "Authorization: Bearer $ADMIN_TOKEN"

# 5.3 Archive 5 lesson placeholder HSK1 (idempotent; không body; không cascade sang Topic)
for id in $PLACEHOLDER_LESSON_IDS; do
  curl -s -X POST "$BASE/api/v1/admin/cms/lessons/$id/archive" \
    -H "Authorization: Bearer $ADMIN_TOKEN"
done

# 5.4 Publish Lesson ngay sau 5.3, không để khoảng trống giữa hai bước
curl -s -X POST "$BASE/api/v1/admin/cms/lessons/$LESSON_ID/revisions/$REVISION_ID/publish" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

Vì sao 5.3 và 5.4 phải liền nhau (Q18): nếu publish Lesson khi placeholder còn `published` thì lộ
trình HSK1 vẫn có 5 bài placeholder đứng trước bài pilot (orderIndex 1–5 < 1001), learner bị khoá ở
bài placeholder và không tới được bài pilot.

**Rollback (bắt buộc biết trước khi chạy 5.3):** CMS **không có** endpoint unarchive/restore
(K-F), nên nếu 5.4 lỗi sau khi 5.3 đã archive thì HSK1 tạm thời không còn bài publish. Từ 12/12/2026
`seed:learning` chỉ chạy trên DB dev/test (M1.3), nên không còn dùng nó để hồi sinh placeholder trên
DB demo hay production. Trước 5.3: sao lưu DB, và kiểm Lesson pilot đã `approved`, Topic đã publish để
5.4 chỉ còn một lệnh. 5.4 lỗi thì sửa lỗi publish rồi chạy lại 5.4; không sửa nhanh được thì khôi phục
bản sao lưu.

Lỗi thường gặp: `LESSON_NO_PUBLISHED_CHILD` (chưa publish Topic), `REVIEW_NOT_APPROVED` /
`REVISION_NOT_LATEST` (review không phải bản mới nhất), `CONTENT_ARCHIVED`
(`docs/api/api.md:651-661`).

### Bước 6 — Kiểm sau publish

```bash
curl -s "$BASE/api/v1/learning/lessons?levelId=$HSK1_LEVEL_ID"
curl -s "$BASE/api/v1/learning/lessons/$LESSON_ID"
```

Kỳ vọng: danh sách HSK1 chỉ còn bài pilot; detail trả 3 topic + `words` + 10 exercise (chỉ exercise
`published`); row "Từ vựng" có `wordCount > 0` (nhờ Q179). **Chưa kiểm được** nội dung topic hiển
thị cho learner cho tới M2.5f (Q175).

## 8. Liên hệ PLAN

Đề xuất cập nhật `docs/PLAN.md` (không sửa trong task này):

1. Dòng M2.9a (`docs/PLAN.md:281`, `:588`) → **`M2.9a 🟡 Pha 1 chờ review`**.
2. Ghi nhận dải mã của M2.9a: **Q172–Q179** và **TL-210…TL-223** đã dùng, TL-224…TL-229 còn trống;
   **Q194** dành cho luật `fill_blank`.
3. Thêm task **M2.5f** (renderer `Topic.content` + đưa `vocabulary_list` vào union
   `TopicContentBlock`) — điều kiện để người học thấy nội dung topic (Q175).
4. Ghi nhận nợ M1.3: 14 Story placeholder chưa archive được, chờ **M5.4** (Q177).

Chi tiết bằng chứng của Pha 1 nằm trong báo cáo task; `docs/PLAN.md` không bị sửa bởi task này.

## 9. Profile `textbook` (giáo trình HSK 2.0, M2.13a)

Nguồn: `seeddata/` (gitignored, không commit, test không đọc). PO đồng ý 23/11/2026 dùng thẳng
từ vựng, nghĩa tiếng Việt, bài khoá và ngữ pháp trong đó (ADR-009 §6).

**Bước 1 — chuyển seeddata thành file nạp** (đọc seeddata, không in nội dung):

```bash
npm run content:textbook:convert -- --vocab <tu-vung.json> --lessons <bai-hoc.json> \
  --grade 1 --from 1 --to 3 --out /tmp/hsk-textbook
```

- `--out` phải ở ngoài repo. Mỗi bài một file `lesson-NN.json` định dạng `textbook`
  (`formatVersion: 1`), xuất tất định (cùng input → cùng byte). Lệnh in tên file, SHA-256,
  số từ, số dòng bài khoá, số điểm ngữ pháp.
- Schema đóng: trường lạ, sai kiểu, trống bắt buộc → dừng, báo đúng đường dẫn trường. Bài có
  ở file từ vựng mà không có ở file bài học (hoặc ngược lại) → `lesson_missing_in_*`.
- Mục cuối "Từ vựng bổ sung" bị bỏ qua. Audio chỉ giữ tên file (`audioRef`, `keyTextAudioRefs`);
  audio từ vựng nạp ở bước riêng (M2.13c, bên dưới), audio bài khoá chưa nạp (M2.13d).
- Ánh xạ: từ → `vocabulary_list`; bài khoá hội thoại → `dialogue` (≤ 40 dòng/khối); đoạn văn
  (không có người nói) → `text` (`hán\npinyin\nnghĩa`); ngữ pháp → `grammar_point`, chip công
  thức tách từ `structure` theo `+` (trống thì lấy `pattern`), `vi = zh` vì seeddata không có
  nghĩa từng chip; một ví dụ mỗi điểm. Không thêm loại khối mới.

**Bước 2 — nạp vào CMS** (`DATABASE_URL`, `API_BASE_URL`, `ADMIN_TOKEN` do người chạy đặt):

```bash
npm run content:import:textbook -- --file /tmp/hsk-textbook/lesson-01.json --dry-run
npm run content:import:textbook -- --file /tmp/hsk-textbook/lesson-01.json
```

- Khoá `HSK2_TEXTBOOK` (`textbook`, `HSK_2_0`) và unit cấp N (không Level) tạo qua API CMS C3b-2
  nếu chưa có, có rồi thì dùng lại. Bài tạo bằng `POST /admin/cms/course-units/:id/lessons`,
  luôn `draft`; topic nháp như pilot. Chạy lại không tạo trùng.
- Từ tra theo `(hanzi, pinyin)` đúng luật đa âm của pilot. Thiếu → tạo `Word` **nháp** với
  DataSource `HSK20_TEXTBOOK_PO_V1` (nghĩa VN từ seeddata, `pinyinTone` để trống). Hanzi có mà
  pinyin không khớp dòng nào → lỗi `word_pinyin_mismatch`, không tự tạo.
- `--dry-run` không ghi gì, báo số từ có sẵn / sẽ tạo nháp.
- Bài không Level chỉ publish được khi mọi `LessonWord` trỏ tới Word published
  (`409 LESSON_WORDS_NOT_PUBLISHED`). Chưa có route CMS duyệt Word: duyệt từ nháp là việc riêng.
- Profile `pilot-hsk1` (§1–§7) giữ nguyên hành vi.

**Câu dùng trong lớp (PO 23/11/2026, M2.13b).** Dòng từ vựng có dấu câu `! ！ 。 ？ ? ， ,` trong
chữ Hán (上课!, 打开书。) là câu lệnh lớp học, không phải từ: luật nằm ở một hàm thuần
`isClassroomPhrase` (`textbook-exercises.ts`). Các dòng này không thành `Word`/`LessonWord`; bộ
chuyển ghi chúng vào `classroomPhrases` và thêm một khối `text` sau `vocabulary_list` trong topic
từ vựng: dòng đầu `Câu dùng trong lớp`, mỗi câu một dòng `hán — pinyin — nghĩa`. Bài chỉ có câu
lớp học vẫn hợp lệ (`words` rỗng). Importer từ chối file có `words[]` mang dấu câu.

**Bài tập tự sinh (M2.13b).** Chỉ từ từ vựng thật của bài; luôn `draft`; nạp qua đúng luồng
`exercise-imports/preview` → commit của pilot (`importExercises`), gắn topic từ vựng.

| Dạng | Nội dung | Luật |
| --- | --- | --- |
| `matching` | chữ Hán (+ pinyin `leftReading`) ↔ nghĩa | 3–5 cặp, chia đều (6 → 3+3, 7 → 4+3, 11 → 4+4+3); < 3 từ thì không sinh; bỏ từ trùng chữ/nghĩa hoặc vượt giới hạn `validateMatching` |
| `mcq` "chữ Hán → nghĩa" | `Chọn nghĩa đúng của "<hán>".`, 4 lựa chọn là nghĩa | distractor: từ khác cùng cấp, khác chữ, khác nghĩa |
| `mcq` "pinyin → chữ Hán" | `Chọn chữ Hán đúng của "<pinyin>".`, 4 lựa chọn là chữ Hán | distractor: từ khác cùng cấp, khác chữ, khác pinyin không dấu (tránh hai đáp án đúng) |

- "Cùng cấp" (R21) = mọi từ thật của file từ vựng cấp đó, kể cả từ trong bài. Thiếu 3 distractor
  hợp lệ → bỏ câu và đếm vào `exerciseSkips`, không đoán.
- Không sinh `fill_blank`, `arrange_sentence`: seeddata không tách từ cho câu.
- `sourceKey` = `hsk2-textbook:g<g>:l<NN>:eNN` theo thứ tự (matching, mcq nghĩa, mcq chữ Hán);
  vị trí đáp án và thứ tự distractor lấy từ SHA-256 của seed ổn định, không dùng `Math.random`.
- Bộ chuyển tự kiểm từng bài tập bằng `validateLessonExerciseAuthoring` và ≤ 100 bài/bài học.
- Chạy lại: preview báo `source_key_already_exists` cho mọi dòng → commit lại cùng payload,
  nhận `idempotent: true`, không tạo trùng. Dry-run không gọi preview (bài chưa tồn tại); chỉ
  kiểm cục bộ.

**Nạp cả cấp (M2.13b)** — chuyển mọi bài của cấp vào `/tmp/hsk-textbook/g<cấp>/` rồi nạp lần lượt:

```bash
API_BASE_URL=http://127.0.0.1:<port>/api/v1 ADMIN_TOKEN=<token> DATABASE_URL=<db> \
  npm run content:textbook:import-grade -- --seeddata-root <đường dẫn seeddata> --grade 1
```

- Thêm `--dry-run` để chỉ kiểm. Bài đã published thì bỏ qua và báo (không ghi đè nội dung đã
  xuất bản); bài lỗi đầu tiên làm dừng lệnh.
- `--continue-on-error` (M2.13b FIX): bài lỗi được ghi vào summary (chỉ mã lỗi) rồi chạy tiếp;
  lệnh exit 1 nếu có bài lỗi.
- `--publish` (M2.13b FIX, không dùng cùng `--dry-run`): sau khi nạp, publish unit rồi khoá
  (nếu chưa), rồi với từng bài: topic → bài tập → bài, mỗi thứ qua review `approved` + publish
  revision mới nhất (`/admin/cms/{topics|exercises|lessons}/:id/revisions/:revisionId/{reviews,publish}`,
  cùng thứ tự Bước 5 §7). Bài còn `LessonWord` trỏ Word chưa published → `blocked_draft_words`
  kèm số từ, không publish gì của bài đó, không tính là lỗi.
- Bị 429 (M2.13h): mọi request HTTP của importer nội dung (`import-pilot-content`,
  `import-textbook-content`, `import-textbook-grade`, `import-textbook-audio`, cùng cơ chế với
  importer đề) chờ theo header `Retry-After` (giây; thiếu hoặc không hợp lệ thì 15 giây), in một
  dòng `<METHOD> <path> → 429, chờ Ns`, rồi gửi lại đúng request đó, tối đa 20 lần; lần thứ 20 vẫn
  429 thì lỗi như trước. Gửi lại an toàn vì throttler guard chặn request trước khi handler chạy.
  Chạy lại `--publish` trên bài draft đã publish dở (topic/bài tập published một phần) publish
  nốt phần còn lại, không tạo bài tập trùng: importer giáo trình dùng lại topic đã published khi
  khớp `orderIndex` và title (importer pilot vẫn chỉ dùng lại topic draft, TL-217).
- Danh sách bài tập của bài (publish và kiểm sau khi nạp) đọc mọi trang `limit=100` (giới hạn
  tối đa của API) tới khi gặp trang ngắn, nên bài có tới 150 câu (PO 30/11/2026) được publish hết.
- Tự duyệt tên riêng (M2.13b FIX-3, PO 24/11/2026): với `--publish`, trước khi kiểm từ nháp
  của bài, một `Word` được chuyển `draft → published` khi và chỉ khi: mọi `WordSource` của nó
  là `HSK20_TEXTBOOK_PO_V1` (Word do bộ nhập textbook tạo, không phải Word có sẵn trong từ
  điển); seeddata ghi `pos` đúng `Danh từ riêng` sau khi trim (`words[].partOfSpeech` của file
  nạp); Word đang `draft` và chưa xoá. Hệ thống không có route duyệt `Word`, nên mỗi Word được
  duyệt trong một transaction Prisma riêng: `SELECT … FOR UPDATE` dòng Word, kiểm lại điều
  kiện, update, rồi ghi một `AuditLog` (`actorId` = admin của token, lấy qua `GET /auth/me`;
  `action` `word.auto_published_proper_noun`; `targetType` `word`; `afterSummary` chỉ có
  `wordId`, `status`, `dataSource`, không có chữ Hán hay dữ liệu người dùng). Từ loại khác
  không bao giờ được tự duyệt; `--dry-run` không duyệt gì, chỉ báo `properNounCandidates`.
- Cuối lệnh in summary JSON: `lessons`, `imported`, `published`, `skippedPublished`,
  `blockedDraftWords`, `failed`, danh sách `failures` (mã lỗi), `blocked` (số từ nháp),
  `autoPublishedProperNouns` (`total` và `lessons[{fileName, count}]`) và
  `properNounCandidates`.

**Audio từ vựng (M2.13c, TL 24/11/2026)** — bước riêng, chạy sau khi đã nạp cấp:

```bash
API_BASE_URL=http://127.0.0.1:<port>/api/v1 ADMIN_TOKEN=<token> DATABASE_URL=<db> \
  npm run content:textbook:import-audio -- --seeddata-root <đường dẫn seeddata> --grade 1 \
  [--ledger <file>] [--dry-run]
```

- Đọc lại seeddata bằng cùng bộ chuyển; `audioRef` (`audio/<tên>.mp3`) tính từ thư mục
  `HSK<cấp>_TuVung/`. Đường dẫn sau khi resolve (kể cả symlink) phải nằm trong
  `--seeddata-root`, đuôi `.mp3`, chữ ký ID3/MPEG frame sync, 1 byte–2 MiB; lỗi chỉ đếm mã
  (`audio_missing`, `audio_not_mp3`, `audio_path_outside_root`, …), không in nội dung.
- Word được tìm qua `LessonWord` của bài (theo slug), khớp chữ Hán, pinyin chỉ để tách khi bài có
  hai từ cùng chữ. Word đã có `audioId` (ví dụ từ HSK 3.0) không bị ghi đè và không bị nạp file.
- Nạp qua `POST /admin/cms/media/ingestions` với DataSource `HSK20_TEXTBOOK_PO_V1` (đã đủ điều
  kiện `eligibleFor=media`, không cần migration), `Idempotency-Key` theo sha256 file; sổ
  `sha256 → mediaId` mặc định `/tmp/hsk-textbook/g<cấp>/audio-ledger.json`, gắn với
  `API_BASE_URL`: sổ của môi trường khác bị từ chối (`ledger_environment_mismatch`), sổ hỏng →
  `ledger_invalid`; dry-run không đọc sổ. Mất sổ vẫn không tạo media trùng (cùng key). File lớn
  hơn 2 MiB bị loại trước khi đọc; file không đọc được → `audio_unreadable`. Giới hạn 5 file/phút/admin: lệnh tự chờ khi gặp 429 và in tiến độ mỗi
  10 file (cấp 1: 183 file ≈ 40 phút).
- Gắn: không có route CMS hay revision cho `Word.audioId`, nên mỗi Word một transaction Prisma:
  `SELECT … FOR UPDATE`, kiểm lại `audioId IS NULL` và chưa xoá, update, ghi `AuditLog`
  `word.audio_attached` (`targetType` `word`, `afterSummary` chỉ có `wordId`, `audioId`,
  `dataSource`).
- `--dry-run` không gọi API ghi, chỉ báo theo bài: `files`, `bytes`, `missing`, `invalid`,
  `wordNotFound` (bài chưa nạp), `pending` (sẽ gắn), `skippedHasAudio`. Summary JSON có thêm
  `ingested`, `attached`, `errors`, `errorCodes`; lệnh exit 1 khi có lỗi.
- Từ M2.13c2 (24/11/2026) learner phát `Word.audioId` ở chi tiết từ điển và thẻ Từ vựng của bài
  (`audio` chỉ khác `null` khi media là audio ready); file phát qua grant ngắn hạn
  `GET /media/:id/access`. Từ Q364 (01/12/2026) thẻ ôn tập SRS cũng phát audio này.

**Audio bài khoá (M2.13d, TL 25/11/2026)** — cùng lệnh, thêm `--key-text`, chạy sau khi đã nạp cấp:

```bash
API_BASE_URL=http://127.0.0.1:<port>/api/v1 ADMIN_TOKEN=<token> DATABASE_URL=<db> \
  npm run content:textbook:import-audio -- --seeddata-root <đường dẫn seeddata> --grade 1 \
  --key-text [--ledger <file>] [--dry-run]
```

- Chỉ nạp audio cả bài khoá (`audio_file`, `audio/<tên>.mp3` tính từ thư mục `HSK<cấp>/`), cùng
  luật đường dẫn, chữ ký, ingestion, idempotency và sổ như audio từ vựng; giới hạn file là 4 MiB
  (`KEY_TEXT_AUDIO_MAX_BYTES`, TL 01/12/2026) thay vì 2 MiB của audio từ vựng. Ref từng
  dòng chỉ là tên file trần, seeddata không có file: chỉ đếm vào `lineAudioUnavailable`.
- Ghép bài khoá với block: trong topic `key_text` của bài (theo slug), block `dialogue` có hanzi
  các dòng trùng đúng thứ tự với bài khoá. Dòng dẫn không có người nói cắt hội thoại thành nhiều
  block (cấp 4 bài 19): nhận dãy `dialogue` có đúng một block `text` xen giữa, gắn audio vào block
  đầu. Không khớp, hoặc khớp nhiều chỗ → `blockNotFound` (không đoán theo vị trí). Block đã có `audioMediaId` → `skippedHasAudio`.
- Bài khoá đoạn văn (M2.13g, Q366, `type: paragraph`): bộ chuyển tạo một block `text` mỗi dòng
  (`hanzi\npinyin\nnghĩa`). Importer tìm **đúng một** dãy block `text` liên tiếp có dòng đầu của
  `value` (phần trước `\n` đầu tiên) trùng các dòng của đoạn, đúng thứ tự, rồi gắn `audioMediaId`
  vào block **đầu** của dãy; 0 hoặc ≥ 2 dãy → `blockNotFound`. Dãy phải trọn vẹn: block ngay
  trước và ngay sau dãy không được là `text` (CMS chèn thêm dòng vào đoạn thì không khớp), và
  dãy nằm giữa hai block `dialogue` là dòng dẫn truyện, không nhận audio riêng. Bài khoá hội thoại mà mọi dòng đều không có người nói
  (không phải hội thoại, không phải đoạn văn) → `speakerlessDialogue` (trước M2.13g counter
  `unsupportedText` đếm cả mọi đoạn văn).
- Gắn qua CMS, không ghi `Topic.content` bằng Prisma: mỗi topic có block mới gắn nhận một revision
  `POST /admin/cms/topics/:id/revisions` (snapshot đầy đủ, block có `audioMediaId`); topic published
  thì `…/reviews` `approved` rồi `…/publish`; topic draft thì revision áp thẳng như CMS. Topic
  published mà revision mới nhất khác bản đang live (có bản sửa chưa publish) bị bỏ qua với mã
  `topic_pending_revision`, để không publish nhầm bản sửa đó. Ngoại lệ (M2.13d Pha 3): nếu snapshot
  của revision mới nhất đúng bằng snapshot importer định ghi (lượt trước đã tạo revision nhưng
  review/publish lỗi), lượt chạy lại review (nếu chưa `approved`) và publish chính revision đó,
  không tạo revision mới.
- Ngay trước `POST …/revisions`, importer đọc lại topic và revision mới nhất (mọi status). Content,
  `updatedAt`, status hoặc revision mới nhất khác lúc đọc đầu → dừng topic đó với mã
  `topic_changed` (đếm `topicChanged`), không ghi đè chỉnh sửa của editor. Vẫn còn khe nhỏ giữa lần
  đọc lại và POST vì CMS chưa có "expected revision".
- Summary theo bài: `texts`, `files`, `bytes`, `missing`, `invalid`, `lineAudioUnavailable`,
  `speakerlessDialogue`, `blockNotFound`, `pending` (dry-run), `ingested`, `attached`,
  `skippedHasAudio`, `topicsRevised`, `topicChanged`, `errors`, cùng `errorCodes`; lệnh exit 1 khi có lỗi.
  `--dry-run` chỉ đọc (Prisma), không gọi API ghi.
- Learner nhận `audio` của block `dialogue` ở 4 route topic (api.md A.7/A.8) và xin grant qua
  `GET /media/:id/access`; nút "Nghe bài khoá" nằm ở lượt đầu của hội thoại. Block `text` có audio
  đoạn văn (M2.13g) cũng trả `audio`; nút "Nghe cả đoạn" nằm ở đầu đoạn.

**Sửa dữ liệu seeddata trong bộ chuyển (M2.13b FIX).**
- Pinyin viết thanh 3 bằng dấu trăng (ă ĕ ĭ ŏ ŭ, cả chữ hoa) được đổi sang dấu móc (ǎ ě ǐ ǒ ǔ)
  ở từ, bài khoá và ngữ pháp (`fixBrevePinyin`); số lần đổi ghi ở `pinyinFixes`. Không đổi ký
  tự nào khác.
- Từ lặp trong bài (cùng chữ Hán + pinyin không dấu) chỉ giữ bản đầu, đếm vào
  `exerciseSkips.duplicateWords`. Importer vẫn từ chối file có từ lặp.
- Ví dụ ngữ pháp không có nghĩa tiếng Việt bị bỏ, không tự sinh nghĩa; đếm ở
  `grammarExamplesSkipped`. Mỗi điểm seeddata chỉ có một ví dụ và `grammar_point` cần ≥ 1 ví dụ,
  nên điểm còn giải thích được giữ dưới dạng khối `text` (`mẫu\ngiải thích`); điểm không còn
  gì bị bỏ, đếm ở `grammarPointsSkipped`.
- (M2.13b FIX-2) Chữ Hán dạng `X (Y)` (ngoặc ASCII hoặc toàn chiều rộng ở cuối, ví dụ
  `下面 (下)`) chỉ giữ `X` (`stripParenthetical`); phần ngoặc ở cuối pinyin cũng bỏ. `X` được tra
  lại từ điển như từ thường; nếu trùng từ khác trong bài thì áp luật từ lặp. Đếm ở
  `parentheticalStripped`.
- (M2.13b FIX-2) Dòng có `...` (từ ba dấu chấm) hoặc `…` (ví dụ `太......了`) là mẫu câu
  (`isSentencePattern`): không tạo Word, không vào bài tập hay pool distractor, mà vào cùng khối
  câu dùng trong lớp của chủ đề từ vựng. Khi bài có mẫu câu, tiêu đề khối là
  "Câu và cấu trúc dùng trong lớp". Đếm ở `patternsMoved`. Không thêm loại khối mới.
- Đường dẫn đọc: `<seeddata>/TuVung_nguphap_baikhoa/HSK<g>_TuVung/HSK<g>_TuVung.json` và
  `<seeddata>/TuVung_nguphap_baikhoa/HSK<g>/HSK<g>_data.json`. Cấp 6 chưa có file bài học.

**Luật cho cấp 2–5 (M2.13f, TL/PO 26/11/2026).**
- Dòng bài khoá không có `speaker` (kể cả `type: "stage_direction"`) thành khối `text` đoạn văn
  (`chữ Hán\npinyin\nnghĩa`) đúng vị trí trong bài; các dòng có người nói liền nhau vẫn gom thành
  khối `dialogue` (tối đa 40 lượt). Dòng thiếu `audio` không phải lỗi; audio cả bài vẫn nhập
  bằng `--key-text`. Đếm ở `speakerlessLines`. Trường `type` của dòng bị bỏ qua.
- Ngữ pháp cấp 5 có thêm `category` và `case`: bỏ qua, đếm ở `grammarFieldsIgnored`.
- Điểm ngữ pháp không có `explanation` (CMS bắt buộc, ≤ 600 ký tự, giới hạn giữ nguyên) thành
  khối `text` chứa mọi trường nguồn còn giá trị, mỗi trường một dòng: mẫu, cấu trúc (khi khác
  mẫu), ví dụ, pinyin, nghĩa. Đếm ở `grammarAsText`. Điểm không có cả giải thích lẫn nghĩa bị bỏ,
  đếm ở `grammarEmptyDropped`. Điểm thiếu ví dụ vẫn nhập, không có ví dụ.
- Cấu trúc tách ra hơn 12 chip công thức (giới hạn CMS) cũng thành khối `text` như trên, thêm
  dòng giải thích; đếm ở `grammarFormulaAsText`.
- Ví dụ vượt giới hạn CMS (chữ Hán > 120, pinyin hoặc nghĩa > 240 ký tự) cũng thành khối `text`
  như trên, đếm ở `grammarExampleAsText`. Điểm có giải thích nhưng không có ví dụ thành khối
  `text` (mẫu, cấu trúc, giải thích, nghĩa), đếm ở `grammarNoExample`.
- Bài có hơn 150 bài tập sinh tự động bị từ chối (`exercise_count`). PO 30/11/2026 nâng giới hạn
  import bài tập từ 100 lên 150 dòng mỗi request (`LESSON_EXERCISE_IMPORT_MAX_ROWS`); 5 bài cấp 5
  (101–113 câu) giờ nhập được, không cắt câu, không tách bài.
- So khớp pinyin bỏ dấu thanh cả chữ hoa (`Àidíshēng` khớp `ai di sheng`). Khi âm tiết giáo trình
  khác mọi Word cùng chữ Hán (流血 liú xiě so với liu xue), importer tạo Word mới theo giáo trình,
  không sửa Word có sẵn; liệt kê ở `pinyinSyllableVariants` (PO 30/11/2026: theo giáo trình).
- Với `--publish`, Word nháp chỉ có nguồn giáo trình (tên riêng và mọi từ khác, PO 30/11/2026)
  được tự xuất bản khi đủ điều kiện như Word published: `pinyinTone` sinh được từ pinyin giáo
  trình (một âm tiết mỗi chữ Hán, cách tách duy nhất) và có nghĩa tiếng Việt. Từ thiếu điều kiện
  vẫn là nháp, liệt kê ở `keptDraftWords` kèm lý do (`no_pinyin_tone`, `no_meaning`). Word có sẵn
  trong từ điển không bao giờ bị sửa. Đếm ở `autoPublishedProperNouns` và
  `autoPublishedTextbookWords`; mỗi Word một AuditLog.
  PO 01/12/2026: khi sinh `pinyinTone`, bỏ khoảng trắng đầu/cuối cả chữ Hán lẫn pinyin; `•`
  trong tên người và `《》` không tính là chữ Hán, `•`, dấu cách, `'` tách âm tiết; chữ 儿 có thể
  là `r` dính vào âm tiết trước (`nǚháir` → `nu:3 hai2 r5`); `n`, `m`, `ng` chỉ là âm tiết khi
  có dấu thanh (嗯 `ńg` → `ng2`). Riêng tên có `•`, khi chữ cái cho nhiều cách tách, áp luật âm
  tiết bắt đầu bằng a/o/e giữa từ phải có `'` (`Kǎnèimàn` → `ka3 nei4 man4`); từ khác vẫn nháp
  (`fāngàn` không đoán thành `fan1 gan4`). Bộ chuyển lưu chữ Hán, pinyin đã
  bỏ khoảng trắng đầu/cuối và bỏ `《》`; giữ `•` như sách.
- `--overlay <file>` (cả `import-textbook-grade.ts` và `import-textbook-audio.ts`): bổ sung
  `meaning`/`pinyin` còn trống của dòng bài khoá mà không sửa file nguồn. File đặt cạnh dữ liệu
  cấp trong `seeddata/` (gitignored, không commit), ví dụ
  `HSK5/bai_khoa.vi-overlay.json`, định dạng
  `{"format":"textbook-overlay","formatVersion":1,"grade":N,"lines":[{"bai","text","line","hanziSha256","meaning"?,"pinyin"?}]}`
  (`text`, `line` là chỉ số trong `bai_khoa` và `content`). Bộ chuyển từ chối: sai định dạng
  hoặc sai cấp (`overlay_invalid`), không tìm thấy dòng (`overlay_target_missing`), sha256 của
  `text_han` lệch (`overlay_hash_mismatch`), ghi đè trường đã có giá trị (`overlay_overwrite`).
  Số trường đã điền ở `overlayFilled`.
  Overlay có thể thêm `vocabFixes: [{"bai","word","from","to","pinyinFrom"?,"pinyinTo"?,"note"}]`
  để sửa chữ Hán (và pinyin, PO 01/12/2026) của một từ vựng (ví dụ cấp 4 bài 14 丟 → 丢, PO
  30/11/2026; cấp 5 bài 5, 6, 7, 21, 27, 28, 29 như `(躲) 藏` → 躲藏 `duǒcáng`, PO 01/12/2026);
  `from` và `pinyinFrom` phải khớp đúng nguồn, `pinyinFrom`/`pinyinTo` đi cùng nhau, `note` bắt
  buộc ghi lý do; đếm ở `overlayVocabFixed`. Từ Q497 còn có `meaningFrom`/`meaningTo` (cùng luật) và
  `dropAudio: true`: không nạp audio của từ đó, dùng khi chữ Hán bị nhận nhầm vì file audio đọc theo
  chữ nhầm.
  Overlay có thể thêm `keyTextAudioFixes: [{"bai","text","from","to","sha256","note"}]` để trỏ
  audio cả bài của một bài khoá sang file thay thế (Q367, PO 02/12/2026). `from` và `to` là đường
  dẫn tương đối như `audio_file`, không tuyệt đối, không ra ngoài thư mục cấp; `from` phải bằng
  đúng `audio_file` nguồn (lệch thì `overlay_hash_mismatch`, không đoán), bài khoá không có thì
  `overlay_target_missing`, `sha256` là hash của file `to`, `note` bắt buộc. Importer audio
  (`readTextbookAudioLessons`) kiểm file `to` qua `resolveAudioPath` (phải nằm trong
  `--seeddata-root`) và kiểm sha256 trước khi nạp: sai thì dừng cả lượt (`overlay_invalid` kèm mã
  đường dẫn, hoặc `overlay_hash_mismatch`); lúc đọc bytes để nạp, kiểm lại sha256 và đếm
  `errors` nếu file đã đổi. `formatVersion` vẫn là 1: khoá mới là tuỳ chọn, overlay cũ đọc như
  trước, và bộ chuyển chỉ đọc khoá này khi có.
  Khi cổng media báo nhầm `POLYGLOT_DETECTED` (dữ liệu âm thanh tình cờ chứa chữ ký file khác,
  `containsActiveContentMarker`): không hạ cổng quét. Mã hoá lại bằng ffmpeg với đúng bitrate,
  sample rate, số kênh của bản gốc (đọc bằng `ffprobe`), chỉ giữ luồng audio, bỏ metadata:
  `ffmpeg -nostdin -n -i <gốc>.mp3 -map 0:a:0 -map_metadata -1 -c:a libmp3lame -b:a <bitrate> -ar <rate> -ac <kênh> <gốc>.reencoded.mp3`.
  Ghi bản mới cạnh bản gốc, giữ nguyên bản gốc (kiểm sha256 trước và sau), quét bản mới bằng đúng
  danh sách dấu hiệu của cổng, so thời lượng qua `ffprobe` (lệch ≤ 0,1 s), rồi thêm mục
  `keyTextAudioFixes` với sha256 của bản mới. Cấp 5 bài 8 `Bai08_BaiKhoa1.mp3` (M2.13j) là trường
  hợp đầu tiên.
- Importer (`pickTextbookWordCandidate`): khi pinyin nguồn không khớp, chấp nhận ứng viên từ
  điển duy nhất nếu hai bên chỉ khác đúng một `n`↔`ng` ở cuối một âm tiết (cùng thanh khi từ điển
  có thanh); hai ứng viên, khác chỗ khác hay khác hai chỗ thì không. Đếm ở `pinyinNgNormalized`.

**Cấp 6: bài chỉ có từ vựng (Q497, PO 12/12/2026).** Chưa có bài khoá và ngữ pháp cấp 6, nên
`import-textbook-grade --grade 6` chỉ đọc file từ vựng (`VOCABULARY_ONLY_GRADES`): mỗi bài có một topic
từ vựng, bài tập sinh như các cấp khác, không có topic `key_text`. Audio từ vựng nạp bằng lệnh audio
như trên; `--key-text` không áp dụng. Thành ngữ ghi dấu nối (`yāquè-wúshēng`) khớp từ điển như viết liền. Các cấp khác vẫn báo `lesson_missing_in_*` khi thiếu file bài học.
Danh sách từ cấp 6 trong seeddata có nhiều chỗ nhận nhầm chữ, pinyin hoặc nghĩa (ví dụ 决赛 mang nghĩa
của 决策). Bản sửa nằm ở `backend/content/textbook/hsk2-grade-6.overlay.json`: 183 dòng, trong đó 68 dòng
đổi chữ Hán; một agent soát cả 1.960 dòng, một agent khác soát lại độc lập, rồi đối chiếu máy pinyin với từ điển (12/12/2026). Luôn truyền
`--overlay` file này khi nạp cấp 6; lệnh nạp demo (§12) tự truyền. 67 từ đổi chữ không lấy audio seeddata.
Khi PO gửi bài khoá cấp 6 thì bỏ cấp 6 khỏi danh sách đó và nạp bằng revision CMS, vì bài đã xuất bản
không bị ghi đè.

## 10. Đề mẫu HSK 3.0 (M4.6b, Q369/Q370; phần Nghe M4.6c, Q387)

Nguồn: `seeddata/Dethi/HSK3.0_HSK{1,2,3}_DeThi/` (gitignored, PO 23/11/2026 cho dùng; chỉ đọc).
Mỗi cấp 6 đề `data/De0N.json`, ảnh `webp` và một file mp3 cho cả phần Nghe trong `assets/De0N/`.
Không tải gì từ mạng: URL `assets.baolingo.app/hsk-exams/<a>/<b>.webp` ứng với file
`assets/De0N/<a>_<b>.webp` (mp3 cũng vậy). Nạp Đọc, Viết `text_exact` và Nghe cấp 1–3 (Q387).

**Bước 1 — chuyển đổi** (không cần backend):

```bash
npm run content:convert:hsk30-exam -- --source <seeddata>/Dethi --out /tmp/hsk-m46b/out [--levels 1,2,3]
```

Ghi `<out>/exam/hsk<L>-De0N.json` (định dạng `ExamFile` của `importExam`), `<out>/png/*.{png,mp3}` và
`<out>/skipped.json`, in tổng kết theo cấp. Dữ liệu nguồn sai (thiếu đáp án, đáp án không có
trong phương án, thiếu `explanation.vi`, thiếu file ảnh hay mp3, dạng câu Nghe lạ) dừng với `paper_code` và số câu; không đoán.

**Bước 2 — nạp** (mọi bản ghi `draft`, idempotent theo ledger `sourceKey → id`):

```bash
API_BASE_URL=... ADMIN_TOKEN=... npm run content:import:exam -- --file /tmp/hsk-m46b/out/exam/hsk1-De01.json \
  --images /tmp/hsk-m46b/out/png --ledger <ledger.json> --level HSK1 --data-source HSK30_EXAM_SAMPLE_V1 [--dry-run]
```

Chạy cho từng file của 18 đề với **cùng** một ledger. Importer kiểm sha256 của png theo
manifest (`images[].sha256`, `audios[].sha256`) trước khi tải lên. Thêm `--publish` để xuất bản mọi câu
trong sổ (review `approved` rồi publish) rồi tới đề; cần `--ledger` và file đã duyệt
(`review.status = approved`, nếu không thì `file_not_approved`; riêng nguồn `HSK30_EXAM_SAMPLE_V1` đã được PO
duyệt cả bộ ở Q371). Câu hoặc đề đã published thì bỏ qua; đã archive, hoặc câu đang bị yêu cầu sửa, thì lệnh
dừng và không ghi đè quyết định đó.

**Ánh xạ nguồn → hệ thống**

| Nguồn (`section` / `archetype` / `hsk_type` / `group_kind`) | Hệ thống | Ghi chú |
| --- | --- | --- |
| reading `single_choice` SC-07, SC-08 (`standalone`, `passage_set`) | `mcq`, 3 phương án | Đoạn văn của nhóm ghép vào đầu `content` của mỗi câu (player không hiện `QuestionGroup.content`, structure DTO không nhận `content`) |
| reading `pool_match` PM-03, PM-04 (`pool_match_set`, bể câu/từ) | `mcq`, mọi câu của bộ dùng chung phương án | Một nhóm đề cho mỗi bộ; bể 5 không có phương án thừa vẫn giữ (Q370, tag `hsk30`) |
| reading `pool_match` PM-02 (`pool_match_set`, bể tranh) | `mcq`, phương án là nhãn A–F | Các tranh ghép thành một png có nhãn (như Q350), gắn `imageId` của nhóm |
| writing `pool_match` PM-06 (HSK2, bể bộ thủ) | `mcq` + ảnh riêng của câu (`imageId`) | Ảnh của câu đổi webp → png |
| writing `text_exact` TE-02 | `fill_blank`, `acceptedTexts = [expected_answer]` | Chỗ trống hiện pinyin đích `（ de ）`; chấm theo `lessonExerciseTextMatchKey` (NFKC, trim, gộp khoảng trắng) |
| writing `free_writing` FW-04 (HSK3) | — | Bỏ qua `free_writing_not_auto_graded`, không chấm tự động |
| listening `single_choice` SC-01 (3 tranh) | `mcq`, phương án A–C, ảnh ghép riêng của câu | Đề bài chỉ in `Câu N. <yêu cầu>`; lời thoại vào đầu `explanation` |
| listening `single_choice` SC-11…SC-14 (`standalone`, `dialogue_set`) | `mcq`, 3 phương án chữ | Như trên; câu hỏi được đọc cũng không in |
| listening `pool_match` PM-01 (`pool_match_set`, bể tranh) | `mcq`, phương án là nhãn A–F | Một ảnh ghép cho mỗi bộ, gắn `imageId` của nhóm |
| mp3 của đề (`listening_audio`) | `TestSection.audioId` của phần Nghe | Chép nguyên byte, không cắt (Q387) |
| listening cấp 4–6 | — | Bỏ qua `listening_deferred` |

`sourceKey = hsk30:<paper_code>:q<NNN>`; tag `hsk30` + mã dạng (`pm-03`, `te-02`…); độ khó = cấp.
Pinyin chỉ in ở cấp 1–2 (đề thật cấp 3 không có pinyin). Ảnh: alt tiếng Việt chung ("Tranh A, B…
để ghép với câu", "Hình của câu N"), chưa có mô tả riêng từng tranh.

**Cấu trúc đề:** mỗi file một đề `HSK 3.0 · Đề mẫu NN` (cấp lấy từ Level), phần Nghe + Đọc +
Viết (cấp 1 không có Viết). Điểm tối đa 100 điểm/phần; điểm đạt = 60 × số phần; thời gian = 1
phút/câu. Dùng lại sổ M4.6b: đề có Nghe có `sourceKey` mới `…-nghe-doc-viet`, cùng tiêu đề với đề
Đọc–Viết cũ, nên **archive đề `…-doc-viet` cũ trước khi xuất bản đề mới**; câu Đọc/Viết giữ nguyên
payload nên sổ cũ dùng lại được.

| Cấp | Câu nguồn | Nghe | Đọc | Viết | Bỏ qua `free_writing` | Câu/đề | Thời gian, điểm đạt | png | mp3 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HSK1 | 240 | 120 | 120 | 0 | 0 | 40 | 40 phút, 120/200 | 42 | 6 |
| HSK2 | 360 | 150 | 150 | 60 | 0 | 60 | 60 phút, 180/300 | 78 | 6 |
| HSK3 | 420 | 180 | 180 | 30 | 30 | 65 | 65 phút, 180/300 | 12 | 6 |

**DataSource** (Q371, PO 02/12/2026): `HSK30_EXAM_SAMPLE_V1`, tạo bằng migration
`20261203090000_hsk30_exam_sample_data_source`. Ảnh giữ nguyên watermark "Baolingo", không sửa ảnh;
giấy phép chưa xác minh, chỉ dùng cho demo và đồ án; trước khi phát hành thật phải xin phép hoặc
thay ảnh.

**Còn mở:** player phần Nghe (Q387); giấy phép đề, ảnh và audio trước khi phát hành (Q371).

**Tag dạng câu (#15):** xem [hsk30-exam-tags.md](../content/hsk30-exam-tags.md).

## 11. Nghĩa tiếng Việt HSK1–HSK3 (M1.2a, M1.2b)

Lô nằm ở `backend/content/hsk<N>/meanings/batch-NN.json`, mã nguồn `HSK30_VI_HSK<N>_B<NN>`. Mỗi từ có
nghĩa, từ loại và một câu ví dụ chỉ dùng từ cùng cấp hoặc thấp hơn (tối đa 12, 16, 20 chữ Hán cho cấp 1,
2, 3). Một agent soạn, một agent khác duyệt; `review` ghi người duyệt, ngày và hash nội dung (Q493).

```bash
npm run content:check:meanings     # luật từng lô, độ phủ từng cấp, in hash cho người duyệt
npm run content:import:meanings -- --file content/hsk2/meanings/batch-01.json [--dry-run]
npm run content:import:meanings -- --rollback HSK30_VI_HSK2_B01 [--dry-run]
```

- Chỉ nạp lô `approved` có hash khớp. Sửa nội dung sau duyệt làm hash lệch: phải duyệt lại phần đã sửa.
- Danh sách từ và cách đọc lấy từ `scripts/dictionary/parsed/final_words.json`. Nguồn sự thật về cấp và thanh của
  HSK2–HSK7–9 là `audit-gf0025-levels.ts` ([gf0025-level-audit.md](../content/gf0025-level-audit.md)), của HSK1 là
  `audit-hsk1-readings.ts`. Cách đọc thiếu dòng `Word` riêng thì thêm bằng `split-gf0025-readings.ts` và một
  migration (Q358, runbook P0 §57), không đưa vào lô nghĩa.
- Lô điền trước từ nghĩa seeddata HSK 2.0 ghi rõ ở `dataSource` (Q494).

## 12. Nạp toàn bộ dữ liệu demo bằng một lệnh

DB đích phải đã migrate và seed từ điển (`npm run seed:dictionary`); backend đích đang chạy, có MinIO và
trình quét như khi nạp media.

```bash
DATABASE_URL=... API_BASE_URL=http://127.0.0.1:<port>/api/v1 ADMIN_TOKEN=... \
  npm run content:load:demo -- --seeddata-root <seeddata> --work-dir <thư mục ngoài repo> \
  [--images-root <demo/images>] [--kokoro-root <mp3 Kokoro>] [--no-sample-exams]
```

**Bản demo nạp cả 18 đề mẫu HSK 3.0 lấy từ seeddata** (Q536, PO 17/12/2026, thay quyết định 04/12/2026). Bản phát hành thật thì phải có
`--no-sample-exams`, vì đề mẫu chưa có giấy phép phát hành. Với cờ này, HSK1 còn ngân hàng Đọc tự soạn (109 câu) và đề Đọc `mock-01` (20 câu, cần `--images-root`); HSK2 và HSK3 không có câu hỏi đề,
và không cấp nào có đề đủ phần Nghe.

Thứ tự: giáo trình HSK 2.0 cấp 1–6 (mỗi cấp: bài, audio từ vựng, audio bài khoá) → nghĩa HSK1–3 → khoá chủ đề HSK1
→ audio Kokoro cho từ HSK1 (khi có `--kokoro-root`) → 18 đề HSK 3.0 cấp 1–3 kèm phần Nghe → ngân hàng Đọc HSK1 → ngữ pháp HSK1 → âm Hán Việt và lượng từ. Mọi thứ được xuất
bản, trừ bài 25 của khoá chủ đề (chủ đề và bài tập đã xuất bản, bài chờ duyệt) và, khi thiếu `--kokoro-root`, 20 câu Nghe của `mock-01`.

| Nhóm (`--only`) | Nội dung |
| --- | --- |
| `textbook`, `textbook-audio`, `key-text-audio` | giáo trình HSK 2.0, audio từ vựng, audio bài khoá |
| `meanings` | 25 lô nghĩa HSK1–3 |
| `hsk1-topic` | 25 bài khoá chủ đề, 5 lô nghĩa HSK1, ảnh Bài 1, đề `mock-01`, 38 điểm ngữ pháp và liên kết câu hỏi. Thiếu nhóm này thì bước chọn mục tiêu trống (runbook P0 §54.3) |
| `exams` | 18 đề mẫu (trừ khi có `--no-sample-exams`), ngân hàng Đọc HSK1 |
| `kokoro-audio` | đề `mock-01` kèm audio 20 câu Nghe, audio 173 từ HSK1 không có bản thu (Q536, Q538, Q541, Q542) |
| `dictionary-extras` | âm Hán Việt, lượng từ; luôn chạy cuối và chạy lại ở mọi lượt, vì giáo trình thêm từ mới |

Bước thuộc hai nhóm (lô nghĩa HSK1, `mock-01`) chỉ chạy một lần. Thiếu `--images-root` thì bỏ qua ảnh Bài 1 và `mock-01`, in `BỎ QUA …` ở
cuối, không tính là lỗi. `--kokoro-root` là thư mục có `kokoro-hsk1-words/` và `kokoro-mock-01-listening/` (mục 13). Thiếu thì các từ đó vẫn câm,
20 câu Nghe của `mock-01` giữ nháp và không có đề 40 câu. DB đã nạp `mock-01` mà chưa có audio thì nạp lại kèm cờ này: 20 câu Nghe nhận
một revision có audio rồi được xuất bản, đề Đọc giữ nguyên, đề 40 câu được tạo thêm. Đã nạp kèm audio thì các lượt sau **giữ** cờ này, bỏ đi sẽ dừng ở `question_changed`.

- **Sổ** `<work-dir>/load-ledger.json` ghi bước đã xong; sổ audio và sổ đề nằm cạnh đó, log từng bước ở
  `<work-dir>/logs/`. Bước lỗi dừng lệnh; chạy lại đúng lệnh cũ thì đi tiếp từ bước đó. Bước chạy xong
  nhưng còn bỏ sót (bài bị chặn vì từ nháp, thiếu file audio…) ghi `incomplete`: lệnh vẫn đi tiếp, in
  `CÒN THIẾU …` ở cuối, thoát 1, và lượt sau chạy lại bước đó. File lô, đề hay overlay đổi nội dung, hoặc file seeddata và
  ảnh mà bước đọc đổi kích thước hay giờ sửa, thì bước của nó chạy lại, nhưng không ghi đè nội dung đã xuất bản: overlay chỉ tác động bài chưa xuất bản (bài đã
  xuất bản thì sửa bằng revision CMS hoặc nạp DB trống); lô nghĩa phải `--rollback <mã lô>` trước, không thì
  bước đó lỗi; câu hỏi dừng ở `question_changed`.
- Sổ gắn với một API và một DB cụ thể. DB khác, hoặc DB xoá rồi tạo lại cùng tên, thì lệnh từ chối
  (`ledger_environment_mismatch`): dùng `work-dir` mới. Với cùng DB thì **giữ `work-dir`**: mất sổ đề mà nạp lại
  sẽ tạo câu trùng.
- `--only <nhóm>[,<nhóm>…]` chọn nhóm bước ở bảng trên. `--counts` chỉ in số
  đếm, chỉ cần `DATABASE_URL`.
- **Thời gian:** media ingestion nhận 5 file/phút cho mỗi admin, trong khi trọn bộ có hơn 5.000 file, nên
  phần audio mất nhiều giờ. Có thể nạp `textbook,meanings,hsk1-topic,exams,dictionary-extras` trước rồi chạy hai nhóm audio sau.
- `seed:dictionary` chạy lại sau khi nạp giáo trình là an toàn: chỉ từ của CC-CEDICT mới được gắn nguồn CC-CEDICT.
- **Token:** `JWT_EXPIRES_IN` mặc định 15 phút. Đặt dài hơn ở backend đích trong lúc nạp, hoặc lấy token
  mới rồi chạy lại.
- DB đã có `bank-reading-01` hay đề mẫu từ lần nạp cũ: lệnh này dùng sổ mới nên sẽ tạo bản thứ hai. Nên
  nạp vào DB trống. Nếu phải giữ DB cũ, chép sổ đề cũ vào `<work-dir>/exam-ledger.json`: đề mẫu chạy tiếp được,
  còn `bank-reading-01` sẽ dừng ở `question_changed` (mục 4 của
  [hsk30-exam-tags.md](../content/hsk30-exam-tags.md)).

## 13. Audio giọng đọc tổng hợp (`content:tts`, Kokoro, Q508)

Chạy offline trên máy dev, không gọi mạng. Cần `ffmpeg` và model ở `~/hsk-models/kokoro-multi-lang-v1_1` (nguồn, sha256,
giấy phép, số đo: [tts-provider-comparison.md](../content/tts-provider-comparison.md), mục "Kokoro").

```bash
cd backend
# dựng lại manifest khi bài hay đề đổi; nội dung đổi thì review về pending. Có --seeddata-root mới dựng manifest từ vựng
npx ts-node scripts/content/build-kokoro-manifests.ts [--seeddata-root <seeddata>]
npm run content:tts -- --manifest content/hsk1/audio/kokoro-slice-01.json --dry-run
npm run content:tts -- --manifest content/hsk1/audio/kokoro-slice-01.json --draft   # bản nghe thử
npm run content:tts -- --manifest content/hsk1/audio/kokoro-slice-01.json           # chỉ chạy khi đã duyệt
```

Cờ khác: `--model-dir <thư mục>`, `--out <thư mục>` (mặc định `~/hsk-media/kokoro/<tên manifest>`), `--checksums <file>`
(mặc định `checksums.json` trong thư mục ra).

**Thứ tự:** sinh `--draft` → chấm thanh điệu và PO nghe → ghi `review` (người duyệt, ngày, `contentSha256`) → chạy lại không có
`--draft`. Trước lượt cuối, chạy `--dry-run` và chỉ đi tiếp khi `planned=0`: file PO đã nghe được giữ nguyên. `planned` khác 0 nghĩa là cách đọc,
giọng hoặc code sinh âm đã đổi, phải nghe lại. Đừng xoá thư mục ra giữa hai bước, vì sinh lại cho bản
khác (model có nhiễu). Không dùng chung `--out` cho hai manifest: 20 câu Nghe trùng `sourceKey` nên sẽ ghi đè nhau.

**Nạp (Q536).** mp3 không vào repo; repo giữ `<manifest>.checksums.json` cạnh manifest, là bản sao của `checksums.json` trong thư mục ra. Lệnh nạp từ chối
manifest chưa duyệt, file thiếu, file khác sha256 hoặc sinh từ cách đọc cũ. Sinh lại thì phải chấm lại, chép lại sổ này rồi mới nạp.
Cách này chỉ dùng cho DB chưa nạp audio đó. DB đã nạp thì lệnh không thay audio: câu Nghe dừng ở `question_changed` (tạo revision qua CMS rồi cập nhật sổ đề),
từ giữ mp3 cũ và chỉ được đếm ở `skippedHasAudio`.

```bash
npm run content:import:kokoro-words -- --manifest content/hsk1/audio/kokoro-hsk1-words.json --audio-dir <thư mục mp3> --ledger <sổ>
npm run content:import:exam -- --file content/hsk1/exam/mock-01.json --images <demo/images> --ledger <sổ đề> \
  --question-audio content/hsk1/audio/kokoro-mock-01-listening.json --audio-dir <thư mục mp3> --publish
```

Lệnh đầu chỉ gắn cho từ chưa có audio, không thay bản thu. Cả hai nằm sẵn trong `content:load:demo --kokoro-root` (mục 12).
Ghi công ở câu hướng dẫn của đề và Phụ lục A của điều khoản, không ở trình phát (Q537).

**Cách đọc.** Mỗi mục hoặc lượt thoại có `voice` (speaker id: 3–57 nữ, 58–102 nam), `text` và `pinyinTone`:

- `pinyinTone` là cách đọc **sau biến điệu**, thanh nhẹ là 5, khoảng trắng giữa các từ: 我想买一个书包 →
  `wo2 xiang2 mai3 yi2 ge5 shu1bao1`; 哪儿 → `nar3`; ü viết `v`.
- Thiếu cách đọc cho bất kỳ chữ nào, thừa âm tiết, hoặc văn bản có số hay chữ Latin thì manifest bị từ chối, kể cả với `--draft`. Nhờ
  vậy không cần danh sách chữ đa âm riêng. Script **không** biết cách đọc có đúng nghĩa hay không (长 ghi nhầm `zhang3` vẫn
  qua): người duyệt manifest kiểm.
- `spokenPinyin()` (`kokoro-phones.ts`) đổi pinyin đã duyệt thành `pinyinTone`: biến điệu 一, 不 và chuỗi thanh 3. Phải sửa tay: 一
  giữa động từ lặp (看一看), 一 chỉ thứ tự (一楼, 一年级) hoặc tách khỏi từ của nó (`xīngqī yī`), 一 trong số ghép (一百一十), và thanh 3 trước thanh 3
  đã thành thanh nhẹ (哪里).
- `repeat: { times, pauseMs }` đọc cả mục nhiều lần; `breakMs` là nghỉ giữa hai lượt thoại.

**Văn bản 1–3 âm tiết** không có dấu câu ở giữa được đọc giữa hai câu dẫn rồi cắt ra. Nếu mọi câu dẫn đều không cắt được, lệnh dừng với
`không cắt được "…"`: đổi `voice` của mục đó.

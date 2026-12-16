# P0 Data Dictionary — HSK 3.0 APP

> Phiên bản: `2.1.0-p0-hardening`
> Ngày chốt: `2026-08-10`
> Nguồn kỹ thuật chuẩn: `backend/prisma/schema.prisma` và các migration trong `backend/prisma/migrations/`
> Phạm vi: Web MVP P0; mô tả 57 bảng tại migration 15 (2026-08-10). Schema hiện có 60 model sau migration 16–20 (`MediaIngestion`, `MediaUploadRateLimit`, `RateLimitCounter` và các cột provenance/telemetry của Media chưa được bổ sung vào tài liệu này; xem `backend/prisma/schema.prisma` và runbook migration mục 18).

## 1. Nguyên tắc mô hình dữ liệu

- PostgreSQL là nguồn dữ liệu chuẩn; Prisma schema là mô hình ứng dụng, còn migration SQL là lịch sử triển khai bất biến.
- Mọi thay đổi production phải đi qua migration đã review. Không dùng `prisma db push` trên shared/staging/production.
- HSK 3.0 dùng bảy nhóm học: `HSK1` đến `HSK6` và `HSK7_9`. Mọi target/awarded band phải thuộc `Level.minBand..maxBand` tương ứng; `HSK7_9` nhận 7–9.
- Email được canonicalize bằng `lower(btrim(email))` và unique không phân biệt hoa/thường ở database.
- Token xác thực, refresh session, reset password và verify email chỉ lưu hash; tuyệt đối không lưu raw token.
- Dữ liệu lịch sử quan trọng dùng snapshot và event append-only. Sửa nội dung sau khi người dùng làm bài không được làm thay đổi lịch sử chấm điểm.
- `ReviewCard` là source of truth của SRS. `UserWordProgress` chỉ giữ để tương thích runtime cũ và phải được loại bỏ bằng migration riêng sau khi chuyển đổi hoàn tất.
- `deletedAt` là soft-delete cho tài khoản/nội dung/media. Hard-delete User/Lesson/ReviewSession bị cấm ở MVP; account deletion dùng lifecycle/anonymization theo ADR-001.

## 2. Quy ước chung

| Quy ước | Ý nghĩa |
| --- | --- |
| `id Int` | Khóa chính tăng tự động cho bảng giao dịch/aggregate thông thường. |
| `id BigInt` | Khóa chính cho event/audit/error log có tốc độ tăng cao. |
| `createdAt`, `updatedAt` | Mốc tạo/cập nhật theo UTC; client tự hiển thị theo timezone hồ sơ. |
| `status` | Enum lifecycle; không suy luận trạng thái chỉ từ timestamp. |
| `version` | Phiên bản nội dung/answer dùng cho optimistic control hoặc snapshot. |
| `idempotencyKey` | Khóa retry an toàn, luôn unique trong đúng scope nghiệp vụ. |
| `dataSourceId` | Provenance của dữ liệu import/biên soạn; `NULL` chỉ dành cho nội dung chưa gắn nguồn hợp lệ. |
| `createdById`, `updatedById`, `publishedById` | Actor quản trị content mutable thường dùng `SET NULL`; actor của immutable revision/audit dùng `RESTRICT` và được anonymize tại User row. |
| `Json` | Chỉ dùng cho payload biến đổi; các thuộc tính cần lọc, join, unique hoặc CHECK phải là cột typed. |

## 3. Identity, onboarding và privacy — 12 bảng

| Bảng | Mục đích | Trường nghiệp vụ chính | Khóa và bất biến |
| --- | --- | --- | --- |
| `User` | Tài khoản và vòng đời đăng nhập. | `email`, `password` (hash), `role`, `status`, `failedLoginAttempts`, `lockUntil`, `emailVerifiedAt`, `lastLoginAt`, `deletedAt`. | PK `id`; unique email Prisma và unique functional `lower(btrim(email))`; số lần lỗi không âm; user bị khóa/suspend không được login. |
| `UserProfile` | Hồ sơ hiển thị và locale. | `displayName`, `avatarUrl`, `locale`, `timezone`, `reminderDeviceSeenAt` (M7.3, Q485: lần cuối app báo đang nhắc học trên một máy; không có mã thiết bị). | `userId` unique, FK cascade; quan hệ 1–1 với `User`. |
| `UserSession` | Refresh/device session có thể thu hồi. | `tokenHash`, `deviceId`, `userAgent`, `ipAddress`, `lastSeenAt`, `expiresAt`, `revokedAt`, `revocationReason`. | `tokenHash` unique; index active session theo `userId`; chỉ lưu hash. |
| `PasswordResetToken` | Một lần reset mật khẩu. | `tokenHash`, `expiresAt`, `usedAt`. | `tokenHash` unique; FK user cascade; chỉ lưu hash. |
| `EmailVerificationToken` | Một lần xác minh email. | `tokenHash`, `expiresAt`, `usedAt`. | `tokenHash` unique; FK user cascade; chỉ lưu hash. |
| `UserGoal` | Mục tiêu học chủ động. | `targetLevelId`, `targetBand`, `dailyMinutes`, `learningPurpose`, reminder, `startDate`, `isActive`. | Band phải thuộc khoảng level; phút/ngày dương; `learningPurpose` enum nullable (`communication`, `study_abroad`, `hsk_exam`, `work`); level `RESTRICT`. |
| `PlacementAttempt` | Kết quả kiểm tra đầu vào. | `status`, `score`, `detailSnapshot`, `recommendedLevelId`, `recommendedBand`, timestamps. | Trạng thái và timestamp hoàn thành phải nhất quán; recommended band phải thuộc level. |
| `LearningPlan` | Lộ trình học được sinh cho user. | `targetLevelId`, `targetBand`, `generatedFromPlacementId`, `status`, `startDate`, `endDate`. | Ngày kết thúc không trước ngày bắt đầu; target band hợp lệ. |
| `LearningPlanItem` | Bài học theo thứ tự trong lộ trình. | `lessonId`, `orderIndex`, `scheduledDate`, `status`, timestamps. | Unique `(learningPlanId, orderIndex)` và `(learningPlanId, lessonId)`. |
| `Consent` | Bằng chứng đồng ý chính sách. | `type`, `consentVersion`, `policyVersion`, `documentSha256`, `channel` (`signup`/`reconsent`/`settings`), `grantedAt`, `revokedAt`. Với `terms`/`privacy`: `consentVersion` = `policyVersion` = version văn bản đã đồng ý, `documentSha256` = hash phiên bản đó. Với `analytics`/`marketing`/`pronunciation`: cả hai version là `'1'` (một dòng mỗi user, bật/tắt bằng `revokedAt`), `documentSha256` là `NULL` (M1.7b2). | Unique `(userId, type, consentVersion)`; revoke không trước grant; `documentSha256` hex thường 64 ký tự và chỉ có ở `terms`/`privacy`. Không lưu IP/user-agent (Q192). |
| `LegalDocumentVersion` | Phiên bản văn bản pháp lý đã publish (Q197). | `type` (`terms`/`privacy`), `version`, `sha256`, `effectiveAt`, `createdAt`. | Unique `(type, version)`; `sha256` hex thường 64 ký tự; chỉ thêm dòng qua `npm run legal:register-version`, không route sửa/xoá. |
| `DataExportJob` | Yêu cầu xuất dữ liệu cá nhân. | `status`, `outputStorageKey`, `outputExpiresAt`, timestamps, error fields. | Lifecycle timestamp hợp lệ; index queue theo status. |
| `AccountDeletionRequest` | Yêu cầu đóng/xóa tài khoản có kiểm soát. | `status`, `reason`, `verifiedAt`, `scheduledAt`, `completedAt`, `cancelledAt`, error fields. | FK `User` dùng `RESTRICT`; chưa cho xóa vật lý trực tiếp. |

## 4. Provenance và media — 2 bảng

| Bảng | Mục đích | Trường nghiệp vụ chính | Khóa và bất biến |
| --- | --- | --- | --- |
| `DataSource` | Registry nguồn, phiên bản, license và checksum. | `code`, `name`, `version`, URL, `license`, `attribution`, `receivedAt`, `importedAt`, `contentHash`, `notes`. | `code` unique; `(name, version)` unique; 7 nguồn `HSK_WORD_LIST_*`: GF0025-2021, số hoá ivankra/hsk30 MIT (Q180, migration `20261214130000_hsk_word_list_provenance`). |
| `Media` | Asset metadata độc lập storage provider. | `url`, `type`, MIME, size/duration, provider/key, filename, checksum, `processingStatus`, `metadata`, provenance, soft-delete. | `url` unique; `(storageProvider, storageKey)` unique; size/duration không âm; chỉ media `ready` nên được publish. |

## 5. Curriculum, dictionary và lesson content — 14 bảng + 7 bảng khung HSK 3.0

| Bảng | Mục đích | Trường nghiệp vụ chính | Khóa và bất biến |
| --- | --- | --- | --- |
| `Level` | Nhóm cấp độ HSK ổn định. | `name`, `code`, `orderIndex`, `minBand`, `maxBand`, `curriculumVersion`, publish/ownership/provenance. | `name`, `code`, `orderIndex` unique; chỉ `HSK1..HSK6, HSK7_9`; band bao phủ 1..9 không chồng. |
| `Lesson` | Đơn vị học theo level, hoặc theo unit của khoá (ADR-009). | `levelId` (nullable từ C3b-1), `title`, `description`, `orderIndex`, `slug`, cover, publish/ownership. | `slug` unique; `(levelId, orderIndex)` unique (NULL không va nhau); CHECK `Lesson_level_or_unit_check`: `levelId` hoặc `courseUnitId` phải có. |
| `Topic` | Phần nội dung trong lesson. | `lessonId`, `type`, `content`, `orderIndex`, premium/lock, publish/ownership. | `(lessonId, orderIndex)` unique; JSON `content` phải được DTO/schema runtime validate. |
| `Story` | Bài đọc/câu chuyện theo level, tùy chọn gắn lesson. | `levelId`, `lessonId`, `title`, `content`, `slug`, `orderIndex`, publish/ownership. | `slug` unique; trigger deferred bảo đảm story và lesson cùng level. |
| `Word` | Headword từ điển. | `hanzi`, `traditional`, `pinyin`, `pinyinNormalized`, tone, example, media, `isPure`, publish/ownership. | Unique `(hanzi, pinyin, pinyinTone)` `NULLS NOT DISTINCT` (Q358, migration `20261119150000_word_unique_by_tone_add_gan4`: một dòng cho mỗi cách đọc có thanh, vd. 干 gān / 干 gàn); pinyin normalized bắt buộc; public prefix search dùng partial `text_pattern_ops` index; soft-delete. |
| `WordSource` | Quan hệ nhiều nguồn cho một headword. | `dataSourceId`, `sourceKey`, `isPrimary`. | Unique `(wordId, dataSourceId)`; FK nguồn `RESTRICT`. |
| `WordMeaning` | Nghĩa có thứ tự và ngôn ngữ độc lập. | `meaningOrder`, EN/VI và bản normalized, POS, usage, note, provenance. | Unique `(wordId, meaningOrder)`; ít nhất một trong EN/VI có giá trị; không tự dịch EN thành VI. |
| `WordLevel` | Headword thuộc nhóm HSK nào và theo nguồn nào. | `wordId`, `levelId`, `dataSourceId`. | Unique `(wordId, levelId)`; provenance cho membership. |
| `LessonWord` | Từ được dạy trong lesson/topic. | `lessonId`, `topicId`, `wordId`, `orderIndex`. | Unique `(lessonId, wordId)`; trigger deferred bảo đảm topic thuộc chính lesson. |
| `Sentence` | Câu ví dụ tái sử dụng. | Hanzi, pinyin, nghĩa EN/VI, audio, publish/ownership/provenance. | Index tìm kiếm hanzi/pinyin; ít nhất nội dung Hanzi không rỗng. |
| `LessonWordExample` | Câu ví dụ của một từ trong lesson. | `lessonWordId`, `sentenceId`, `orderIndex`. | Unique `(lessonWordId, sentenceId)`. |
| `LessonSentence` | Câu xuất hiện độc lập trong lesson. | `lessonId`, `sentenceId`, `orderIndex`. | Unique `(lessonId, sentenceId)`. |
| `LessonExercise` | Bài tập tương tác thuộc lesson/topic. | `type`, `prompt`, `content`, `answer`, `explanation`, `version`, order, publish. | Trigger deferred bảo đảm topic cùng lesson; JSON được validate theo `ExerciseType`; version dương. |
| `PronunciationPractice` | Mục luyện phát âm theo word hoặc sentence. | `lessonId`, `topicId`, `wordId`/`sentenceId`, `targetType`, text/pinyin/audio, order, publish. | CHECK yêu cầu đúng một target tương ứng type; trigger bảo đảm topic cùng lesson. |

### 5.1 Khung chuẩn HSK 3.0 (Q356, migration `20261119090000_hsk_framework_characters_grammar`)

Theo GF0025-2021 《国际中文教育中文水平等级标准》. Chỉ thêm bảng/cột, chưa nạp dữ liệu: chữ Hán, ngữ pháp, Hán Việt,
lượng từ và đồng/trái nghĩa chờ file nguồn có giấy phép (không lấy từ Hanzii hay app bên thứ ba).

| Bảng / cột | Mục đích | Trường nghiệp vụ chính | Khóa và bất biến |
| --- | --- | --- | --- |
| `Character` | Chữ Hán đơn trong 汉字表. | `hanzi`, `traditional`, `pinyin`, `hanViet`, `strokeCount`, `strokeData`, `dataSourceId` (nguồn của nét), `radicalId` (M3.4d). | `hanzi` unique; `radicalId` `SET NULL` khi xoá bộ; CHECK đúng 1 ký tự (`hanzi`, `traditional`); `strokeCount > 0`. |
| `CharacterLevel` | Chữ thuộc cấp nào; `handwriting` = thuộc 手写汉字表 (chữ phải viết tay). | `characterId`, `levelId`, `handwriting`, `dataSourceId`. | Unique `(characterId, levelId)`; index `(levelId, handwriting)`; cascade theo chữ và cấp. |
| `GrammarPoint` | Điểm ngữ pháp trong 语法等级大纲. | `code` (`HSK1-G001`), `levelId`, `orderIndex`, `category`, `title`, `pattern`, `descriptionVi`, `status`. | `code` unique, CHECK `^HSK[1-9](_9)?-G[0-9]{3}$`; unique `(levelId, orderIndex)`; FK cấp `RESTRICT`. |
| `Radical` | Bộ thủ Khang Hy (M3.4d, migration `20261214120000_hanzi_radicals`). | `code` (mã `kRSUnicode`, `149'` là dạng giản thể, `64:扌` là dạng biến thể của bộ 64), `hanzi`, `hanViet`, `strokeCount` (của dạng trong `hanzi`), `dataSourceId`. | `code` unique; `dataSourceId` `SET NULL`. |
| `Word.hanViet` | Âm Hán Việt của từ, ghép máy từ `Character.hanViet` khi mọi chữ có đúng một âm; âm admin nhập trong CMS được giữ. | Chuỗi tuỳ chọn. | CHECK không rỗng khi có. |
| `WordMeasureWord` | Lượng từ đi với danh từ (`本` cho `书`). | `wordId`, `measureWordId`, `orderIndex`, `dataSourceId`. | Unique `(wordId, measureWordId)`; CHECK không tự trỏ. |
| `WordRelation` | Đồng nghĩa / trái nghĩa (`WordRelationType`). | `wordId`, `relatedWordId`, `type`, `dataSourceId`. | Unique `(wordId, relatedWordId, type)`; CHECK không tự trỏ; quan hệ một chiều, nạp cả hai chiều nếu cần. |
| `WordExample.grammarPointId` | Câu ví dụ minh hoạ điểm ngữ pháp nào. | FK tuỳ chọn. | `SET NULL` khi xoá điểm ngữ pháp; index. |
| `QuestionWord` | `target_words` của câu hỏi thi. | `questionId`, `wordId`. | Unique cặp; metadata ngoài revision như `LessonWord` (Q179). |
| `QuestionGrammarPoint` | `grammar_ids` của câu hỏi thi. | `questionId`, `grammarPointId`. | Unique cặp; metadata ngoài revision. |

Nét chữ (Q357): `Character.strokeData = { strokes[], medians[] }` và `strokeCount` nạp từ Make Me a Hanzi
`graphics.txt` (Arphic Public License, DataSource `MAKEMEAHANZI_GRAPHICS`, migration
`20261119130000_makemeahanzi_data_source`) bằng `npm run dictionary:import:strokes -- --manifest
content/hanzi/makemeahanzi/graphics-hsk1-9/manifest.json` (các phần tối đa 600 dòng, M7.5a Z2) — 2970 chữ của từ vựng HSK 3.0 cấp 1–9 (M7.5a, Q465); không ghi đè chữ của nguồn khác,
không lấy pinyin/Hán Việt (`dictionary.txt` là LGPL, không dùng). `CharacterLevel` vẫn trống tới khi có 汉字表 chính thức.

Bộ thủ, âm Hán Việt và lượng từ (M3.4d, Q492–Q494):
- Bộ thủ: trích `kRSUnicode` và `CJKRadicals.txt` của Unicode 17.0.0 (Unicode License V3, DataSource `UNIHAN`) cho
  2970 chữ vào `backend/content/hanzi/unihan/`; sinh lại bằng `npm run dictionary:build:unihan`.
- Dạng của bộ trong từng chữ (打 là 扌, 拿 là 手): `backend/content/hanzi/radical-forms.tsv`, soạn và duyệt độc lập như lô
  Hán Việt (Q493); mỗi dạng là một hàng `Radical`, chữ không có trong tệp dùng dạng chung của mã.
- Âm Hán Việt: `backend/content/hanzi/han-viet/`, mỗi lô ghi người soạn, người duyệt, ngày và sha256 (Q493). Nhập cùng
  bộ thủ bằng `npm run dictionary:import:hanzi-info`; tệp khác bản đã duyệt bị từ chối.
- Lượng từ: `CL:` của CC-CEDICT đã khoá, chỉ cho từ có cấp HSK, `WordMeasureWord.dataSourceId` là nguồn CC-CEDICT;
  `npm run dictionary:import:measure-words`. Hàng của nguồn khác không bị đụng.
- Không có nguồn cho đồng/trái nghĩa và cờ viết tay: để trống.

Provenance pinyin và chữ phồn thể (Q365, chỉ là luật, không đổi schema):

- `Word.pinyin`, `Word.pinyinTone`, `Word.traditional` thuộc về nguồn chính của từ (`WordSource.isPrimary`), ghi công theo
  `DataSource` đó. Từ điển nạp bằng `scripts/dictionary/seed.ts` có nguồn chính CC-CEDICT (CC BY-SA 4.0) và lấy
  `pinyinTone`, `traditional` từ đó. Từ giáo trình mà importer M2.13 (`import-textbook-content.ts`) tạo mới có nguồn chính
  `HSK20_TEXTBOOK_PO_V1`: `pinyin` theo giáo trình (PO 30/11), `pinyinTone` và `traditional` để `null`; từ đã có thì
  importer dùng lại, không đổi nguồn.
- `WordLevel` và thanh của từ thuộc danh sách HSK theo GF0025-2021 (nguồn cấp: `HSK_WORD_LIST_*`): HSK1 sửa ở
  `20261117120000_hsk1_reading_fix_gf0025`, HSK2–HSK7_9 ở `20261214130100_hsk2_9_reading_fix_gf0025`; danh sách thay đổi, người
  duyệt và phần chưa sửa ở `docs/content/gf0025-level-audit.md`.
- `Character.pinyin` và `Character.traditional` **không được điền** khi chưa có nguồn riêng cho chúng: `Character.dataSource`
  chỉ là nguồn của nét (`strokeData`, `strokeCount`). Hiện chỉ `hanzi-strokes.ts` ghi `Character` và nó không ghi hai cột
  này (kiểm từ code 01/12/2026), nên chúng đang `null`.

Điểm ngữ pháp và liên kết câu hỏi (Q357): bản nháp `content/hsk1/grammar/points.json` (38 điểm `HSK1-G001…G038`,
DataSource `HSK30_GRAMMAR_CLAUDE_DRAFT`, migration `20261119140000_hsk1_grammar_data_source`) và
`content/hsk1/exam/mock-01-links.json` (từ đích + mã ngữ pháp cho 40 câu mock-01). `npm run content:check:grammar`
kiểm (mã liên tục, ví dụ ≤ cấp, từ đích là từ ≤ cấp và có trong câu, mã ngữ pháp tồn tại) và in `contentSha256`;
`npm run content:import:grammar -- [--ledger <exam-ledger.json>]` chỉ nạp phần có `review.status = approved`,
người duyệt, ngày và hash khớp (Q185) → `GrammarPoint` (`published`), `QuestionWord`, `QuestionGrammarPoint`.

Kiểm cấp nội dung: `npm run content:check:level -- --level HSKn <file.json>...` (module
`backend/src/modules/content-levels/level-vocabulary.ts`) bảo đảm nội dung cấp N chỉ dùng từ cấp ≤ N theo
`scripts/dictionary/raw/hsk*.json`; tên riêng khai trong `properNames[]` hoặc `--allow`. Từ M2.9b (GĐ5,
11/12/2026) `npm run content:check:pilot` (bài pilot HSK1, bỏ nhãn vai ngữ pháp trong `formula`) và
`npm run content:check:exam` (đề và ngân hàng câu HSK1) chạy luật này ở cấp HSK1 cho mọi file; còn lỗi
thì exit 1.

### 5.2 Khoá học (ADR-009 C1, migration `20261123090000_course_expand`)

Pha expand: bảng rỗng, chưa có API. Bài cũ có `courseUnitId = null` tới khi C2 backfill.

| Bảng / cột | Mục đích | Trường nghiệp vụ chính | Khóa và bất biến |
| --- | --- | --- | --- |
| `Course` | Khoá học: chủ đề, giáo trình, chuyên ngành. | `code`, `kind`, `curriculumVersion`, `title`, `orderIndex`, `status`, `keyTextVisible`, `dataSourceId`. | `code`, `orderIndex` unique; CHECK `code` `^[A-Z0-9_]{3,40}$`, `curriculumVersion` null/`HSK_2_0`/`HSK_3_0`, `orderIndex > 0`. |
| `CourseUnit` | Một quyển/tập hoặc module của khoá. | `courseId`, `orderIndex`, `gradeNumber`, `volume`, `title`, `levelId`, `status`. | Unique `(courseId, orderIndex)`; CHECK `gradeNumber` null/1–9, `volume` cần `gradeNumber`, `orderIndex > 0`; FK `RESTRICT`. |
| `CourseEnrollment` | Người học theo khoá. | `userId`, `courseId`, `status`, `isCurrent`, `enrolledAt`, `lastActivityAt`, `leftAt`. | Unique `(userId, courseId)`; CHECK `left` ⇔ `leftAt`, `left` ⇒ không `isCurrent`; partial unique một dòng `isCurrent` `active` mỗi user; `userId` `CASCADE` như `Progress`. |
| `Lesson.courseUnitId` | Bài thuộc unit nào. | FK tuỳ chọn tới `CourseUnit`. | Unique `(courseUnitId, orderIndex)`; FK `RESTRICT`; bài không có `levelId` (C3b-1) bắt buộc có unit. |

## 6. Learning, progress và SRS — 10 bảng

| Bảng | Mục đích | Trường nghiệp vụ chính | Khóa và bất biến |
| --- | --- | --- | --- |
| `LessonExerciseAttempt` | Lần nộp bài tập có snapshot. | `attemptNumber`, `answer`, `contentSnapshot`, `exerciseVersion`, score/correct, duration, feedback, `idempotencyKey`, `submittedAt`. | Unique `(userId, exerciseId, attemptNumber)` và `(userId, idempotencyKey)`; snapshot không phụ thuộc nội dung hiện tại. |
| `Progress` | Tổng hợp tiến độ user–lesson. | `status`, score, `completionPercent`, current topic/exercise, time, activity timestamps. | Unique `(userId, lessonId)`; percent 0..100, time không âm; current child được trigger kiểm tra thuộc lesson. |
| `UserTopicProgress` | Tiến độ chi tiết user–topic. | `status`, `completionPercent`, time và activity timestamps. | Unique `(userId, topicId)`; percent 0..100. |
| `LearningEvent` | Event học tập append-only để idempotent và analytics. | `type`, resource FKs, `idempotencyKey`, `metadata`, `occurredAt`. | Unique `(userId, idempotencyKey)`; trigger chặn UPDATE/DELETE. |
| `UserWord` | Danh sách từ user lưu. | `userId`, `wordId`, `createdAt`. | Unique `(userId, wordId)`. |
| `UserWordProgress` | Summary legacy tạm thời. | `status`, timestamps. | Unique `(userId, wordId)`; không phải source of truth SRS. |
| `ReviewCard` | Trạng thái scheduler của một user–word. | `state`, `dueAt`, interval, ease, repetitions, lapses, `lastReviewedAt`, `schedulerVersion`. | Unique `(userId, wordId)`; index due queue `(userId, state, dueAt)`; giá trị scheduler không âm/hợp lệ. |
| `ReviewSession` | Một phiên ôn tập. | `status`, `mode`, planned/reviewed count, `idempotencyKey`, `summary`, timestamps. | Unique `(userId, idempotencyKey)`; counters không âm và reviewed không vượt planned khi planned > 0. |
| `ReviewEvent` | Biến đổi SRS append-only. | Grade; state, due, interval, ease trước/sau; duration; idempotency; reviewed time. | Unique `(cardId, idempotencyKey)`; card/session phải cùng user; trigger chặn UPDATE/DELETE. |
| `PronunciationAttempt` | Lần luyện nói và kết quả chấm. | `practiceId`, audio, score, detail. | Score 0..100 khi có; index lịch sử theo user. |

## 7. CMS workflow, import và audit — 5 bảng

| Bảng | Mục đích | Trường nghiệp vụ chính | Khóa và bất biến |
| --- | --- | --- | --- |
| `ContentRevision` | Snapshot version của entity CMS. | `entityType`, `entityId`, `revision`, `snapshot`, `contentHash`, author. | Unique `(entityType, entityId, revision)`; append-only bằng trigger. |
| `ContentReview` | Quyết định review một revision. | reviewer, `decision`, `note`, timestamp. | Revision cascade; reviewer `SET NULL`; quyết định là enum. |
| `AuditLog` | Nhật ký thao tác quản trị/bảo mật. | actor, action, target, correlation, before/after summary, IP/UA. | Append-only bằng trigger; index actor, target và correlation. Không ghi secret/raw token. |
| `ImportJob` | Job validate/import file có thể retry. | provenance, entity type, status, `idempotencyKey`, filename/checksum, row counters, summary/timestamps. | Idempotency unique; counters không âm và không vượt total. |
| `ImportRowError` | Lỗi có địa chỉ theo dòng import. | `rowNumber`, `errorCode`, `message`, `normalizedPayload`. | Unique `(importJobId, rowNumber, errorCode)`; payload phải được loại secret/PII không cần thiết. |

## 8. Exam engine và result — 14 bảng + 5 bảng blueprint/bộ câu

| Bảng | Mục đích | Trường nghiệp vụ chính | Khóa và bất biến |
| --- | --- | --- | --- |
| `Question` | Question bank tái sử dụng. | `type`, `skill`, media, `answers`, `correctAnswer`, explanation, level/difficulty/objective, version/hash, publish/ownership. | Không thuộc trực tiếp một group; question có thể được dùng trong nhiều test qua `TestQuestion`; difficulty 1..5. |
| `Tag` | Taxonomy câu hỏi. | `name`, `slug`. | Cả hai unique. |
| `QuestionTag` | Quan hệ question–tag. | `questionId`, `tagId`, timestamp. | Composite PK `(questionId, tagId)`. |
| `Test` | Đề thi có version và cửa sổ mở. | level, title/slug, instruction, duration, version/scoringVersion, attempt/pass limits, availability, publish/ownership. | Duration/version dương; availability hợp lệ; slug unique. |
| `TestSection` | Section theo skill trong test. | `skill`, title/instruction, `orderIndex`, duration. | Unique `(testId, orderIndex)` và `(id, testId)` để làm composite FK. |
| `QuestionGroup` | Stimulus/group nằm trong một section của đúng test. | `testId`, `sectionId`, content/media, `orderIndex`. | Composite FK `(sectionId, testId)`; unique `(id, sectionId, testId)`. |
| `TestQuestion` | Một question được chọn vào test. | `testId`, `questionId`, `orderIndex`. | Unique question và order trong mỗi test; question FK `RESTRICT`. |
| `TestQuestionPlacement` | Vị trí section/group đúng context của test. | `testQuestionId`, `testId`, `sectionId`, optional `groupId`, `orderIndex`. | Composite FK xuyên suốt test/section/group chặn cross-test placement; một placement mỗi `TestQuestion`. |
| `ExamAttempt` | Aggregate lần thi. | status, start/expiry/submit, remaining time, score/max, snapshot/scoring version, idempotency, invalidation. | Unique `(userId, idempotencyKey)`; user/test `RESTRICT`; lifecycle timestamp/score hợp lệ; `submittedAt` của bài `submitted` có thể muộn hơn `expiresAt` tối đa 5 s (Q133, ân hạn submit). Partial unique index `ExamAttempt_one_in_progress_per_user_test` bảo đảm tối đa một bài `in_progress` trên mỗi `(userId, testId)`; Prisma không biểu diễn được partial index nên khai báo bằng raw migration: `CREATE UNIQUE INDEX "ExamAttempt_one_in_progress_per_user_test" ON "ExamAttempt"("userId","testId") WHERE "status" = 'in_progress'`. |
| `ExamAttemptSnapshot` | Đề thi bất biến tại thời điểm start. | `testVersion`, `snapshotVersion`, `contentHash`, `payload`; `payload` có `schemaVersion: 1`, `test` (id/title/instruction/levelCode/durationMinutes/passScore/maxScore/scoringVersion), `sections[].groups[].questions[]` với đủ nội dung + media + `correctAnswer`/`explanation` (chỉ nội bộ), `key` câu dạng `q<orderIndex>`. | `attemptId` unique; trigger chặn UPDATE/DELETE; `contentHash` = sha256 của canonical JSON payload; `snapshotVersion = 1`; `testVersion = Test.version`. |
| `ExamAnswer` | Autosave answer theo key trong snapshot. | `snapshotQuestionKey`, optional live question FK, answer, flag, saved version, score/detail, save idempotency. | Unique `(attemptId, snapshotQuestionKey)` và `(attemptId, saveIdempotencyKey)`; history vẫn đúng khi question được sửa/xóa mềm. |
| `ExamAttemptEvent` | Timeline attempt append-only. | event type, `idempotencyKey`, payload, occurred time. | Unique `(attemptId, idempotencyKey)`; trigger chặn UPDATE/DELETE. Event `submitted` (M4.2c) có `metadata = { reason: 'user_submit', answeredCount, unansweredCount, flaggedCount }`, không chứa nội dung đáp án/điểm/result; event `timed_out` dùng `metadata.reason` ∈ `expired_on_start|expired_on_save|expired_on_read|expired_on_submit`. |
| `Result` | Kết quả công bố, tương thích dữ liệu cũ và liên kết attempt mới. | user/test/attempt, `score`/`maxScore`, `passed`, `awardedBand`, `scoringVersion`, `detailJson`, `publishedAt`. | `attemptId` unique; `awardedBand` phải thuộc Level của Test; trigger buộc cùng user/test và attempt đã final; CHECK `maxScore` NULL hoặc (`maxScore` > 0 và `score` nằm trong 0..`maxScore`). |
| `ResultSkillScore` | Điểm thành phần theo skill. | `skill`, `score`, `total`. | Unique `(resultId, skill)`; `score` 0..`total`. |

### 8.1 Blueprint và bộ câu (Q357, migration `20261119120000_exam_blueprints_question_sets`)

| Bảng / cột | Mục đích | Trường nghiệp vụ chính | Khóa và bất biến |
| --- | --- | --- | --- |
| `ExamBlueprint` | Cấu trúc đề chuẩn theo cấp, lưu thành dữ liệu. | `code`, `levelId`, title/instruction, `durationMinutes`, `passScore`, `version`, `status`. | `code` unique (slug); duration/version dương; passScore ≥ 0; blueprint published không bị script ghi đè. |
| `ExamBlueprintSection` | Phần thi theo kỹ năng. | `skill`, title/instruction, `orderIndex`. | Unique `(blueprintId, orderIndex)`; cascade theo blueprint. |
| `ExamBlueprintPart` | Một dạng câu trong phần thi. | `key`, title/instruction, `questionType`, `format` (slug tag), `questionCount`, `fromSet`. | Unique `(sectionId, orderIndex)` và `(sectionId, key)`; `questionCount` 1..50. |
| `QuestionSet` | Bộ câu dùng chung một tranh ghép / bảng đáp án. | `sourceKey`, `levelId`, `skill`, `format`, title/instruction, `audioId`/`imageId`, `status`. | `sourceKey` unique; media `SET NULL`. |
| `QuestionSetItem` | Câu thuộc bộ nào. | `setId`, `questionId`, `orderIndex`. | Mỗi câu tối đa một bộ (`questionId` unique); unique `(setId, orderIndex)`; metadata ngoài revision. |
| `Test.blueprintId`, `Test.generationSeed` | Đề sinh từ blueprint nào, seed nào. | FK tuỳ chọn `SET NULL`, seed chuỗi. | CHECK có seed thì phải có blueprint. |

## 9. Hợp đồng JSON P0

Database chỉ kiểm tra được kiểu `jsonb`; API/service phải validate các contract sau trước khi ghi:

| Trường | Contract tối thiểu |
| --- | --- |
| `Topic.content` | Object có `schemaVersion`, các block có `type`, `order`, payload tương ứng; từ chối key không biết ở phiên bản đang chạy. |
| `Story.content` | Object có `schemaVersion`, paragraphs/blocks theo thứ tự; media tham chiếu bằng ID/key, không nhúng secret URL có thời hạn. |
| `LessonExercise.content` | Prompt assets/options/interaction config phù hợp `ExerciseType`. |
| `LessonExercise.answer` | Đáp án chuẩn và rule chấm; không trả về endpoint learner trước submit. |
| `LessonExerciseAttempt.contentSnapshot` | Bản đầy đủ cần để render/chấm lại, gồm exercise ID/version/hash và đáp án đã đóng băng nếu chính sách cho phép. |
| `PlacementAttempt.detailSnapshot` | Phiên bản thuật toán, input question keys, điểm theo kỹ năng và mapping level/band. |
| `LearningEvent.metadata` | Chỉ metadata analytics đã allow-list; không chứa raw token hoặc audio binary. |
| `ReviewSession.summary` | Scheduler version, tổng grade/state, duration; có `schemaVersion`. |
| `ContentRevision.snapshot` | Full snapshot entity đã normalize, có schema/content version. |
| `AuditLog.beforeSummary/afterSummary` | Summary đã redact password, token, correct answer nhạy cảm và PII không cần thiết. |
| `ImportJob.summary` | Counts, warnings, manifest/version; không thay thế `ImportRowError`. |
| `ExamAttemptSnapshot.payload` | Test/section/group/question placement, content và scoring metadata đã đóng băng; có `schemaVersion` (v1); `test` gồm id/title/instruction/levelCode/durationMinutes/passScore/maxScore/scoringVersion; `sections[].groups[].questions[]` có đủ nội dung + media + `correctAnswer`/`explanation` (chỉ nội bộ) và `key` câu dạng `q<orderIndex>`; `contentHash` = sha256 của canonical JSON payload; `snapshotVersion = 1`, `testVersion = Test.version`. |
| `ExamAnswer.answer` | Answer typed theo question type; DTO giới hạn kích thước và cấu trúc. |
| `Result.detailJson` | Breakdown của lần chấm (M4.3/`exam-score-v1`): `schemaVersion` (1), `attemptScoringVersion` (`ExamAttempt.scoringVersion` đóng băng lúc bắt đầu), `snapshotContentHash` (sha256 payload `ExamAttemptSnapshot`), `counts` (`answeredCount`/`correctCount`/`incorrectCount`/`unansweredCount`), `sections[]` (`key`/`skill`/`questionCount`/`correctCount`/`score`/`maxScore`), `weakAreas[]` (`slug`/`name`/`answered`/`correct`/`accuracy`/`level`) và `questions[]` (`key`/`isCorrect`). Không chứa đáp án, giải thích hay nội dung câu (Q155); endpoint review đọc lại snapshot khi cần. |

## 10. Ownership, xóa và lưu trữ

| Loại dữ liệu | Chính sách P0 |
| --- | --- |
| Nội dung CMS | Soft-delete bằng `deletedAt`; revision/audit không xóa khi nội dung đổi trạng thái. |
| Event/audit/snapshot | Append-only; chỉ retention job được phê duyệt mới archive/purge. |
| Session/token | Thu hồi trước, purge bản hết hạn theo job; token trong DB luôn là hash. |
| User privacy | `AccountDeletionRequest` điều phối; chuyển `deletion_pending`, revoke token/session, loại PII rồi chuyển `anonymized`. Không gọi `DELETE User` trực tiếp; xem ADR-001. |
| Media | Soft-delete metadata, xóa object storage sau grace period và khi không còn reference. |
| Import file | Lưu checksum/manifest lâu dài; raw file theo retention và license của nguồn. |
| Exam attempt/result | Giữ snapshot/scoring version để audit; không chấm lại lịch sử bằng content hiện tại. |

## 11. Backfill đã thực hiện và dữ liệu chưa được suy diễn

- Bảo toàn toàn bộ ID level hiện có; bổ sung `code`, band range và curriculum version tại chỗ.
- Chuẩn hóa `HSK7-9`/`HSK7_9` thành code ổn định `HSK7_9`, không tách thành ba level.
- Backfill `Word.pinyinNormalized`, trạng thái publish, `WordMeaning.meaningOrder` và normalized meanings.
- Gắn provenance baseline CC-CEDICT cho word/meaning hiện hữu; gắn nguồn raw HSK tương ứng cho `WordLevel`.
- Không tự dịch nghĩa tiếng Việt từ nghĩa tiếng Anh. `meaningVi` tiếp tục nullable cho tới khi có nguồn/biên tập hợp lệ.
- License của bảy raw list HSK chưa đủ bằng chứng nên được ghi `NULL` với cảnh báo; không được coi là production-cleared.
- Backfill `ReviewCard` từ dữ liệu user-word legacy khi có. `UserWordProgress` vẫn được giữ cho giai đoạn chuyển runtime.
- Với exam legacy, migration chỉ chuyển placement khi quan hệ không mơ hồ; nếu group/test không khớp thì migration dừng thay vì đoán.
- Hardening preflight không phát hiện band/SRS ownership sai trên local; không cần suy diễn hoặc sửa row. Shared pinyin normalizer cũng khớp toàn bộ 121.856 search key hiện hữu.

## 12. Ngoài phạm vi P0

Các module P1/P2 chưa được coi là schema hoàn tất: subscription/payment, social/community, gamification nâng cao, notification đa kênh, offline sync, teacher/classroom, AI tutor memory/evaluation, data warehouse/experimentation và lifecycle object-storage hoàn chỉnh. Mỗi module phải có ADR, threat model và migration riêng trước khi kích hoạt runtime.

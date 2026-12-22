# P0 Schema Migration Runbook — HSK 3.0 APP

> Phiên bản runbook: `1.11.1`
> Áp dụng cho chuỗi migration P0 đến ngày `2026-11-02`.
> Mục tiêu: deploy có kiểm chứng, bảo toàn ID và dữ liệu hiện hữu, dừng an toàn khi phát hiện dữ liệu mơ hồ.

## 1. Chuỗi migration bắt buộc

| Thứ tự | Migration                                                | Capability                                                                                                 |
| ------ | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| P0-00  | `20260810090000_p0_schema_foundation_level`              | Level code/band/curriculum version, dữ liệu HSK7_9, awarded band.                                          |
| P0-01  | `20260810091000_p0_identity_onboarding_privacy`          | Account lifecycle, session/token hash, profile, goal, placement, plan, consent/privacy.                    |
| P0-02  | `20260810092000_p0_cms_provenance_import_audit`          | CMS ownership/publish, provenance, media metadata, revision/review, audit và import.                       |
| P0-03  | `20260810093000_p0_learning_progress_srs`                | Progress/activity, attempt snapshot, SRS và cross-level/lesson invariants.                                 |
| P0-04  | `20260810094000_p0_exam_attempt_snapshot`                | Question placement đúng context, attempt/autosave/snapshot/result integrity.                               |
| P0-H   | `20260810113000_p0_integrity_hardening`                  | Band integrity, SRS ownership, immutable retention FK và public dictionary prefix indexes.                 |
| P0-C   | `20260810143000_p0_integrity_concurrency_serialization`  | Serialize band/ownership invariant, owner immutable và `ON UPDATE RESTRICT` cho history FK.                |
| CMS-R  | `20260810170000_content_review_immutability`             | Chặn UPDATE/DELETE `ContentReview` bằng immutable trigger dùng chung.                                      |
| ACT-I  | `20260810210000_lesson_activity_integrity`               | Submitted attempt immutable, LearningEvent coherence và bảo vệ parent location của activity history.       |
| EX-A   | `20260811120000_exercise_authoring_import_validation_v1` | Exercise provenance/media/actor fields, revision parent/hash, publish readiness và archive-only lifecycle. |
| SEC-M  | `20260812130000_secure_media_ingestion_v1`               | Private media ingestion state, fencing, rate limit và completed↔Media coherence.                           |
| MED-H  | `20260813120000_media_provenance_provider_hardening`     | Immutable provenance snapshot/parent guard và unknown-PUT absence observation.                             |
| MED-T  | `20260813163000_media_lifecycle_telemetry_truthfulness`  | Terminal-state/fencing/DB-owned timestamp cho MediaIngestion; failureCode và telemetry truthfulness.        |
| MED-A  | `20260813193000_media_cleanup_audit_integrity`           | Ràng buộc AuditLog ↔ MediaIngestion cleanup (deferred constraint trigger); preflight từ chối row processing. |
| RL-C   | `20260914090000_rate_limit_counter`                      | Bảng purgeable `RateLimitCounter` cho throttler toàn cục dùng chung giữa các replica (mục 18).             |
| ONB-U  | `20260916090000_user_active_goal_plan_unique`            | Partial unique index: tối đa một `UserGoal` active và một `LearningPlan` active mỗi user (mục 20).         |
| PGB-S  | `20260929162559_pgboss_schema`                           | Worker job queue schema `pgboss` cho pg-boss 12 (mục 21).                                                  |
| ONB-LP | `20261005023447_user_goal_learning_purpose`             | Enum `LearningPurpose` và cột `learningPurpose` trên `UserGoal` lưu lý do học (mục 22).                   |
| QB-1   | `20261023170000_question_objective_types`                | Enum `QuestionType` thêm `true_false`, `fill_blank`, `arrange_sentence` cho ngân hàng câu hỏi (mục 23).   |
| EXAM-U | `20261027090000_exam_attempt_one_in_progress`            | Partial unique index: tối đa một `ExamAttempt` `in_progress` mỗi `(userId, testId)` (mục 24).             |
| EXAM-R | `20261102103000_exam_result_score_summary`               | `Result.maxScore`/`passed` nullable + CHECK `score <= maxScore` khi có `maxScore` (mục 25).                |
| PILOT  | `20261102150000_pilot_content_data_source`               | Data-only: nguồn `HSK30_PILOT_ORIGINAL_V1` cho nội dung pilot HSK1, `ON CONFLICT ("code") DO NOTHING` (mục 26). |
| DEL-ADM | `20261102160000_admin_initiated_account_deletion`       | `AccountDeletionInitiator` enum, `initiatedBy`/`actorId`, partial unique index một `requested`/user (mục 27). |
| SRS-R3  | `20261111120000_srs_relearning_and_event_source`         | Enum `ReviewCardState` thêm `relearning`, enum `ReviewEventSource` (`flashcard`), cột `ReviewEvent.source` (mục 28). |
| REV-P   | `20261112170000_review_preference`                       | Bảng `ReviewPreference` (một dòng mỗi user): `dailyCardLimit` 10/20/30, `levelCodes` (mục 30). |
| DICT-X  | `20261116090000_word_example_and_trigram_search`         | `pg_trgm`, bảng `WordExample`, unique `WordMeaning(id, wordId)`, cột sinh `Word.pinyinCompact`, GIN trigram cho tra từ (mục 31). |
| EX-M    | `20261121090000_exercise_type_matching`                  | Enum `ExerciseType` thêm `matching` cho bài tập ghép cặp (mục 32). |
| CRS-C1  | `20261123090000_course_expand`                           | ADR-009 C1 expand: bảng `Course`, `CourseUnit`, `CourseEnrollment`, cột `Lesson.courseUnitId` nullable, CHECK và partial unique `isCurrent` (mục 33). |
| EX-D    | `20261211090000_exercise_type_dictation`, `20261211090100_dictation_audio_scope` | Enum `ExerciseType` thêm `dictation`; CHECK phạm vi `mediaId` và hàm trigger publish nhận cả `dictation` (mục 47). |

Không đổi nội dung một migration đã được áp ở bất kỳ environment dùng chung nào. Sửa lỗi bằng migration mới theo hướng forward-fix.
Toàn project hiện có 50 migration (đến `20261207150000_ai_scenario_and_rag_marker`; đếm bằng `ls backend/prisma/migrations | grep -c '^2'`); hardening luôn dùng forward migration mới. Ngoại lệ duy nhất đã được Tech Lead duyệt là H.11a (mục 19): bỏ dòng `BEGIN;`/`COMMIT;` khỏi sáu migration, không đổi câu lệnh nào khác. Các con số 15/16/17/19 và checksum ở những mục đánh ngày 11–13/08 bên dưới là bằng chứng lịch sử tại thời điểm đó.

## 2. Điều kiện trước khi chạy

- PostgreSQL và extension mặc định của project hoạt động; user deploy có quyền tạo table/index/constraint/function/trigger.
- Node/npm dependencies của `backend` đã cài đúng lockfile.
- `DATABASE_URL` trỏ đúng database đích; tuyệt đối không dùng tên database suy diễn từ biến rỗng.
- Có backup đã kiểm tra đọc được và biết RPO/RTO của environment.
- Không có migration lỗi/đang chạy và không có schema drift chưa giải thích.
- Dừng job import, CMS publish và các worker ghi dữ liệu trong maintenance window.
- Với production, đã xác minh license/attribution của nguồn HSK. Migration có thể lưu metadata nguồn nhưng không thay thế legal approval.

## 3. Cổng kiểm tra source và lịch sử migration

Từ thư mục `backend`:

```bash
npx prisma format
npx prisma validate
npx prisma generate
npx prisma migrate status
shasum -a 256 prisma/migrations/20260611041059_add_exam_sections_groups/migration.sql
shasum -a 256 prisma/migrations/20260811120000_exercise_authoring_import_validation_v1/migration.sql
```

Checksum migration lịch sử `20260611041059_add_exam_sections_groups` phải khớp `_prisma_migrations.checksum`. File lịch sử từng có ký tự fence Markdown thừa ở đầu và đã được phục hồi đúng source; không sửa lại migration này.

Checksum EX-A của artifact frozen đã verify trên fresh disposable database ngày `2026-08-11` là `74944a7d95fabc02a0e84fe39b91543ac41a63e4714cfcaf389e81fe432d9f7c`. Trước deploy, source checksum phải khớp change record và, nếu environment đã apply, `_prisma_migrations.checksum`; nếu khác phải dừng, không sửa migration đã áp.

Kiểm tra migration-history → datamodel bằng shadow database rỗng riêng, rồi kiểm tra database đích → datamodel; không chạy `db push`:

```bash
npx prisma migrate diff \
  --from-migrations prisma/migrations \
  --to-schema-datamodel prisma/schema.prisma \
  --shadow-database-url "$SHADOW_DATABASE_URL" \
  --exit-code

npx prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --exit-code
```

Ở database chưa nhận P0, diff đương nhiên liệt kê thay đổi P0. Mọi khác biệt ngoài mười migration P0/runtime reliability đã review phải được dừng và điều tra.

## 4. Kiểm tra dữ liệu trước migration

Chạy read-only SQL sau và lưu kết quả vào change record:

```sql
SELECT COUNT(*) AS users FROM "User";
SELECT COUNT(*) AS levels FROM "Level";
SELECT COUNT(*) AS words FROM "Word";
SELECT COUNT(*) AS meanings FROM "WordMeaning";
SELECT COUNT(*) AS word_levels FROM "WordLevel";
SELECT COUNT(*) AS tests FROM "Test";
SELECT COUNT(*) AS test_questions FROM "TestQuestion";
SELECT COUNT(*) AS results FROM "Result";

SELECT lower(btrim(email)) AS canonical_email, COUNT(*)
FROM "User"
GROUP BY lower(btrim(email))
HAVING COUNT(*) > 1;

SELECT id, name, "orderIndex" FROM "Level" ORDER BY "orderIndex", id;
```

Kỳ vọng:

- Query canonical email không trả dòng. Nếu có, dừng để merge/đổi tài khoản bằng quyết định nghiệp vụ; migration không tự đoán.
- Level hiện hữu phải map rõ sang HSK1..6 hoặc HSK7-9/HSK7_9.
- Ghi lại row count để so sánh sau migration.

Nếu có dữ liệu exam legacy, kiểm tra ambiguity trước P0-04:

```sql
SELECT q.id AS question_id, q."groupId", tq."testId", qg."testId" AS group_test_id
FROM "Question" q
JOIN "TestQuestion" tq ON tq."questionId" = q.id
JOIN "QuestionGroup" qg ON qg.id = q."groupId"
WHERE q."groupId" IS NOT NULL
  AND qg."testId" <> tq."testId";
```

Không được có dòng. Migration sẽ dừng khi gặp placement mơ hồ/cross-test.

Trước EX-A, audit Exercise legacy bằng truy vấn chỉ đọc:

```sql
SELECT id, "lessonId", "topicId", type, version, status, "deletedAt"
FROM "LessonExercise"
WHERE status = 'published'
ORDER BY id;

SELECT id, status, "deletedAt"
FROM "LessonExercise"
WHERE (status = 'archived') <> ("deletedAt" IS NOT NULL)
ORDER BY id;

SELECT exercise.id, exercise."lessonId", exercise."topicId",
       lesson.status AS lesson_status, lesson."deletedAt" AS lesson_deleted_at,
       topic."lessonId" AS topic_lesson_id, topic.status AS topic_status,
       topic."deletedAt" AS topic_deleted_at
FROM "LessonExercise" exercise
JOIN "Lesson" lesson ON lesson.id = exercise."lessonId"
LEFT JOIN "Topic" topic ON topic.id = exercise."topicId"
WHERE lesson.status = 'archived'
   OR lesson."deletedAt" IS NOT NULL
   OR (
     exercise."topicId" IS NOT NULL
     AND (
       topic.id IS NULL
       OR topic."lessonId" <> exercise."lessonId"
       OR topic.status = 'archived'
       OR topic."deletedAt" IS NOT NULL
     )
   )
ORDER BY exercise.id;

SELECT revision.id, revision."entityId", revision.revision,
       revision."contentHash", exercise.id AS exercise_id
FROM "ContentRevision" revision
LEFT JOIN "LessonExercise" exercise ON exercise.id = revision."entityId"
WHERE revision."entityType" = 'lesson_exercise'
  AND (
    exercise.id IS NULL
    OR NULLIF(btrim(revision."contentHash"), '') IS NULL
  )
ORDER BY revision."entityId", revision.revision, revision.id;

SELECT id, url
FROM "Media"
WHERE char_length(url) = 0
   OR url ~ '[[:space:]]'
ORDER BY id;
```

Cả năm query phải rỗng. EX-A cố ý fail trước DDL nếu có Exercise legacy đang `published`, archive status/`deletedAt` mâu thuẫn, parent Lesson/Topic archived hoặc incoherent, revision `lesson_exercise` dangling/null/blank hash, hay `Media.url` rỗng hoặc chứa bất kỳ whitespace nào. Không đổi status, parent, tạo hash, đoán `mediaId` hay tự sửa asset URL: content owner phải audit JSON/answer/media provenance, đưa dữ liệu về trạng thái rõ ràng bằng change riêng rồi mới deploy lại. Transaction migration phải rollback toàn bộ khi preflight fail.

## 5. Backup và rehearsal

Tạo backup theo chuẩn hạ tầng. Ví dụ logical backup có định danh rõ ràng:

```bash
pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" \
  --file="hsk_before_p0_YYYYMMDD_HHMM.dump"
pg_restore --list "hsk_before_p0_YYYYMMDD_HHMM.dump" >/dev/null
```

Trước production, restore backup vào database rehearsal tách biệt, áp đúng mười migration P0/runtime reliability và chạy toàn bộ mục 7–9. Không rehearsal trực tiếp trên database local/production đang dùng.

Kết quả rehearsal tham chiếu ngày `2026-08-10` trên bản sao local:

| Dữ liệu                     |      Trước/sau P0 |
| --------------------------- | ----------------: |
| Level                       |             7 / 7 |
| Word                        | 121,856 / 121,856 |
| WordMeaning                 | 200,156 / 200,156 |
| WordLevel                   |   11,086 / 11,086 |
| Word có `pinyinNormalized`  |           121,856 |
| Meaning có `meaningOrder`   |           200,156 |
| Meaning được gắn provenance |           200,156 |

Các con số production có thể khác; tiêu chí là bảo toàn row và đạt invariant, không phải khớp số tham chiếu.

## 6. Deploy migration

Trong maintenance window, từ `backend`:

```bash
npm run migrate:deploy:production
./node_modules/.bin/prisma migrate status --schema prisma/schema.prisma
```

`migrate deploy` phải báo cả mười migration P0/runtime reliability thành công. Không chạy lại bằng tay từng đoạn SQL sau khi Prisma đã ghi migration thành công.

### 6.1. Concurrency policy của P0-C

- `UserGoal`, `PlacementAttempt` và `LearningPlan` lấy shared row lock trên `Level` khi xác minh band.
- `Result` luôn khóa theo thứ tự `Test → Level`; trigger cập nhật `Test` cũng tuân theo thứ tự này.
- Trigger cập nhật `Level` không khóa ngược lại `Test`; row lock của chính `Level` serialize child validation và tránh vòng khóa `Level → Test`.
- `ReviewEvent` khóa theo thứ tự `ReviewCard → ReviewSession`. `ReviewCard.userId` và `ReviewSession.userId` là immutable sau khi tạo.
- Shared lock giữa các child write tương thích với nhau. Thay đổi curriculum/ownership hiếm có thể phải chờ child transaction đang chạy.

### 6.2. CMS lifecycle concurrency và immutable review

- CMS luôn khóa theo thứ tự `Lesson → Topic`; mọi Topic create/revision/review/publish/archive phải khóa parent Lesson trước Topic.
- `CmsService` phát checkpoint qua `CmsTransactionCoordinator` trước/sau chính production lock. Provider mặc định là no-op; concurrency harness inject coordinator riêng để lấy backend PID và giữ barrier nhưng vẫn gọi public production methods, không copy lock/mutation logic.
- Publish Lesson cạnh tranh với archive Topic, archive Lesson cạnh tranh với publish Topic, hai review cạnh tranh và publish cạnh tranh với create revision đều phải serialize qua hierarchy này.
- `ContentReview` là fact append-only. Migration CMS-R gắn `BEFORE UPDATE OR DELETE` trigger bằng hàm `hsk_reject_immutable_mutation()` đã có; INSERT review mới và anonymization PII của reviewer vẫn được phép.
- Runner concurrency chỉ GREEN khi quan sát transaction B ở `wait_event_type=Lock`, A commit, B commit hoặc reject theo đúng domain của scenario và public/final state đúng. Timeout, deadlock, connection error hoặc B settle trước release A đều là RED.

### 6.3. Lesson Activity integrity và serialization

- Migration ACT-I có preflight fail-safe: nếu event lịch sử thuộc `lesson_started/completed`, `topic_started/completed` hoặc `exercise_submitted` không coherent với lesson/topic/exercise/attempt/user thì migration dừng, không tự sửa dữ liệu mơ hồ.
- Submitted `LessonExerciseAttempt` là immutable fact; database chặn UPDATE/DELETE. `LearningEvent_coherence` xác minh shape và cross-reference khi INSERT. LessonExercise `lessonId/topicId` và Topic `lessonId` không được đổi nếu làm sai history.
- Production activity write lock active `User FOR UPDATE` trước; content-targeted write tiếp tục shared lock `Lesson → Topic → LessonExercise`, rồi existing `Progress → UserTopicProgress` theo thứ tự cố định. Unique idempotency/attempt-number chỉ là backstop.
- `test:db:activity-integrity` chạy SQL acceptance trong transaction rollback. `test:db:activity-concurrency` gọi trực tiếp public method của `LessonActivityService`, quan sát B ở PostgreSQL Lock và kiểm tra final state của năm scenario gồm retry sau timeout.

### 6.4. Exercise Authoring, media và import atomicity

- EX-A là migration forward-only, chạy trong transaction ngầm của Prisma (từ H.11a không còn `BEGIN/COMMIT` tường minh, mục 19); preflight ở mục 4 chạy trước mọi `ALTER TABLE`. Không chỉnh migration lịch sử để xử lý legacy Exercise.
- `LessonExercise` thêm `mediaId`, `dataSourceId`, `sourceKey`, `createdById`, `updatedById`, `publishedById`, `publishedAt`. Lesson/Topic/Media/DataSource dùng `ON DELETE RESTRICT`; Lesson/Topic/Media/DataSource còn dùng `ON UPDATE RESTRICT`. Actor FK dùng `SET NULL` khi xóa user để giữ content history.
- Unique `(dataSourceId, sourceKey)` và CHECK source key/provenance ngăn duplicate/ambiguous source identity. `Media_url_nonblank_check` bắt buộc URL có ít nhất một ký tự và không chứa whitespace. Published Exercise bắt buộc có `publishedAt`; `status=archived` phải tương đương `deletedAt IS NOT NULL`; chỉ listening được có `mediaId`; revision `entityType=lesson_exercise` bắt buộc nonblank `contentHash`.
- Trigger `LessonExercise_publish_readiness` từ chối `speaking_repeat` publish (tới §60) và chỉ cho listening publish khi media là audio `ready`, chưa soft-delete, URL nonempty/no-whitespace. Service khóa Media readiness bằng `FOR SHARE` trước publish. Trigger `LessonExercise_live_parent` chặn insert/move/publish dưới Lesson/Topic archived hoặc incoherent nhưng cho phép chuyển Exercise sang archived để cleanup. Trigger `ContentRevision_lesson_exercise_parent` chặn polymorphic revision dangling. Trigger `LessonExercise_revision_parent_restrict` từ chối mọi hard-delete Exercise.
- Exercise create khóa `active admin actor User FOR SHARE → Lesson FOR UPDATE → Topic FOR UPDATE (nếu có)` rồi insert; mutation trên Exercise hiện hữu khóa tiếp `LessonExercise FOR UPDATE`. Publish listening khóa `Media FOR SHARE` sau Exercise. Actor phải đồng thời có `role=admin`, `status=active` và `deletedAt IS NULL`. Safety `Media UPDATE` chờ publish nhả SHARE lock rồi mới có thể quarantine/soft-archive; public query ẩn Exercise sau đó. Revision/review/publish recheck parent live sau lock, còn archive vẫn được phép để cleanup. Activity submit dùng `active User FOR UPDATE → Lesson/Topic/LessonExercise FOR SHARE → Progress/UserTopicProgress FOR UPDATE`. Nhờ cùng content hierarchy, publish và submit không tạo snapshot trộn hai version, kể cả khi admin actor và learner là cùng một User.
- `npm run seed:learning` (chỉ DB dev/test từ M1.3, không thuộc đường bootstrap) upsert hai Topic seed theo stable `(lessonId, orderIndex)` và cập nhật tại chỗ; không còn delete/recreate Topic, nên chạy lại không vi phạm FK `RESTRICT` hoặc làm đổi Topic ID đang được Exercise tham chiếu.
- Exercise version là revision đang materialize: draft revision cập nhật row; revision mới trên content đã published chưa đổi live row; publish latest-approved atomically copy snapshot và đặt `version = revision.revision`.
- Public query chỉ trả bốn type publishable; listening mất media readiness bị ẩn ngay. Sau publish vẫn được phép quarantine/soft-archive Media vì lý do an toàn; public read không còn trả Exercise đó, còn immutable attempt snapshot cũ vẫn giữ safe media projection để replay. Exercise có `topicId` chỉ visible khi Topic đó cũng `published` và chưa soft-delete.
- Import preview không ghi database và chỉ nhận 1–100 row. Commit xác minh `previewHash`, khóa theo `active admin actor User FOR SHARE → DataSource FOR UPDATE → Lesson IDs FOR UPDATE tăng dần → Topic IDs FOR UPDATE tăng dần`, kiểm tra idempotency/revalidate toàn bộ và ghi `ImportJob` + tất cả draft Exercise/revision + AuditLog trong một transaction all-or-nothing. Replay chỉ thành công sau khi current rows revalidate hợp lệ và job `completed` coherent: có started/completed timestamps, zero errors, exact counts, canonical sourceKey array khớp chính xác cả giá trị/thứ tự, đủ Exercise + revision 1 và đúng một completion audit; matching job `pending`/`failed`/incomplete trả safe `409` manual review. Interactive transaction đặt `maxWait=5.000 ms` (5 giây) và `timeout=30.000 ms` (30 giây). Invalid row, duplicate source key hoặc changed preview đều không được để lại partial write.
- Import là transaction boundary riêng; không gọi ngược từ authoring transaction đang giữ content hierarchy sang import. Workflow tương lai cần kết hợp hai boundary phải có ADR/lock-order test mới trước khi release.

Chi tiết quyết định: `docs/adr/ADR-002-EXERCISE-AUTHORING-VERSION-MEDIA-IMPORT-ATOMICITY.md`.

Nếu deploy hoặc test gặp `lock_timeout`/deadlock:

1. Không tăng timeout và chạy lặp mù quáng.
2. Lưu `pg_stat_activity`, `pg_locks`, log SQLSTATE và migration status.
3. Xác minh mọi code path giữ đúng lock order nêu trên và không còn writer ngoài maintenance window.
4. Với test, hủy database disposable rồi bootstrap lại; không tái sử dụng database có transaction lỗi.
5. Với deploy, để transaction migration rollback, điều tra blocker và chạy lại trong maintenance window; không sửa file migration đã áp ở environment khác.

Nếu migration dừng:

1. Giữ nguyên log lỗi và trạng thái `_prisma_migrations`.
2. Không sửa file migration đã được environment khác áp.
3. Xác định migration có transaction rollback toàn bộ hay để lại thao tác ngoài transaction.
4. Khôi phục backup nếu dữ liệu/availability bị ảnh hưởng và change owner quyết định rollback.
5. Tạo migration forward-fix mới sau khi tái hiện trên disposable database.

## 7. Xác minh schema sau deploy

```bash
npx prisma migrate status
npx prisma migrate diff \
  --from-url "$DATABASE_URL" \
  --to-schema-datamodel prisma/schema.prisma \
  --script \
  --exit-code
```

Diff phải rỗng và exit code 0. Lưu ý Prisma không mô hình hóa đầy đủ functional index, deferred constraint trigger và append-only trigger; vì vậy cần kiểm tra SQL bổ sung:

```sql
SELECT COUNT(*) AS business_tables
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type = 'BASE TABLE'
  AND table_name <> '_prisma_migrations';

SELECT COUNT(*) AS foreign_keys
FROM information_schema.table_constraints
WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY';

SELECT COUNT(*) AS check_constraints
FROM pg_constraint c
JOIN pg_namespace n ON n.oid = c.connamespace
WHERE n.nspname = 'public' AND c.contype = 'c';

SELECT event_object_table, trigger_name,
       string_agg(event_manipulation, ',' ORDER BY event_manipulation) AS events
FROM information_schema.triggers
WHERE trigger_schema = 'public'
  AND trigger_name NOT LIKE 'RI_ConstraintTrigger%'
GROUP BY event_object_table, trigger_name
ORDER BY event_object_table, trigger_name;
```

Baseline sau EX-A trên fresh disposable database: **57 business tables, 143 foreign keys, 78 CHECK constraints, 33 custom triggers và 15 migration đã hoàn tất**. So với ACT-I, EX-A không thêm table; migration thay hai FK parent và thêm năm FK mới (net +5), thêm sáu CHECK và bốn trigger. Đây là object inventory của schema mới, không thay thế drift check hoặc acceptance test.

## 8. Xác minh dữ liệu/backfill sau deploy

```sql
SELECT id, name, code, "orderIndex", "minBand", "maxBand", "curriculumVersion"
FROM "Level"
ORDER BY "orderIndex";

SELECT
  COUNT(*) AS words,
  COUNT(*) FILTER (WHERE "pinyinNormalized" IS NOT NULL AND btrim("pinyinNormalized") <> '') AS normalized,
  COUNT(*) FILTER (WHERE status = 'published') AS published
FROM "Word";

SELECT
  COUNT(*) AS meanings,
  COUNT(*) FILTER (WHERE "meaningOrder" IS NOT NULL) AS ordered,
  COUNT(*) FILTER (WHERE "dataSourceId" IS NOT NULL) AS sourced
FROM "WordMeaning";

SELECT
  COUNT(*) AS memberships,
  COUNT(*) FILTER (WHERE "dataSourceId" IS NOT NULL) AS sourced
FROM "WordLevel";

SELECT code, version, license, "contentHash", notes
FROM "DataSource"
ORDER BY code;
```

Điều kiện đạt:

- Đúng 7 level code và band: 1, 2, 3, 4, 5, 6, 7–9; không tạo ID level mới khi chỉ backfill.
- Tất cả word hiện hữu có pinyin normalized; tất cả meaning có order.
- Không mất row Word/Meaning/WordLevel.
- CC-CEDICT có version/hash/license/attribution đã ghi. Raw list HSK thiếu license vẫn phải hiện cảnh báo, không tự điền license suy đoán.
- Không tự sinh `meaningVi` từ `meaningEn`.

## 9. Integration test bắt buộc

Mọi test có write dùng chung safety guard. Guard yêu cầu `NODE_ENV=test`, cả `DATABASE_URL` và `TEST_DATABASE_URL` cùng trỏ tới một host/port/database, và database kết thúc bằng segment `_test`, `-e2e`, `_verify`, `_disposable` hoặc `_hardening` (có thể thêm suffix số/timestamp). Substring như `hsk_latest`, `contest_prod` hoặc `production_test_backup_prod` bị từ chối trước khi kết nối.

Project chỉ hỗ trợ effective schema `public` cho write test:

- `DATABASE_URL` được phép không có `schema` hoặc có đúng một `schema=public`.
- `DATABASE_URL` có schema rỗng, schema khác `public` hoặc nhiều `schema` parameter sẽ bị từ chối.
- `TEST_DATABASE_URL` tuyệt đối không có `schema` parameter vì runner truyền nguyên URL này cho `psql`.
- Sau khi bỏ query parameter hợp lệ, host/port/database của hai URL phải giống nhau. Credentials không được đưa vào error/log.

Các script khả dụng dưới đây là **danh mục**, không phải một chuỗi được chạy trên cùng database; quy tắc tách database nằm ngay sau block:

```bash
export NODE_ENV=test
export TEST_DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/hsk_system_test"
export DATABASE_URL="${TEST_DATABASE_URL}?schema=public"
npm run test:db:p0
npm run test:db:concurrency
npm run test:db:cms-concurrency
npm run test:db:activity-integrity
npm run test:db:activity-concurrency
npm run test:db:exercise-integrity
npm run test:db:exercise-concurrency
```

Không chạy bất kỳ database write test hoặc E2E nào trên `hsk_system`, staging hay production. SQL runner dùng `spawnSync('psql', args)` không qua shell interpolation, bật `ON_ERROR_STOP=1` và forward exit code của `psql`.

Không chạy tuần tự tất cả concurrency runner trên cùng database: mỗi runner tạo fixture và cố ý không cleanup. Ví dụ bootstrap riêng cho Exercise; `test:db:exercise-integrity` rollback nên có thể chạy ngay trước concurrency trên cùng database còn migration-only:

```bash
createdb hsk_exercise_authoring_disposable_test
export NODE_ENV=test
export TEST_DATABASE_URL="postgresql://USER:PASSWORD@localhost:5432/hsk_exercise_authoring_disposable_test"
export DATABASE_URL="${TEST_DATABASE_URL}?schema=public"
npm run migrate:deploy:production
./node_modules/.bin/prisma migrate status --schema prisma/schema.prisma
npm run test:db:exercise-integrity
npm run test:db:exercise-concurrency
```

Muốn chạy lại concurrency phải drop/recreate đúng database disposable hoặc tạo database disposable mới, rồi `migrate deploy` đủ **toàn bộ migration hiện có** (hiện là 20). Không truncate, delete fixture, `db push` hay `migrate reset`. E2E dùng database disposable khác và chỉ deploy migration, không seed.

`test:db:concurrency` chỉ chạy một lần trên database fresh migration-only. Trước fixture INSERT đầu tiên, runner yêu cầu `User`, `Level`, `Test`, `Result`, `ReviewCard` và `ReviewEvent` đều rỗng. Nếu bất kỳ table nào có dữ liệu, runner dừng với thông báo `Concurrency test requires a fresh migration-only disposable database.`; runner không truncate, delete, reset hoặc tự dọn dữ liệu. Muốn chạy lại phải drop database disposable cũ, tạo database disposable mới và chạy đủ `prisma migrate deploy`.

`test:db:cms-concurrency` cũng chỉ chạy một lần trên **database disposable fresh migration-only riêng**. Runner yêu cầu `User`, `Level`, `Lesson`, `Topic`, `ContentRevision` và `ContentReview` đều rỗng trước INSERT đầu tiên. Không chạy sau E2E/seed hoặc dùng chung database với runner concurrency khác; muốn chạy lại phải tạo database disposable mới và deploy đủ migration. Runner không truncate/delete/reset fixture.

`test:db:activity-concurrency` chỉ chạy một lần trên **database disposable fresh migration-only riêng** và kiểm tra `User`, `Level`, `Lesson`, `Topic`, `LessonExercise`, `LessonExerciseAttempt`, `Progress`, `UserTopicProgress`, `LearningEvent` đều rỗng trước INSERT đầu tiên. Runner không truncate/delete/reset. `test:db:activity-integrity` dùng transaction rollback nhưng vẫn phải chạy trên disposable database; không chạy bất kỳ activity integration/E2E nào trên `hsk_system`, staging hoặc production.

`test:db:exercise-concurrency` chỉ chạy một lần trên **database disposable fresh migration-only riêng**. Trước INSERT đầu tiên, runner yêu cầu `User`, `Level`, `Lesson`, `Topic`, `LessonExercise`, `LessonExerciseAttempt`, `LearningEvent`, `Progress`, `ContentRevision`, `ContentReview`, `Media`, `ImportJob`, `ImportRowError` và `AuditLog` đều rỗng. `DataSource` không nằm trong danh sách rỗng vì baseline migration đã tạo provenance source cần cho fixture import. Khi không fresh, runner dừng với `Exercise Authoring concurrency test requires a fresh migration-only disposable database.` và không cleanup/reset.

Script `test/database/p0-schema.integration.sql` chạy trong transaction rollback và kiểm tra:

- email unique không phân biệt hoa/thường và token chỉ có hash;
- due queue/index/idempotency của SRS;
- integrity lesson/topic/story/pronunciation;
- question reuse nhưng placement không cross-test;
- attempt autosave, snapshot/event append-only, sửa content không làm đổi lịch sử;
- một result cho một final attempt và đúng user/test.
- band phải thuộc Level, ReviewEvent card/session phải cùng user và hard-delete parent có fact phải bị FK `RESTRICT` rõ ràng.
- owner của ReviewCard/ReviewSession không được thay đổi, kể cả khi chưa có event; cập nhật primary key parent có history phải trả `foreign_key_violation`, không phải immutable-trigger exception.
- `ContentReview` không thể UPDATE/DELETE, nhưng INSERT decision mới vẫn hoạt động và anonymization reviewer không làm mất lịch sử review.
- test concurrency dùng ba scenario với hai Prisma connection độc lập, `statement_timeout`, `lock_timeout`, barrier và kiểm tra trạng thái cuối trực tiếp; không dùng sleep dài hoặc timing ngẫu nhiên.
- mỗi scenario chỉ GREEN khi transaction A commit, transaction B đã được quan sát ở `wait_event_type = Lock` trước khi release A, B bị từ chối bởi đúng domain invariant và query trạng thái cuối vẫn hợp lệ. Lock/statement timeout, deadlock, Prisma transaction timeout, connection error, constraint sai domain hoặc B settled sớm đều là RED.
- CMS service-level concurrency dùng bốn scenario độc lập để kiểm tra publish Lesson/archive Topic, archive Lesson/publish Topic, hai review và publish/create revision. Cả A/B phải gọi `CmsService`, B phải được quan sát block trước khi release A, actual HTTP domain exception phải khớp và final public visibility phải đúng. Architecture contract test cấm runner định nghĩa lock helper, tự mở transaction hoặc trực tiếp mutate lifecycle table.
- Lesson Activity integration kiểm tra submitted attempt UPDATE/DELETE, event user/exercise/lesson/topic/type coherence và parent location. Production-path concurrency kiểm tra same-key one fact, different-key numbering 1/2, submit/topic-complete, final-attempt/lesson-complete, retry sau lock timeout và classifier không false-green timeout/deadlock/connection/constraint.
- Exercise integrity kiểm tra đủ bảy field mới, FK actions, Media URL nonblank, archive-state/media-scope CHECK, live-parent/publish/revision/delete trigger, publish sau parent archive, speaking draft-only, mọi trạng thái listening media, ready audio publish, hide-on-safety-invalidation, safe immutable media snapshot, revision parent/hash, archive-only delete và duplicate provenance key.
- Exercise production-path concurrency runner định nghĩa bảy race: concurrent revisions `1,2,3` nhưng giữ live V1; concurrent publish chỉ một audit; publish/archive; publish/submit với admin actor và learner khác User; publish/submit khi actor và learner là cùng User; archive/submit; và concurrent import idempotency retry chỉ một job/exercise/revision. Mỗi scenario chỉ GREEN khi A commit, B đã được quan sát `wait_event_type=Lock` trước release A, B đúng response/domain contract và final database invariant đúng. B settle sớm, lock/statement/Prisma timeout, deadlock, connection error hoặc constraint ngoài scenario luôn RED.

### 9.1. Error classification và hành động vận hành

| Signal/classification                                                                                                                                                         |             HTTP runtime | Runner concurrency                                       | Hành động                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -----------------------: | -------------------------------------------------------- | ---------------------------------------------------------- |
| Authoring shape/exact key/bounds; speaking publish; media không ready; import row/source key validation                                                                       |                    `422` | Chỉ hợp lệ khi scenario kỳ vọng đúng domain; còn lại RED | Sửa payload/content, preview lại                           |
| Preview hash thay đổi; stale revision; idempotency key dùng cho request khác; persistence FK/unique/CHECK backstop (`P2003`/`23503`/`P2004`/`23514`) hoặc concurrent conflict |                    `409` | RED nếu không phải exact expected scenario               | Reload state hoặc dùng request/key đúng; không retry mù    |
| `55P03`, `57014`, Prisma `P2028`                                                                                                                                              |                    `503` | Luôn RED                                                 | Retry đúng idempotency key sau khi điều tra lock/timeout   |
| `40001`, `40P01`, Prisma `P2034`                                                                                                                                              | `409` retryable conflict | Luôn RED                                                 | Điều tra lock order; retry có giới hạn                     |
| Prisma connection code hoặc SQLSTATE class `08`                                                                                                                               |                    `503` | Luôn RED                                                 | Kiểm tra DB/connectivity; retry cùng key                   |
| Unknown persistence error                                                                                                                                                     |            `500` generic | RED                                                      | Giữ correlation ID/log nội bộ; không lộ URL/credential/SQL |

Public error chỉ chứa safe status/code/path/message; import row errors không chứa raw payload/answer. Log/harness classifier chỉ dùng SQLSTATE, Prisma code, constraint identifier hoặc HTTP status đã sanitize, không in `DATABASE_URL`/password.
Field lạ trong authoring/import/DTO dùng generic path `$.$unknown`; response không phản chiếu tên property do client kiểm soát.

### 9.2. Evidence artifact frozen và final gate

Evidence feature-specific ghi nhận ngày `2026-08-11`:

- Fresh disposable database deploy đủ 15 migration; `prisma migrate status` up-to-date, migration-history → datamodel và live database → datamodel đều không có drift.
- `test:db:exercise-integrity` pass và rollback; existing Lesson Activity SQL acceptance vẫn pass trên cùng database còn migration-only.
- Source/database checksum EX-A khớp `74944a7d95fabc02a0e84fe39b91543ac41a63e4714cfcaf389e81fe432d9f7c`; inventory là 57/143/78/33 cho table/FK/CHECK/custom trigger.
- Negative preflight rehearsal trên database disposable dừng trước EX-A với một `Media.url` chứa whitespace trả exit nonzero/P0001 và message asset audit; sau fail vẫn còn fixture nhưng `Media_url_nonblank_check`, bảy cột và bốn trigger EX-A đều chưa tồn tại, chứng minh rollback atomic.
- Exercise runner có bảy race, bổ sung publish/submit distinct-user và archive/submit đồng thời giữ riêng same-actor publish/submit; artifact frozen đã PASS `7/7` trên fresh migration-only disposable database. Mỗi race quan sát transaction B ở PostgreSQL `Lock` trước release A, đi qua production checkpoint, đúng response/domain contract và final-state invariant. Rerun cùng DB bị fresh-only preflight từ chối đúng kỳ vọng.
- Bốn nhánh EX-A preflight còn lại đã được rehearsal độc lập trên bốn database disposable chỉ có 14 migration trước EX-A: published legacy, archive mismatch, parent archived/incoherent và revision dangling/blank-hash đều dừng đúng với exit nonzero/P0001. Mỗi case giữ nguyên fixture, không tạo bảy cột/sáu CHECK/bốn trigger EX-A và giữ nguyên hai parent FK legacy ở `CASCADE`, chứng minh migration rollback atomic theo checksum hiện hành.
- `prisma format` và `prisma validate` đã pass trong vòng schema verification.

Final gate ngày `2026-08-11` dùng sáu database disposable riêng, mỗi DB deploy đủ 15 migration và `migrate status` up to date: P0/Activity/Exercise integrity `3/3` suite PASS + rollback sạch; P0 concurrency `3/3`; CMS `4/4`; Activity `5/5` + classifier; Exercise `7/7`; full E2E `8/8` suite, `118/118` test. Static gate gồm Prisma format/validate/generate, TypeScript build/spec, build, lint check, package Prettier check, `31/31` unit suite (`327/327` test) và diff checks đều GREEN.

Tiếp tục các cổng ứng dụng:

```bash
npm run lint:check
npm run format:check
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

Không chạy E2E có write trên local/staging database chứa dữ liệu thật.

## 10. Smoke test sau deploy

Theo dõi tối thiểu các luồng:

1. Register/login với email có khoảng trắng/hoa thường; login thành công cập nhật `lastLoginAt` và reset lock.
2. Admin đọc dictionary detail có nghĩa nullable đúng locale và provenance.
3. Tạo/review/publish Lesson/Topic/Exercise revision qua CMS và có AuditLog đã redact; stale/non-approved publish bị từ chối.
4. Publish listening với ready audio; public response chỉ có safe media projection. Quarantine media làm ẩn content mới nhưng attempt cũ vẫn replay từ snapshot.
5. Preview Exercise import không tăng row count; commit cùng hash/key tạo một atomic job, retry trả cùng job; changed hash/duplicate source key không để lại partial row.
6. Start lesson, submit activity retry cùng idempotency key, progress không nhân đôi.
7. Lấy due review, submit grade retry, chỉ có một ReviewEvent.
8. Start exam tạo snapshot; autosave retry; submit retry; chỉ có một Result.
9. Sửa question/test sau submit; lịch sử attempt/result vẫn render/chấm theo snapshot.

Theo dõi error rate, DB locks, latency query due queue/autosave và connection saturation trong ít nhất một chu kỳ traffic đại diện.

## 11. Dictionary prefix benchmark

`EXPLAIN (ANALYZE, BUFFERS)` ngày `2026-08-10` trên rehearsal 121.856 Word cho thấy btree mặc định không phục vụ ổn định `LIKE 'prefix%'` và planner dùng sequential scan. Migration hardening thêm hai partial `text_pattern_ops` index chỉ cho Word public (`published`, chưa soft-delete, `isPure=true`).

| Query đại diện, `LIMIT 20`    | Trước hardening | Sau hardening | Plan sau                                   |
| ----------------------------- | --------------: | ------------: | ------------------------------------------ |
| `pinyinNormalized LIKE 'ni%'` |       16,107 ms |      0,825 ms | `Word_public_pinyin_prefix_idx` index scan |
| `hanzi LIKE '你%'`            |       12,740 ms |      0,096 ms | `Word_public_hanzi_prefix_idx` index scan  |

Đây là single-run local evidence, không thay thế load test staging. DictionaryService không ép `ORDER BY` trái với prefix index trước `LIMIT`; nếu contract cần ranking ổn định, phải benchmark ranking/index mới trước khi thêm.

## 12. Rollback và forward-fix

Các migration này có backfill và enforcement; không cung cấp down migration tự động vì đảo ngược có thể làm mất provenance/snapshot hoặc tái tạo ambiguity. Chiến lược:

- Trước khi mở traffic: nếu fail nghiêm trọng, restore backup đã verify và trỏ app về database phục hồi.
- Sau khi mở traffic: ưu tiên feature flag/rollback application tương thích ngược, sau đó migration forward-fix.
- Không drop cột/bảng P0 để “rollback nhanh”. Các runtime cũ dùng field legacy vẫn được giữ trong giai đoạn expand/contract.
- Với EX-A, rollback application phải tắt các route Exercise authoring/import nhưng vẫn giữ cột, revision, provenance và immutable snapshot đã ghi. Không hard-delete Exercise/Media/DataSource để đảo import; archive content và tạo forward correction/revision hoặc compensating import job theo quyết định nghiệp vụ.
- Nếu EX-A fail ở preflight thì transaction chưa đổi schema; xử lý dữ liệu legacy bằng migration/change record riêng rồi deploy lại nguyên checksum. Nếu EX-A đã được apply ở bất kỳ environment dùng chung nào, tuyệt đối không sửa file SQL đó.
- Khi cần contract/drop legacy (`UserWordProgress`, field Result cũ), tạo release riêng sau khi log chứng minh không còn read/write.

## 13. Rủi ro còn mở và owner cần chốt

| Rủi ro                   | Trạng thái/biện pháp                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| License bảy raw list HSK | Chưa production-cleared; Legal/Product phải xác minh trước publish thương mại.                                                                                                           |
| Nghĩa tiếng Việt         | Nullable có chủ đích; cần nguồn hợp lệ hoặc editorial workflow, không machine-copy từ EN.                                                                                                |
| Xóa tài khoản            | Immutable/historical FK đã được harden bằng `RESTRICT`; endpoint hard-delete bị cấm. Vẫn cần triển khai privacy job idempotent theo ADR-001 trước khi bật cho beta.                      |
| JSON contract            | DB chỉ bảo vệ `jsonb`; API phải dùng DTO/schema versioned và size limit.                                                                                                                 |
| Immutable trigger        | Prisma không biểu đạt; integration SQL là cổng bắt buộc.                                                                                                                                 |
| Media retention          | Secure ingestion dùng private object identity + signed same-origin access; Infra/Product vẫn phải cấu hình bucket versioning/retention/lifecycle và backup restore rehearsal trước beta. |
| Import V1                | Chỉ hỗ trợ LessonExercise JSON rows, reject duplicate và all-or-nothing; generic CSV/import status/error-row UI/upsert không nằm trong V1.                                               |
| Speaking                 | `speaking_repeat` publish được khi có audio câu mẫu, không chấm (Q531, §60); chấm chờ pronunciation engine.                                                                              |
| P1/P2                    | Payment/social/gamification/offline/AI nâng cao chưa nằm trong cam kết P0.                                                                                                               |

## 14. Change record tối thiểu

Mỗi lần deploy phải lưu: commit SHA, checksum migration, người phê duyệt, database/environment, thời gian bắt đầu/kết thúc, backup identifier, pre/post row counts, migrate status, drift output, integration/smoke-test result, dashboard/log link, sự cố và quyết định rollback/forward-fix.

## 15. Secure Media Ingestion V1 — migration forward-only

Migration `20260812130000_secure_media_ingestion_v1` là migration thứ 16, tạo enum
`MediaIngestionStatus`, bảng `MediaIngestion`, bảng PostgreSQL-backed
`MediaUploadRateLimit`, FK/index/CHECK và ba trigger backstop: ingestion lifecycle,
completed↔ready Media coherence và immutable storage identity của ingested Media.
Không migration lịch sử nào được sửa và không dùng `db push`.

Fresh release gate phải dùng database `_test` mới, deploy đủ 16 migration rồi chạy:

```bash
npm run migrate:deploy:production
./node_modules/.bin/prisma migrate status --schema prisma/schema.prisma
npm run test:db:media-integrity
npm run test:e2e -- --runInBand test/media-ingestion.e2e-spec.ts
npx prisma migrate diff --from-migrations prisma/migrations \
  --to-schema-datamodel prisma/schema.prisma --shadow-database-url "$SHADOW_DATABASE_URL"
```

SQL acceptance chạy `BEGIN/ROLLBACK` và xác minh unsafe metadata, terminal/history
immutability, hard-delete restriction, completed record coherence và Media storage
identity. E2E yêu cầu disposable database guard, synthetic licensed source, test-only
storage/scanner adapters; không chạy write test trên `hsk_system`, staging hoặc
production. Migration rollback sau traffic là disable route + forward fix; không
drop history/Media hoặc sửa checksum migration đã apply.

Adapter gate phải giữ S3 actual-byte streaming cap 10 MiB kể cả khi provider khai
`ContentLength` nhỏ, và ClamAV exact one-NUL `OK`/`FOUND` parsing; mọi response thiếu,
thừa, quá lớn hoặc mơ hồ đều fail-closed.

`processingToken` UUID là fencing identity của attempt. Mọi reserve/terminal write,
finalize, compensation và cleanup phải match token hiện tại. Unknown object PUT
outcome không auto-delete do provider có thể commit muộn; tracked key phải ở
`cleanup_required` cho explicit reconciliation. Không tự takeover
`processing` theo timestamp. Với row bị kẹt, Incident Commander phải quiesce worker,
đối chiếu tracked key với private storage, rồi trong transaction có row lock chuyển
sang `cleanup_required` nếu object tồn tại/chưa chắc chắn hoặc `failed` nếu đã chứng
minh object không tồn tại; không đổi token/state khi worker cũ còn có thể chạy. Sau đó
mới dùng cleanup/retry lifecycle. Reverse proxy và access-log pipeline phải
xóa/redact query `signature` và full signed media URL;
signed content dùng `Cache-Control: private, no-store`, không được cache ở CDN/shared
proxy.

Claim/reject/finalize/cleanup dùng request-owned token và authoritative row reread để
reconcile lost transaction commit acknowledgement. Nếu authoritative read không khả
dụng, route trả safe `503`/manual reconciliation; không lặp object side effect hoặc
ghi audit giả/trùng.

Artifact closeout `2026-08-12`: migration SHA-256
`a5bb8bdd6f8408b3360fe987e8d4fb7bf15f22c94f84e3fdac03dc4e93ebfe2e` khớp
source và `_prisma_migrations`. Fresh disposable DB deploy đủ 16 migration; status
up to date; media SQL `BEGIN/DO/ROLLBACK`; fencing `10/10`; Media E2E `20/20`; full
backend E2E `11/11` suite, `155/155` test; live→datamodel và migration-history→
datamodel đều trả `-- This is an empty migration.`. No-DB gate `40/40` suite,
`393/393` test; targeted security/adapter contract `8/8` suite, `58/58` test; và
production dependency audit 0 vulnerability. Inventory quan sát
sau migration 16 là 60 table, 147 FK, 507 CHECK row trong
`information_schema.table_constraints` và 59 trigger row trong
`information_schema.triggers`; số CHECK/trigger này là raw catalog rows (một object
có thể xuất hiện nhiều event row), không so trực tiếp với custom-object count ở
baseline migration 15.

Live S3-compatible/ClamAV rehearsal chưa chạy trong closeout local. Code được phép
commit nhưng **chưa production-release-ready**; Infra/Release phải hoàn tất private
bucket/workload identity/encryption-retention, proxy log redaction và ClamAV
availability rehearsal trước beta deployment.

## 16. Media provenance/provider hardening — migration 17

Migration `20260813120000_media_provenance_provider_hardening` thêm sáu snapshot
provenance bất biến và `cleanupAbsentObservedAt`. Preflight fail-safe dừng trước DDL
nếu completed ingestion chưa có immutable AuditLog action
`media.ingestion.provenance_audited` chứa exact ingestion/media/source IDs và sáu
provenance field, hoặc source đang tham chiếu có
provenance blank/mơ hồ; không đoán bằng chứng lịch sử. Row chưa completed được backfill
từ source đang khóa. Trigger insert chụp/đối chiếu snapshot, trigger parent từ chối đổi
`code/version/license/attribution/referenceUrl/contentHash` khi đã có ingestion; sửa
provenance phải tạo DataSource version mới.

V1 dùng exact single-provider affinity. Grant/read/replay/retry/compensation từ chối
provider mismatch trước storage I/O. Unknown PUT cleanup dùng HEAD/DELETE/HEAD và cần
hai absence observation cách nhau 60 giây; object xuất hiện muộn bị xóa, cửa sổ reset,
key cũ không được reuse, và terminal `OBJECT_CLEANED` trở thành immutable.

Fresh gate bắt buộc deploy đủ 17 migration trên database disposable mới, chạy media
SQL/fencing/E2E/full E2E và hai drift. Migration 17 không được deploy lên môi trường có
completed rows trước khi content/data owner hoàn tất audit provenance có bằng chứng.
Operational rollout mặc định `MEDIA_INGESTION_ENABLED=false`; cleanup vẫn bật để
forward recovery. Live provider/scanner/proxy/alert rehearsal theo
`docs/operations/MEDIA_INGESTION_RELEASE_RUNBOOK.md` là release gate riêng.
Audit marker phải do Data/Content owner phê duyệt từ bằng chứng nguồn; không tạo marker
chỉ để vượt preflight.

## 17. Media lifecycle/audit integrity — migrations 18–19

Migration 18 remains immutable at SHA-256
`1a7ceb056e71b46ed05d2c42139bcc3db6c9b5412e788c4a3800c3fa9f27dcca` and owns
`processingStartedAt`/`cleanupRequiredAt`. Migration 19 is the forward-only audit
integrity correction at SHA-256
`c4a772f832cba6b5dd02385727e17153ec1cf672dd3f67ec90da83dba5026252`.
It locks `MediaIngestion` then `AuditLog`, validates every cleanup-related immutable
audit, rejects malformed/cross-code/old/future facts, locks the parent on future audit
writes and requires the first cleanup audit in the same transaction as the lifecycle
transition. The application passes the exact DB-owned lifecycle timestamp back into
that first audit; no process clock, timezone conversion or historical timestamp repair
is permitted.

Run the bounded aggregate gate only against a loopback PostgreSQL 16 control database
and a separate guarded `public` shadow database whose names end in `_test`:

```bash
cd backend
NODE_ENV=test \
MEDIA_MIGRATION_ADMIN_DATABASE_URL='postgresql://USER@127.0.0.1:PORT/postgres_test?schema=public' \
MEDIA_MIGRATION_SHADOW_DATABASE_URL='postgresql://USER@127.0.0.1:PORT/hsk_media_shadow_test?schema=public' \
npm run test:db:media-migration:release
```

The runner creates exact random `_test` targets from `template0`, applies bounded
`lock_timeout`, `statement_timeout` and idle-transaction timeout, and removes only the
database names it created. Required checks are fresh 00→19, legacy 17→18→19 with exact
backfill, malformed/future P0001 atomic rollback, a structurally valid audit with an
exact authoritative timestamp mismatch, a real unfinished Prisma failed row with its
actual transaction-aborted diagnostic, a direct execution of the exact migration SQL
proving the timestamp branch returns `P0001`, and a `P3009` retry block, explicit
forward reconciliation plus the compiled fixed-argument
`npm run migrate:resolve:media-cleanup-audit:production` command, integration, writer
lock observation, both audit/lifecycle race orders,
current migration-19 lock abort and forward recovery, all-source checksum audit,
migrate status, both drift directions, a representative 1,000-audit indexed lookup and
full E2E. Current-schema deploys use `npm run migrate:deploy:production`; only the
task-owned historical 17/18 roots use the internal bounded Prisma invocation. A failed
or interrupted run invalidates its prior summaries before executing; JSON/JUnit/log
manifest are accepted only after the producer consumes its own exact artifact bytes.

The production resolve command now owns the recovery precondition rather than relying
on an operator checklist. In one bounded Prisma Client transaction it locks
`_prisma_migrations`, `MediaIngestion` and `AuditLog`, then queries one exact
migration-19 row/checksum, one unresolved target and one unresolved row total, 18
successful migrations, zero migration-19 functions/triggers, the immutable source
checksum and zero authoritative lifecycle/audit violations, including malformed
cleanup audit facts. Test mode accepts only the exact loopback `*_test`
`TEST_DATABASE_URL`. Production mode accepts only `schema=public` plus
`MEDIA_MIGRATION_EXPECTED_TARGET_SHA256` matching SHA-256 of normalized
`host:port/database/public`. The wrapper conditionally updates exactly the guarded row
by ID, migration name, checksum and unfinished/unrolled-back state, then proves the
exact postcondition before commit. Unsafe target or state exits `78` without mutation;
query/mutation/postcondition failure exits `70`; deadline expiry before a committed
outcome exits `124`. Any failure detected before the callback returns rejects and
rolls back the transaction. Once the callback returns its exact commit decision, the
wrapper awaits Prisma's commit result; an acknowledged commit remains success even if
a late signal/deadline arrived during `COMMIT`. A forcibly interrupted commit phase is
reconciled by rerunning the same guarded state check. Logs contain only sanitized
count/boolean/checksum facts.

`migrate:deploy:production` classifies the current process output first. Current
`P3009` always stays retry-block exit `1`, whether retained migration logs are null or
contain an older `P0001`/`55P03`. Retained log inspection is allowed only when the
current invocation is the exact transaction-aborted recovery branch.

Production preflight, deploy and retained-log queries share one detached process-group
supervisor. Deadline or SIGINT/SIGTERM sends TERM then KILL to the whole group and
waits until every descendant is absent; if the kernel cannot confirm group exit, the
supervisor remains pending rather than returning while a Prisma/schema-engine
descendant is alive. Resolve has no external child or advisory-lock bypass: abrupt
wrapper termination closes its database session and PostgreSQL rolls back the single
guarded transaction.

_Cập nhật H.11a (2026-09-16): checksum migration 18–19 ở trên và các con số 18/19
trong mục này là trạng thái trước H.11a. Pin hiện tại, resolver `--target-migration`
và catalog động nằm ở mục 19._

The latest local aggregate result passed all 12 checks, deployed 19/19 and ran full
E2E 11/11 suites (163/163 tests). Local artifacts under
`backend/test-results/media-lifecycle-migration-validation/` are ignored evidence, not
an immutable release attestation. Any `P0001`, `55P03`, checksum/drift mismatch, stale
artifact, unsafe database target or unbounded waiter is an abort. Keep writers
quiesced, preserve count-only diagnostics and recover forward; never edit migrations
00–19 or bypass their guards.

## 18. Rate limit counter — migration 20

Migration `20260914090000_rate_limit_counter` (H.4b, ADR-008 §2) chỉ thêm bảng
`RateLimitCounter` (`key` PK, `points` CHECK `>= 1`, `expireAt TIMESTAMPTZ(3)`) và
index `expireAt`. Không backfill, không đụng bảng/trigger hiện có, không có
`BEGIN/COMMIT` tường minh; deploy bằng `npm run migrate:deploy:production` như các
migration khác.

Bảng không phải history hay immutable fact: row hết hạn tương đương không có row, nên
được xoá thường xuyên (cleanup batch `FOR UPDATE SKIP LOCKED` mỗi 60 giây ở mỗi
replica) và `TRUNCATE` khi sự cố không làm mất dữ liệu nghiệp vụ, chỉ reset bộ đếm.
`key` là SHA-256 do throttler sinh, không lưu IP hay user id dạng rõ.

Thứ tự rollout: migration trước, code sau. Backend chạy trên database chưa có bảng sẽ
trả lỗi cho mọi request đi qua throttler (fail-closed). Rollback code không cần gỡ
bảng.

Gate trên database disposable mới:

```bash
cd backend
npm run test:e2e   # gồm test/rate-limit-storage.e2e-spec.ts: hit đồng thời, 2 replica, cửa sổ, cleanup
npx prisma migrate diff --from-migrations prisma/migrations \
  --to-schema-datamodel prisma/schema.prisma --shadow-database-url "$SHADOW_DATABASE_URL" --exit-code
```

Từ H.11a, harness `test:db:media-migration*` và test catalog đọc danh mục migration
động từ `prisma/migrations/` (mục 19), nên thêm migration mới không cần sửa con số cứng.

## 19. Transaction do Prisma quản lý và resolver tham số hoá (H.11a)

### 19.1. Bỏ `BEGIN/COMMIT` tường minh (C-01)

Prisma 5.22 gửi toàn bộ `migration.sql` trong một simple query; PostgreSQL chạy chuỗi đó
như **một transaction ngầm** và rollback toàn bộ khi có lỗi. Trước H.11a, sáu migration
tự khai báo `BEGIN;`/`COMMIT;`. Khi preflight `RAISE EXCEPTION`, session rơi vào
`25P02` và Prisma chỉ báo `current transaction is aborted`, mất `P3018`/`P0001` gốc và
`logs` rỗng. Thực nghiệm trên DB disposable (Prisma 5.22, PostgreSQL 16) xác nhận: bỏ
`BEGIN/COMMIT` thì Prisma báo đúng `P3018` + `P0001` + message, lưu `logs`, và không để
lại object nào của migration lỗi.

| Migration                                                | SHA-256 sau H.11a                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------ |
| `20260810143000_p0_integrity_concurrency_serialization`  | `b9eb12dfaa54d02cf7366b7e384ca63043c92054b590fb75029233529422d48e` |
| `20260811120000_exercise_authoring_import_validation_v1` | `d86f09816956c1eb79727aa728afb606afead36d34ea839bdbb11dd165b01a1c` |
| `20260812130000_secure_media_ingestion_v1`               | `1d37f544444a250e295d1b4f4ebf84d882b696d5ffcf9de4a8d8cd441294661a` |
| `20260813120000_media_provenance_provider_hardening`     | `956494b9501868060acbd83b3015fd3b903cb466e7a584fd53d393e1fcde1e87` |
| `20260813163000_media_lifecycle_telemetry_truthfulness`  | `af2179c0076d42c29569169bda299f3025f12356a21720a8522ab78cf62311ca` |
| `20260813193000_media_cleanup_audit_integrity`           | `7b1e8e12bb6040bee629e702d217f54880d41dd7ffb962e3bf89b4cdca6adb08` |

Mỗi file chỉ bỏ dòng `BEGIN;`, `COMMIT;` và dòng trống liền kề; thứ tự câu lệnh giữ
nguyên. Preflight `DO $$ … RAISE EXCEPTION … $$` vẫn là câu lệnh đầu tiên ở P0-C, EX-A và
MED-H. MED-T và MED-A phải `LOCK TABLE "MediaIngestion"` rồi `"AuditLog"` trước preflight
để đóng băng dữ liệu được kiểm tra; MED-A còn tạo `hsk_is_valid_media_cleanup_audit` trước
preflight vì preflight gọi function đó. SEC-M không có preflight. `LOCK TABLE` hợp lệ
trong transaction ngầm (đã kiểm chứng).

Quy tắc từ nay:

- Không viết `BEGIN`, `COMMIT`, `ROLLBACK` hay `START TRANSACTION` trong `migration.sql`.
  Test `keeps every migration free of explicit transaction control (25P02)` chặn hồi quy.
- Không dùng lệnh không chạy được trong transaction block (ví dụ
  `CREATE INDEX CONCURRENTLY`) trong migration Prisma; cần thì tách thành change record
  riêng có runbook.
- Chạy trực tiếp một `migration.sql` bằng `psql` (rehearsal, bằng chứng P0001) phải dùng
  `psql --single-transaction -v ON_ERROR_STOP=1 -f …`; thiếu cờ này mỗi câu lệnh sẽ
  autocommit và lỗi giữa chừng để lại object dở dang.

Tác động tới database đã áp bản cũ: `_prisma_migrations.checksum` giữ checksum cũ.
`prisma migrate deploy` và `prisma migrate status` không so checksum migration đã áp
(đã kiểm chứng: vẫn báo `Database schema is up to date!`), nên deploy tiếp không bị chặn.
`prisma migrate dev` sẽ báo migration bị sửa sau khi áp; database local dùng `migrate dev`
cần tạo lại. Bằng chứng release cũ bind checksum cũ không còn khớp source và phải chạy lại.
Nếu một environment dùng chung đã áp bản cũ, ghi checksum cũ/mới vào change record
trước khi deploy commit này.

### 19.2. Resolver tham số hoá (C-02)

Lệnh `migrate:resolve:media-cleanup-audit:production` được đổi tên thành lệnh tổng quát và
bắt buộc chỉ định migration đích:

```bash
cd backend
export NODE_ENV=production
# Inject DATABASE_URL và target fingerprint đã duyệt từ secret/change system.
export MEDIA_MIGRATION_EXPECTED_TARGET_SHA256='<sha256-of-host-port-database-public>'
./node_modules/.bin/prisma migrate status --schema prisma/schema.prisma   # đọc tên migration lỗi
npm run migrate:resolve:rolled-back:production -- --target-migration <migration_name>
npm run migrate:deploy:production
./node_modules/.bin/prisma migrate status --schema prisma/schema.prisma
```

Thiếu hoặc thừa tham số: exit `64`. Trước khi mở kết nối, resolver đọc
`prisma/migrations/` và từ chối (exit `78`, không mutation) nếu tên không hợp lệ, không có
trong catalog, file chứa transaction control tường minh, hoặc đích là MED-A mà checksum
source khác pin `7b1e8e12…adb08`. Sau đó, trong một transaction có giới hạn, resolver giữ
advisory lock của Prisma và lock `_prisma_migrations`, rồi yêu cầu:

- đúng một row của migration đích, chưa finished/rolled back, và không có row unresolved nào
  khác;
- checksum row trong DB bằng SHA-256 của `migration.sql` hiện tại (đọc lại dưới lock);
- số migration thành công bằng **số migration đứng trước đích trong catalog source**, không
  còn hard-code 18;
- riêng MED-A: lock thêm `MediaIngestion` → `AuditLog`, không còn function/trigger
  cleanup-audit và không vi phạm invariant lifecycle/audit.

Với migration khác, atomicity dựa vào transaction ngầm của PostgreSQL (19.1); resolver
không probe object domain vì bảng có thể chưa tồn tại. Mutation chỉ cập nhật đúng row theo
ID + tên + checksum rồi kiểm tra postcondition trước commit. Exit code giữ nguyên:
`78` precondition/target, `70` lỗi nội bộ, `124` hết deadline.

### 19.3. Timeout deploy linh hoạt

`migrate:deploy:production` mặc định dùng `lock_timeout=2s`, `statement_timeout=30s`,
`idle_in_transaction_session_timeout=35s` và deadline lệnh 45 giây. Migration tạo index lớn
hoặc rewrite bảng lớn có thể đặt:

```bash
MIGRATION_STATEMENT_TIMEOUT_MS=600000 npm run migrate:deploy:production
```

Giá trị phải là số nguyên mili giây trong khoảng `(2000, 3600000]`; sai định dạng hoặc
chuỗi rỗng làm deploy dừng trước khi kết nối. `lock_timeout` **không** nới: deploy vẫn
abort nhanh thay vì xếp hàng sau writer. Idle-in-transaction = statement + 5 giây, deadline
lệnh = statement + 15 giây và áp cho **cả lần deploy** (mọi migration pending), không phải
từng migration. Chỉ nới timeout khi đã đo trên bản sao dữ liệu và ghi giá trị vào change
record. Resolver không đọc biến này.

### 19.4. Harness migration

- `test:db:media-migration` tính trạng thái bắt đầu là prefix catalog đến
  `20260813120000_media_provenance_provider_hardening` và yêu cầu deploy áp **toàn bộ**
  migration còn lại theo đúng thứ tự source (hiện 4 migration: MED-T, MED-A, RL-C, ONB-U).
- `test:db:media-migration:release` so catalog với số migration source thật, dựng root lịch
  sử "first17/first18" bằng prefix catalog (không lẫn migration mới hơn), tính số migration
  kỳ vọng sau rollback từ vị trí của MED-A và gọi resolver với
  `--target-migration 20260813193000_media_cleanup_audit_integrity`.
- Chuẩn bị DB cho `test:db:media-migration`: tạo DB disposable, deploy prefix đến
  `20260813120000_media_provenance_provider_hardening` bằng một root schema tạm, rồi chạy:

```bash
cd backend
NODE_ENV=test \
DATABASE_URL='postgresql://USER@127.0.0.1:PORT/hsk_media_upgrade_test' \
TEST_DATABASE_URL='postgresql://USER@127.0.0.1:PORT/hsk_media_upgrade_test' \
MEDIA_MIGRATION_SHADOW_DATABASE_URL='postgresql://USER@127.0.0.1:PORT/hsk_media_shadow_test' \
npm run test:db:media-migration
```

## 20. Active goal/plan uniqueness và session UTC (H.11b)

### 20.1. Migration 21 — `20260916090000_user_active_goal_plan_unique` (C-04)

Nghiệp vụ: mỗi user có tối đa một `UserGoal` với `isActive = true` và một `LearningPlan`
với `status = 'active'`. `OnboardingService` vẫn serialize writer bằng
`User FOR UPDATE`; migration thêm backstop ở database cho mọi writer khác (script, SQL
vận hành, code tương lai):

```sql
CREATE UNIQUE INDEX "UserGoal_userId_active_key" ON "UserGoal" ("userId") WHERE "isActive" = true;
CREATE UNIQUE INDEX "LearningPlan_userId_active_key" ON "LearningPlan" ("userId") WHERE "status" = 'active';
```

Thứ tự trong file: `LOCK TABLE "UserGoal"` rồi `"LearningPlan"` `IN SHARE MODE` (chặn
insert/update giữa preflight và build index), preflight `P0001` đếm số user có nhiều hơn
một goal/plan active (chỉ in số lượng, không in ID), rồi hai index. Không có
`BEGIN/COMMIT` (mục 19.1). `SHARE` chặn writer của hai bảng trong lúc build index; với
bảng lớn cần maintenance window và cân nhắc `MIGRATION_STATEMENT_TIMEOUT_MS` (mục 19.3).

Nếu preflight fail (`P3018` + `P0001`, index không được tạo, row `_prisma_migrations`
unfinished, retry bị `P3009`):

1. Giữ writer onboarding tắt; lấy danh sách user vi phạm bằng query đếm tương tự preflight.
2. Data owner duyệt sửa: goal cũ hơn → `isActive = false`, plan cũ hơn →
   `status = 'cancelled'`. Không hard-delete.
3. `npm run migrate:resolve:rolled-back:production -- --target-migration 20260916090000_user_active_goal_plan_unique`
4. `npm run migrate:deploy:production` và `prisma migrate status`.

Đã rehearsal trên disposable database ngày 2026-09-16: dữ liệu có 2 goal active → deploy
báo `P3018`/`P0001`, không có index, row lỗi giữ log, retry `P3009`; sau khi sửa dữ liệu,
resolver xác minh `expected_successful=20` và deploy tiếp thành công.

Quy ước partial unique index: Prisma 5.22 không biểu diễn được predicate `WHERE` trong
`schema.prisma`, nên index chỉ nằm trong migration SQL, như các index
`Word_public_*_prefix_idx`. `migrate diff` hai chiều vẫn rỗng (đã kiểm chứng). Đặt tên
`<Model>_<cột>_<điều kiện>_key`, và tài liệu hoá predicate trong runbook.

Hành vi API: hai request đồng thời đổi goal hoặc tạo plan vẫn chạy tuần tự nhờ lock và
cùng trả `201` (e2e onboarding test 13/14). Nếu index chặn một ghi đồng thời (Prisma
`P2002`), service trả `409 Conflict` với thông điệp retry thay vì `500`. E2E `14b` chứng minh
hai insert đồng thời bỏ qua service chỉ thành công một, cái còn lại nhận `P2002`, và row
inactive/cancelled không bị ràng buộc.

### 20.2. Session PostgreSQL luôn UTC (C-05)

Cột thời gian là `timestamp(3)` không time zone, còn trigger/migration so sánh với
`clock_timestamp()::timestamp(3)`, phép cast này theo `TimeZone` của session. Server
PostgreSQL có thể không chạy UTC (cluster local Homebrew đang cấu hình
`Asia/Ho_Chi_Minh`), nên:

- `PrismaService` và `database.config.ts` luôn gắn `options=-c TimeZone=UTC` vào
  `DATABASE_URL` (`src/prisma/utc-session-database-url.ts`). Các startup option khác được giữ,
  còn mọi `TimeZone`/`timezone` do caller truyền đều bị thay bằng UTC. Options truyền qua
  constructor (các concurrency runner) cũng được ghim.
- `migrate:deploy:production` và resolver thêm `-c TimeZone=UTC` vào URL `options` và
  `PGOPTIONS` cùng các timeout.
- Không đổi kiểu cột sang `timestamptz` hay viết lại trigger trong H.11b; mọi phiên ghi của
  ứng dụng và migration đã được ghim UTC. Client khác (psql vận hành, BI) phải tự
  `SET TIME ZONE 'UTC'` hoặc dùng `PGTZ=UTC`.
- Không tự thêm `connection_limit`: giá trị pool phải dựa trên đo tải (ADR-008). Nếu
  `DATABASE_URL` đã có tham số này thì được giữ nguyên.

Test: `src/prisma/utc-session-database-url.spec.ts` (unit) và
`test/database-session-timezone.e2e-spec.ts`: phiên Prisma trả `current_setting('TimeZone') = 'UTC'`,
kể cả khi URL cố ý truyền `-c TimeZone=Asia/Ho_Chi_Minh`, và
`clock_timestamp()::timestamp(3)` khớp đồng hồ UTC của Node.

## 21. Worker job schema (M1.7a)

### 21.1. Migration 22 — `20260929162559_pgboss_schema`

Sử dụng `pg-boss` 12 cho worker job queue, database engine độc lập với ứng dụng nhưng tái sử dụng PostgreSQL (theo ADR-008). 
Migration được sinh bằng `getConstructionPlans('pgboss')` của `pg-boss` nhưng đã loại bỏ câu lệnh `BEGIN;` và `COMMIT;` top-level do Prisma chạy ngầm trong một transaction.

- Lược đồ mới `pgboss` gồm các bảng `job`, `version`, `queue`, `schedule`, `subscription`.
- Mọi connection client của Prisma vẫn dùng `schema=public` như cũ, pg-boss tự quản lý schema `pgboss`.

### 21.2. Idempotent Queue Creation

Khởi động Worker (và API) đều có hook gọi `boss.createQueue()` nhưng bọc bằng `try/catch` bỏ qua lỗi "already exists" để đảm bảo idempotent. Không cho phép đổi policy qua mã ứng dụng nếu queue đã tồn tại; nếu cần, phải drop bằng raw SQL và tạo lại.

## 22. Mục tiêu học tập — lý do học (M2.B6)

### 22.1. Migration 23 — `20261005023447_user_goal_learning_purpose`

- Bổ sung enum PostgreSQL `LearningPurpose` với 4 giá trị: `communication`, `study_abroad`, `hsk_exam`, `work`.
- Thêm cột nullable `learningPurpose` kiểu enum `LearningPurpose` vào bảng `UserGoal`. Không đặt default, không backfill dữ liệu cũ.
- Forward-only, thuần `CREATE TYPE` + `ALTER TABLE ... ADD COLUMN`, an toàn cho migration zero-downtime.

## 23. Ngân hàng câu hỏi — dạng câu khách quan (M4.1a)

### 23.1. Migration 24 — `20261023170000_question_objective_types`

- Bổ sung ba giá trị vào enum PostgreSQL `QuestionType`: `true_false` (Đúng/Sai), `fill_blank` (Điền từ), `arrange_sentence` (Sắp xếp câu). Mỗi giá trị một câu `ALTER TYPE "QuestionType" ADD VALUE`.
- Không xoá hoặc đổi tên giá trị cũ: `mcq` tiếp tục là trắc nghiệm một đáp án; `listening`, `reading`, `writing`, `speaking` giữ cho dữ liệu lịch sử và cho M4.1b/M4.3. DTO của M4.1a từ chối bốn giá trị này.
- Forward-only, additive thuần enum; không backfill, không đổi bảng `Question` (các cột `content`, `answers`, `correctAnswer`, `difficulty`, `objective`, `audioId`, `imageId` đã có từ P0-04) và không đổi trigger nào.
- PostgreSQL 12+ cho phép `ALTER TYPE … ADD VALUE` trong transaction của Prisma miễn là giá trị mới không được dùng trong cùng transaction; migration này không dùng.
- Impact API: chỉ thêm giá trị hợp lệ của `QuestionType`; không endpoint nào đang chạy bị đổi hành vi. Rollback không cần thiết — giá trị enum dư không ảnh hưởng reader cũ; muốn lùi phải xoá dữ liệu dùng giá trị mới trước (không hỗ trợ).
- Bằng chứng fresh-migration: DB disposable mới `hsk_m41a_fresh_verify`, `npx prisma migrate deploy` áp 24/24 migration, `pg_enum` trả 8 giá trị `QuestionType` theo thứ tự thêm.

## 24. Exam attempt — một bài `in_progress` mỗi người mỗi đề (M4.2a)

### 24.1. Migration 25 — `20261027090000_exam_attempt_one_in_progress`

Nghiệp vụ (Q120): mỗi học viên có tối đa một bài `in_progress` trên mỗi đề. `ExamService`
serialize người bắt đầu thi bằng `"User" FOR NO KEY UPDATE`; migration thêm backstop ở
database cho mọi writer khác (SQL vận hành, script, code tương lai):

```sql
CREATE UNIQUE INDEX "ExamAttempt_one_in_progress_per_user_test"
  ON "ExamAttempt" ("userId", "testId")
  WHERE "status" = 'in_progress';
```

Thứ tự trong file: `LOCK TABLE "ExamAttempt" IN SHARE MODE` (chặn insert/update giữa
preflight và build index), preflight `P0001` đếm số cặp `(userId, testId)` có nhiều hơn một
bài `in_progress` (chỉ in số lượng, không in ID), rồi tạo index. Không có `BEGIN/COMMIT`
(mục 19.1). Với bảng lớn cần maintenance window và cân nhắc `MIGRATION_STATEMENT_TIMEOUT_MS`
(mục 19.3).

Nếu preflight fail (`P3018` + `P0001`): tắt luồng bắt đầu thi, lấy danh sách cặp vi phạm bằng
query đếm tương tự, data owner duyệt chuyển các bài cũ hơn sang `timed_out` (không hard-delete;
`ExamAttemptSnapshot`/`ExamAttemptEvent` bất biến theo trigger), rồi
`npm run migrate:resolve:rolled-back:production -- --target-migration 20261027090000_exam_attempt_one_in_progress`
và `npm run migrate:deploy:production`.

Quy ước partial unique index (như mục 20): Prisma 5 không biểu diễn được predicate `WHERE`
trong `schema.prisma`, nên index chỉ nằm trong migration SQL và được ghi chú cạnh model
`ExamAttempt`; `migrate diff` hai chiều vẫn rỗng.

Hành vi API (TL-112): hai lần bắt đầu đồng thời cùng người cùng đề trả cùng một attempt; nếu
insert vẫn va index (do race ngoài service) thì bắt `P2002` rồi đọc lại attempt của bên thắng
và trả `200`, không trả `500`. E2E `test/exam-attempt.e2e-spec.ts` và harness
`npm run test:db:exam-start-concurrency` (6 kịch bản × 20 vòng trên
`hsk_m42a_hardening`, 0 deadlock) là bằng chứng.

## 25. Exam result score summary — `Result.maxScore`/`passed` (M4.3)

### 25.1. Migration 26 — `20261102103000_exam_result_score_summary`

Nghiệp vụ (Q152/Q153): kết quả bài thi cần `maxScore` của đề và trạng thái đỗ/trượt do server
tính. Migration chỉ bổ sung hai cột nullable trên `Result` để tương thích row cũ (không
backfill, không sửa dữ liệu):

```sql
ALTER TABLE "Result"
  ADD COLUMN "maxScore" INTEGER,
  ADD COLUMN "passed" BOOLEAN;

ALTER TABLE "Result"
  ADD CONSTRAINT "Result_maxScore_check"
  CHECK ("maxScore" IS NULL OR ("maxScore" > 0 AND "score" >= 0 AND "score" <= "maxScore"));
```

- `maxScore` NULL = row legacy trước M4.3 hoặc đề chưa có `maxScore`; khi có giá trị thì
  `score` bắt buộc nằm trong `0..maxScore`.
- `passed` NULL = chưa xác định (ví dụ `Test.passScore` NULL); service chỉ set khi tính được.
- Không đụng trigger `Result_attempt_integrity`/`Result_band_integrity` hay bất kỳ bảng khác.
- Impact API: additive, không đổi endpoint nào đang chạy. Result/review endpoint của M4.3
  (TL-165/166) đọc hai cột này; reader cũ bỏ qua cột mới nên tương thích ngược.
- Rollback không cần thiết: cột NULL không ảnh hưởng reader cũ; muốn lùi phải drop constraint
  rồi drop cột bằng migration mới (không hỗ trợ trong release này).
- Bằng chứng: `npm run test:db:p0` trên DB disposable (CHECK bắt `score > maxScore`, row
  `maxScore` NULL vẫn hợp lệ); fresh `npx prisma migrate deploy` áp 26/26 migration.

## 26. Nguồn dữ liệu nội dung pilot HSK1 (M2.9a)

### 26.1. Migration 27 — `20261102150000_pilot_content_data_source`

Nghiệp vụ (Q178, M2.9a): 5 bài nội dung pilot HSK1 nằm trong
`backend/content/pilot/hsk1/` cần một `DataSource` có thật trong DB trước khi script nạp gọi
`POST /admin/cms/exercise-imports/preview`. CMS chỉ có `GET /admin/cms/data-sources`, không có
route tạo, nên nguồn được tạo bằng migration forward idempotent theo `code` (cùng pattern 8 nguồn
từ điển ở migration P0-02):

```sql
INSERT INTO "DataSource" (
  "code", "name", "version", "referenceUrl", "license", "attribution",
  "receivedAt", "importedAt", "contentHash", "notes", "createdAt", "updatedAt"
) VALUES (
  'HSK30_PILOT_ORIGINAL_V1',
  'HSK 3.0 pilot content (AI-authored)',
  '1.0.0',
  NULL,
  'Original content authored for HSK 3.0 APP',
  'HSK 3.0 APP (AI-authored draft; human review required before publish)',
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, NULL,
  'Q178/M2.9a: nguồn của 5 bài pilot HSK1 … mọi bản ghi ở draft (Q172).',
  CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
)
ON CONFLICT ("code") DO NOTHING;
```

- Data-only: **1 row** `DataSource`, không đổi schema/index/constraint/API, không thêm endpoint.
  File `backend/content/pilot/hsk1/*.json` tham chiếu đúng `code = HSK30_PILOT_ORIGINAL_V1`,
  `version = 1.0.0`.
- Không chạm trigger `DataSource_media_provenance_guard`
  (`20260813120000_media_provenance_provider_hardening/migration.sql:172-202`): trigger chỉ là
  `BEFORE UPDATE OF code, version, license, "referenceUrl", attribution, "contentHash"` và chỉ
  chặn khi row đã bị `MediaIngestion` tham chiếu; INSERT của migration không đi qua trigger này.
  License/attribution ghi trung thực ngay từ đầu vì các field này bị đóng băng nếu sau này nguồn
  được dùng cho media.
- Impact API: không đổi endpoint/DTO; `GET /admin/cms/data-sources` chỉ trả thêm một row.
  Script nạp (Q179/TL-216) resolve `dataSourceId` qua `code` + `version`.
- Rollback/forward-fix: theo quy ước chung của runbook — không sửa migration đã áp; nếu cần đổi
  provenance phải tạo migration mới (trigger đóng băng field khi bị media tham chiếu). Migration
  idempotent theo `code` nên chạy lại không nhân bản; xoá row chỉ khi chắc chắn chưa có
  `ImportJob`/`LessonExercise`/`Lesson` tham chiếu (`dataSourceId` là FK `SetNull`, không cascade).
- Bằng chứng: `npx prisma migrate deploy` trên database disposable áp 27/27 migration; e2e
  `test/pilot-content-import.e2e-spec.ts` test 1 đọc lại row và kiểm `name`, `version`, `license`,
  `attribution`.

## 27. Admin khởi tạo xoá tài khoản dưới 16 tuổi (M1.7d)

### 27.1. Migration 28 — `20261102160000_admin_initiated_account_deletion`

Nghiệp vụ (Q203–Q208): admin mở luồng xoá M1.7c cho tài khoản dưới 16 tuổi, lý do
`under_age`, người dùng không nhập mật khẩu. Migration thêm ai khởi tạo request và một partial
unique index bảo vệ "tối đa một request `requested` mỗi user":

```sql
CREATE TYPE "AccountDeletionInitiator" AS ENUM ('user', 'admin');

ALTER TABLE "AccountDeletionRequest"
  ADD COLUMN "initiatedBy" "AccountDeletionInitiator" NOT NULL DEFAULT 'user',
  ADD COLUMN "actorId" INTEGER;

CREATE UNIQUE INDEX "AccountDeletionRequest_one_requested_per_user"
  ON "AccountDeletionRequest" ("userId")
  WHERE "status" = 'requested';
```

Thứ tự trong file: tạo enum → `ALTER TABLE` → preflight `P0001` đếm số user có nhiều hơn một
row `requested` → tạo index. Không có `BEGIN/COMMIT` (mục 19.1). Khác các migration index-only ở
mục 20/24, file này buộc phải `ALTER TABLE` nên đã giữ `ACCESS EXCLUSIVE` tới hết transaction
thay cho `LOCK TABLE ... IN SHARE MODE`: không writer nào chen được giữa preflight và build
index, và bảng request hiện rất nhỏ. `initiatedBy` default `user` để mọi row cũ (M1.7c) giữ
nguyên nghĩa; `actorId` cố ý **không** FK/relation để audit sống lâu hơn vòng đời admin (không
có CHECK ràng buộc `actorId` với `initiatedBy`; service là nơi ghi hai cột này cùng nhau).
Prisma 5 không biểu diễn được predicate `WHERE`, nên index chỉ nằm trong migration SQL và được
ghi chú cạnh model `AccountDeletionRequest`; `migrate diff` hai chiều vẫn rỗng.

Preflight SQL (chạy trước deploy trên DB đích; phải rỗng, migration cũng tự chạy lại đúng query
này và fail `P0001` nếu không rỗng):

```sql
SELECT "userId", COUNT(*)
FROM "AccountDeletionRequest"
WHERE "status" = 'requested'
GROUP BY "userId"
HAVING COUNT(*) > 1;
```

Nếu preflight fail (`P3018` + `P0001`): dừng deploy, lấy danh sách user vi phạm bằng query trên,
data owner duyệt huỷ các request cũ hơn (`status = 'cancelled'`, `cancelledAt = now`; không
hard-delete), rồi
`npm run migrate:resolve:rolled-back:production -- --target-migration 20261102160000_admin_initiated_account_deletion`
và `npm run migrate:deploy:production`.

- Impact API: additive, không đổi endpoint cũ. Endpoint mới
  `POST /admin/users/:id/deletion-request` (A.13) đọc/ghi cột mới; `POST /auth/login` chỉ huỷ
  request `initiatedBy = 'user'`; worker anonymize đổi thứ tự khoá sang `User` → request; mail
  branch theo `initiatedBy`. Reader cũ bỏ qua cột mới nên tương thích ngược.
- Rollback/forward-fix: không rollback DDL; muốn lùi phải migration mới drop index/columns
  (không hỗ trợ trong release này). Sự cố dữ liệu xử lý bằng forward-fix theo mục 12.
- Bằng chứng: `npx prisma migrate deploy` trên database disposable mới áp 28/28 migration;
  preflight rỗng; `npm run test:db:account-deletion-concurrency` (4 kịch bản × 20 vòng trên
  `hsk_b1_hardening`, 0 deadlock) và phá thử bỏ predicate `initiatedBy` ở login ra đỏ.

## 28. SRS scheduler SM-2 — state relearning và nguồn review event (M3.1 / R3)

### 28.1. Migration 29 — `20261111120000_srs_relearning_and_event_source`

Nghiệp vụ (M3.1, R3, Q244–Q248): Thêm trạng thái `relearning` vào enum `ReviewCardState` khi thẻ `review` bị đánh giá `again` (SM-2 lapse). Thêm enum `ReviewEventSource` với giá trị ban đầu `flashcard` và cột `ReviewEvent.source` (mặc định `flashcard` cho mọi hàng cũ để giữ nguồn gốc lịch sử bất biến).

```sql
ALTER TYPE "ReviewCardState" ADD VALUE 'relearning';

CREATE TYPE "ReviewEventSource" AS ENUM ('flashcard');

ALTER TABLE "ReviewEvent"
  ADD COLUMN "source" "ReviewEventSource" NOT NULL DEFAULT 'flashcard';
```

- Additive DDL: thêm enum value `relearning` vào `ReviewCardState` (PostgreSQL 12+ hỗ trợ trong transaction Prisma khi chưa dùng ngay giá trị mới), tạo enum `ReviewEventSource` ('flashcard') và thêm cột `source` vào `ReviewEvent`.
- Impact API: không thay đổi contract API hiện hữu (chưa thêm endpoint ở pha M3.1 Pha A). `data-export.job.ts` và các reader cũ tiếp tục hoạt động bình thường nhờ default.
- Rollback/forward-fix: forward-fix theo quy ước runbook. Không drop enum value trong PostgreSQL.
- Bằng chứng: `npx prisma migrate deploy` trên database disposable áp 29/29 migration; suite `src/modules/learning/srs/schedule.spec.ts` 52/52 test passed; `npm run test:db:p0` PASS trên fresh disposable DB.

## 29. Thẻ ôn cho từ đã lưu — default `sm2-v1` và backfill (M3.2 / Q251)

### 29.1. Migration 30 — `20261112120000_review_card_sm2_v1_backfill`

Nghiệp vụ (M3.2, Q251): lưu từ lần đầu tạo `ReviewCard` cùng transaction với `UserWord`.
Migration đổi default `schedulerVersion` sang `sm2-v1` (scheduler M3.1) và tạo thẻ cho từ
đã lưu trước M3.2.

```sql
ALTER TABLE "ReviewCard" ALTER COLUMN "schedulerVersion" SET DEFAULT 'sm2-v1';

INSERT INTO "ReviewCard" ("userId", "wordId", "state", "dueAt", "schedulerVersion", "updatedAt")
SELECT uw."userId", uw."wordId", 'new', now(), 'sm2-v1', now()
FROM "UserWord" uw
ON CONFLICT ("userId", "wordId") DO NOTHING;
```

- Forward-only. Đổi default chỉ ảnh hưởng hàng mới; thẻ đã có (kể cả `sm2-p0-v1`) giữ nguyên
  nhờ `ON CONFLICT DO NOTHING`.
- Backfill tạo thẻ `new`, `dueAt = now()` cho mọi cặp (`userId`, `wordId`) của `UserWord`
  chưa có thẻ. Thời gian chạy tỉ lệ với số `UserWord`; một câu lệnh, trong transaction của
  migration.
- Impact API: thêm `GET /review/queue`; `POST /dictionary/words/:id/save` tạo thẻ (api.md A.5,
  A.7b). Contract response của lưu từ không đổi.
- Rollback: forward-fix. Thẻ backfill không có `ReviewEvent`, nên một migration sau có thể xoá
  đúng các thẻ `new` chưa từng ôn nếu cần; không xoá thẻ đã có event.

## 30. Cài đặt ôn tập — `ReviewPreference` (M3.3 Pha C / Q279–Q282)

### 30.1. Migration 31 — `20261112170000_review_preference`

Nghiệp vụ (M3.3c): lưu cài đặt ôn tập của học viên (panel "Cài đặt ôn tập" ở
`web/flashcards.html`): số thẻ mỗi ngày (10/20/30) và bộ lọc cấp. Chưa có dòng nghĩa là mặc
định (`20`, mọi cấp); `GET` không tạo dòng.

```sql
CREATE TABLE "ReviewPreference" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "dailyCardLimit" INTEGER NOT NULL DEFAULT 20,
    "levelCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ReviewPreference_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ReviewPreference_userId_key" ON "ReviewPreference"("userId");
ALTER TABLE "ReviewPreference" ADD CONSTRAINT "ReviewPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReviewPreference" ADD CONSTRAINT "ReviewPreference_dailyCardLimit_check" CHECK ("dailyCardLimit" IN (10, 20, 30));
```

- Additive DDL: bảng mới, rỗng lúc deploy; không backfill, không khoá bảng sẵn có.
- FK `ON DELETE CASCADE` như `UserProfile`/`UserGoal`: cài đặt không phải sự kiện bất biến.
  Xoá tài khoản (ADR-001) là anonymization, không xoá `User`, nên dòng vẫn còn và được đưa vào
  data export (`reviewPreference`).
- `levelCodes` lưu code của Level, không FK; API chỉ nhận Level `published`, chưa soft-delete.
  Level bị gỡ publish sau đó thì bộ lọc không khớp thẻ nào của cấp đó (không lỗi).
- Impact API: thêm `GET`/`PUT /review/preferences`; `GET /review/queue` thêm
  `dailyLimitReached`; `POST /review/sessions` thêm `retrySessionId` và
  `409 REVIEW_DAILY_LIMIT_REACHED`; `GET /review/overview` thêm `timezone` (api.md A.7b).
- Rollback: forward-fix. Nếu cần gỡ, một migration sau `DROP TABLE "ReviewPreference"`; không
  ảnh hưởng bảng khác vì không bảng nào tham chiếu nó.

## 31. Ví dụ câu và tra từ trigram — `WordExample`, `pg_trgm` (M3.4a Pha B / Q289–Q299)

### 31.1. Migration 32 — `20261116090000_word_example_and_trigram_search`

Nghiệp vụ (M3.4a, R6): schema cho ví dụ câu của từ (khối Ví dụ ở `web/word-full.html`) và
tra từ xếp hạng khớp trọn > tiền tố > trigram. Không tạo `WordSense` (Q289: `WordMeaning` là
sense) và không tạo `WordRelation` (Q291). SQL đầy đủ nằm trong file migration; các phần ngoài
DDL do Prisma sinh:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
ALTER TABLE "Word" ADD COLUMN "pinyinCompact" TEXT
  GENERATED ALWAYS AS (replace("pinyinNormalized", ' ', '')) STORED;
CREATE UNIQUE INDEX "WordMeaning_id_wordId_key" ON "WordMeaning"("id", "wordId");
-- WordExample: FK Word/WordMeaning(meaningId, wordId)/Media/DataSource đều ON DELETE RESTRICT
CREATE UNIQUE INDEX "WordExample_word_order_active_key" ON "WordExample" ("wordId", "orderIndex") WHERE "deletedAt" IS NULL;
ALTER TABLE "WordExample" ADD CONSTRAINT "WordExample_orderIndex_check" CHECK ("orderIndex" >= 0);
ALTER TABLE "WordExample" ADD CONSTRAINT "WordExample_hanzi_nonblank_check" CHECK (btrim("hanzi") <> '');
ALTER TABLE "WordExample" ADD CONSTRAINT "WordExample_published_data_source_check" CHECK ("status" <> 'published' OR "dataSourceId" IS NOT NULL);
-- Partial, cùng predicate với Word_public_*_prefix_idx:
--   Word_public_pinyin_compact_prefix_idx (text_pattern_ops), Word_public_pinyin_compact_trgm_idx (GIN),
--   Word_public_hanzi_trgm_idx (GIN); WordMeaning_meaning{Vi,En}Normalized_trgm_idx (GIN, WHERE cột IS NOT NULL).
```

- Additive DDL. Cột sinh `pinyinCompact` ghi lại toàn bảng `Word` (121,856 dòng) và index GIN
  build trong transaction migration: khoá ghi `Word`/`WordMeaning` trong lúc chạy; dừng
  import/CMS publish như §2, ghi thời gian vào change record.
- `pg_trgm` là trusted extension (PostgreSQL 13+): role sở hữu database tạo được, không cần
  superuser. Xác minh quyền của role migrate trên production trước deploy.
- Prisma không mô hình hoá extension, cột sinh và index partial: `pinyinCompact` khai
  `@default(dbgenerated(...)) @ignore`; index trigram `WordMeaning` là partial để không trùng
  btree Prisma quản lý. `migrate diff` hai chiều rỗng (đã kiểm trên DB disposable).
- `normalizePinyin` (bỏ dấu thanh, `v` → `u:`, bỏ `'`) không cần backfill dữ liệu public:
  trên corpus seed 121,856 từ, 4 dòng có khoá khác hàm cũ (`MV`, `VCR`, `V沟`, `大V`; đều
  `isPure = false`, không public).
- FK `RESTRICT` (Q299): `Word` chỉ soft-delete; ví dụ đã publish phải giữ nguồn (Q296).
- Impact API: `GET /dictionary` đổi thứ tự và nhận thêm dạng pinyin; response không đổi
  (api.md A.5). Data export và xoá tài khoản không đổi (bảng nội dung, không phải dữ liệu
  người dùng).
- Kiểm: `npm run test:db:dictionary-search` (CHECK/FK/unique + thứ hạng trên DB thật).
- Rollback: forward-fix. Gỡ bằng migration sau: `DROP TABLE "WordExample"`, drop các index
  trigram, cột `pinyinCompact` và `WordMeaning_id_wordId_key`; không bảng khác tham chiếu.

## 32. Bài tập ghép cặp — `ExerciseType.matching` (M2.x-lesson Pha E)

### 32.1. Migration `20261121090000_exercise_type_matching`

```sql
ALTER TYPE "ExerciseType" ADD VALUE 'matching';
```

- Additive DDL, chỉ một câu. PostgreSQL 12+ (môi trường dùng 16) cho `ADD VALUE` trong
  transaction migration của Prisma, miễn là không dùng giá trị mới trong cùng transaction.
  Vì vậy migration không có backfill, default hay CHECK dùng `'matching'`.
- Khoá: không rewrite bảng; chỉ khoá ngắn trên kiểu enum, không khoá `LessonExercise`.
  Trigger `LessonExercise_publish_readiness` chỉ chặn `speaking_repeat`, nên không phải sửa.
- Impact API:
  - Enum `type` trong OpenAPI (6 chỗ) có thêm `matching`.
  - `POST /learning/exercises/:exerciseId/attempts` nhận `answer.moves` cho loại này.
  - CMS có thêm 2 mã lỗi 422: `invalid_pair_count`, `duplicate_pair_text` (api.md A.7, A.9).
  - Response không có field mới; số lần sai chỉ nằm ở `LessonExerciseAttempt.detailJson.mistakes`.
- Rollback/forward-fix:
  - PostgreSQL không có `DROP VALUE`, nên không đảo được migration.
  - Rollback ứng dụng về bản không biết `matching`: route learner vẫn an toàn, vì
    `PUBLIC_LESSON_EXERCISE_WHERE` chỉ lấy type trong danh sách publishable.
  - Nhưng list/đọc CMS sẽ lỗi parse enum nếu đã có hàng `matching`. Trước khi rollback app,
    archive các bài `matching` hoặc xác nhận chưa có hàng nào.
  - Giá trị enum thừa để lại, vô hại. Muốn gỡ hẳn thì làm change riêng trong maintenance
    window: tạo kiểu mới, `ALTER COLUMN … USING`, rồi drop kiểu cũ.
- Kiểm: `test/database/exercise-authoring-integrity.integration.sql` khẳng định `matching`
  là giá trị cuối của enum và một bài draft `matching` lưu được.
  - Chạy `test:db:p0`, `test:db:exercise-integrity`, `test:db:activity-integrity` trên DB
    disposable ở hai đường: (1) dựng mới đủ migration; (2) DB đang ở migration trước, rồi
    `migrate deploy` chỉ áp migration này.

## 33. Khoá học — `Course`, `CourseUnit`, `CourseEnrollment` (ADR-009 C1)

### 33.1. Migration `20261123090000_course_expand`

Pha expand của ADR-009 §7. Chỉ thêm, không backfill (C2), không đổi hành vi app, không đổi API.

- Bảng mới:
  - `Course`: `code` unique, `kind` (`CourseKind`: `topic | textbook | specialty`), `curriculumVersion`
    (`TEXT`, cùng kiểu `Level.curriculumVersion`), `orderIndex` unique, `status ContentStatus`,
    `keyTextVisible` mặc định `true`, `dataSourceId` (`SET NULL` như `Level`).
  - `CourseUnit`: `courseId` FK, unique `(courseId, orderIndex)`, `gradeNumber`, `volume`
    (`CourseVolume`: `upper | lower`), `levelId` FK tuỳ chọn tới `Level`.
  - `CourseEnrollment`: `userId`, `courseId`, `status` (`CourseEnrollmentStatus`: `active | left`),
    `isCurrent`, `enrolledAt`, `lastActivityAt`, `leftAt`; unique `(userId, courseId)`.
  - `Lesson.courseUnitId INTEGER NULL`, unique `(courseUnitId, orderIndex)`, index
    `(courseUnitId, status, deletedAt, orderIndex)` cho truy vấn lộ trình. `Lesson.levelId` giữ
    NOT NULL, unique `(levelId, orderIndex)` và index cũ giữ nguyên (bỏ NOT NULL ở đầu C3).
- Ràng buộc chỉ có trong SQL (Prisma không mô tả được, ghi chú ở `schema.prisma`):

  | Tên | Điều kiện |
  | --- | --- |
  | `Course_code_format_check` | `code ~ '^[A-Z0-9_]{3,40}$'` |
  | `Course_curriculumVersion_check` | null hoặc `HSK_2_0`, `HSK_3_0` |
  | `Course_orderIndex_check`, `CourseUnit_orderIndex_check` | `orderIndex > 0` (1-based như bài: CMS `@Min(1)`, `LessonExercise_order_check`) |
  | `CourseUnit_gradeNumber_check` | null hoặc 1–9 |
  | `CourseUnit_volume_grade_check` | `volume` chỉ có khi `gradeNumber` không null |
  | `CourseEnrollment_left_check` | `status = 'left'` ⇔ `leftAt IS NOT NULL` |
  | `CourseEnrollment_left_not_current_check` | `status = 'left'` ⇒ `isCurrent = false` |
  | `CourseEnrollment_one_current_per_user_key` | partial unique `("userId") WHERE "isCurrent" AND "status" = 'active'` |

- FK khi xoá:
  - Nội dung `Course ← CourseUnit ← Lesson` và `CourseUnit.levelId → Level`: `RESTRICT` (ADR-001 không
    hard-delete nội dung; archive bằng `status`/`deletedAt`). `CourseEnrollment.courseId`: `RESTRICT`.
  - `CourseEnrollment.userId`: `CASCADE`, giống hệt `Progress.userId` và `UserGoal.userId`.
  - Luồng xoá tài khoản (ADR-001) là ẩn danh hoá, không `DELETE FROM "User"`, và giữ tiến độ.
    `CourseEnrollment` không chứa PII nên không phải sửa job `privacy.anonymize-account`.
- Preflight: không cần. Bảng mới rỗng nên partial unique index dựng ngay; cột mới nullable, không
  default, nên `ALTER TABLE "Lesson"` không rewrite bảng (khoá `ACCESS EXCLUSIVE` ngắn trên `Lesson`).
  Trước deploy vẫn chạy mục 2–3 (trạng thái migration, drift).
- Rollback: forward-only. Ứng dụng cũ bỏ qua bảng và cột mới, nên rollback = deploy lại bản app
  trước; không drop bảng/cột. Lỗi thì forward-fix bằng migration mới (§12).
- Rủi ro (ADR-009 §7): không đổi kiểu cột đang dùng, nên code hiện có không đổi. C2 backfill sẽ ghi
  `courseUnitId` cho bài hiện có và phải tôn trọng unique `(courseUnitId, orderIndex)`.
- Kiểm: `npm run test:db:course` (`backend/scripts/test/run-course-schema-integration.ts`). Runner tự
  tạo rồi drop hai DB disposable trên server của `TEST_DATABASE_URL` (không đụng chính DB đó, từ chối
  nếu DB đã tồn tại): (1) dựng mới từ 0 lên head; (2) áp tới migration trước, ghi `Level`/`Lesson`
  cũ (`test/database/course-expand.legacy-seed.sql`), áp `course_expand`, rồi chạy
  `test/database/course-expand.integration.sql` (BEGIN/ROLLBACK): mỗi CHECK một ca bị từ chối và một
  ca hợp lệ, các unique, partial unique `isCurrent`, FK `RESTRICT`/`CASCADE`, bài cũ có
  `courseUnitId = null` và giữ `levelId`.

## 34. Backfill khoá chủ đề HSK 3.0 (ADR-009 C2)

Không phải migration: script dữ liệu idempotent `backend/scripts/content/backfill-course-topic.ts`,
chạy lại sau mỗi lần nạp bài cho tới khi C3 xong (bài mới tạo chưa có `courseUnitId`).

- Chạy (trong `backend/`, `DATABASE_URL` trỏ đúng môi trường):
  - `npm run content:course:backfill -- --dry-run`: chạy toàn bộ trong transaction rồi rollback,
    in đúng các số sẽ ghi, không ghi gì.
  - `npm run content:course:backfill`: ghi thật, một transaction.
  - Output chỉ có số đếm (`courses`, `units`, `lessonsWithoutUnit`, `enrollments`: trước -> sau) và
    một dòng `SUMMARY {json}`; không in email hay PII.
- Việc script làm (chỉ thêm, không xoá, không ghi đè):
  - Khoá `HSK3_TOPIC` (`topic`, `HSK_3_0`, `orderIndex = 1`, `published`) nếu chưa có;
    đã có thì giữ `title`, `status`, `keyTextVisible`.
  - Một unit cho mỗi Level hiện có, chọn theo `(courseId, levelId)`: `orderIndex` = `Level.orderIndex`,
    `title` = `Level.name`, `status` = `Level.status` lúc tạo, `gradeNumber` = band nếu
    `minBand = maxBand` (HSK7_9: null). Unit đã có không bị ghi đè.
  - `Lesson.courseUnitId` cho mọi bài `courseUnitId IS NULL` (cả bài soft-delete), theo unit cùng
    `levelId`. Không xung đột unique `(courseUnitId, orderIndex)` vì `(levelId, orderIndex)` unique.
  - `CourseEnrollment(active, isCurrent)` cho user chưa có enrollment nào, có `UserGoal` hoặc
    `Progress`, `status` không phải `deletion_pending`/`anonymized` và `deletedAt IS NULL`.
  - Không đụng `Progress`, attempt, `LearningEvent`, `UserGoal`, `User`.
- Kiểm sau chạy: `lessonsWithoutUnit` sau phải bằng 0; script exit 1 nếu khác 0 (có Level không
  có unit). Unit `orderIndex` trùng với unit tạo tay khác Level thì unique violation, cả transaction
  rollback: dừng và điều tra, không sửa tay.
- Rollback: forward-only. Ứng dụng hiện tại chưa đọc khoá (C3), nên dữ liệu thừa vô hại. Sai thì
  forward-fix bằng change có review (gán lại `courseUnitId`, đổi trạng thái enrollment), không xoá.
- Kiểm: `npm run test:db:course` (cũng chạy trong CI job `backend-e2e`): seed có bài ở 2 Level (1
  bài soft-delete), Level không bài, user chỉ goal/chỉ progress/không gì/ẩn danh/đang chờ xoá/đã có
  enrollment; kiểm dry-run không ghi và khớp lần chạy thật, chạy lần 2 không đổi gì, khoá đã sửa
  không bị ghi đè, fingerprint `Progress`/attempt/`LearningEvent`/`UserGoal`/`User` không đổi.

## 35. Bài học không có Level — `Lesson.levelId` nullable (ADR-009 C3b-1)

Migration `20261123150000_course_lesson_level_optional`:

```sql
ALTER TABLE "Lesson" ALTER COLUMN "levelId" DROP NOT NULL;

ALTER TABLE "Lesson"
  ADD CONSTRAINT "Lesson_level_or_unit_check"
  CHECK ("levelId" IS NOT NULL OR "courseUnitId" IS NOT NULL);
```

- Mục đích: bài của khoá textbook HSK 2.0 không gắn Level HSK 3.0 (Q-C7). Mỗi bài vẫn có ít nhất
  một cha: Level, unit, hoặc cả hai.
- Rủi ro:
  - `ADD CONSTRAINT … CHECK` quét toàn bảng `Lesson` khi validate và giữ khoá ghi trong lúc quét;
    bảng nhỏ (hàng trăm bài) nên ngắn. Dữ liệu hiện có đều có `levelId` nên validate được ngay.
  - Unique `(levelId, orderIndex)` và các index giữ nguyên; PostgreSQL coi NULL là khác nhau, nên
    bài không Level không va nhau trên unique này (thứ tự của chúng theo `(courseUnitId, orderIndex)`).
- Ứng dụng: endpoint có từ trước khoá học (`/learning/path`, `/learning/home`, `/lessons*`,
  `/learning/lessons*`, activity, `/progress/lessons*`, onboarding, media) dùng
  `buildLessonReadyWhere`, đòi Level public, nên không bao giờ trả bài không Level; activity và
  `/progress/lessons/:id` trả `404` như bài không public. Route khoá (`/learning/courses/:code`)
  dùng `buildAnyLessonReadyWhere`. CMS list/detail trả `levelId: null`; publish bài không Level
  bị từ chối `409 LESSON_LEVEL_NOT_PUBLISHED` ở C3b-1; từ C3b-2 publish được khi unit và khoá
  đều published (`409 LESSON_UNIT_NOT_PUBLISHED` / `LESSON_COURSE_NOT_PUBLISHED` nếu chưa). Data export xuất mọi `Progress`.
- Rollback: forward-only. Thêm lại NOT NULL sẽ hỏng ngay khi có bài không Level; sai thì
  forward-fix (gán Level cho bài hoặc archive bài), không xoá dòng.
- Kiểm sau chạy:
  - `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'Lesson' AND
    column_name = 'levelId'` ra `YES`;
  - `SELECT convalidated FROM pg_constraint WHERE conname = 'Lesson_level_or_unit_check'` ra `t`;
  - `SELECT count(*) FROM "Lesson" WHERE "levelId" IS NULL AND "courseUnitId" IS NULL` ra `0`.
- Kiểm tự động: `npm run test:db:course` chạy `test/database/course-lesson-level-optional.integration.sql`
  trên DB mới và DB nâng cấp (bài cũ có Level): cột nullable, CHECK đã validate, từ chối bài không
  Level không unit, nhận bài không Level có unit, không bỏ unit khỏi bài không Level; không lệch
  schema. E2E `test/course-lesson-without-level.e2e-spec.ts` kiểm các endpoint cũ không thấy bài.

## 36. DataSource giáo trình HSK 2.0 — `HSK20_TEXTBOOK_PO_V1` (M2.13a)

Migration `20261124090000_hsk20_textbook_data_source`: một `INSERT … ON CONFLICT ("code") DO
NOTHING` vào `DataSource` (code `HSK20_TEXTBOOK_PO_V1`, version `1.0.0`), giống mẫu Q178.

- Mục đích: gắn nguồn cho `WordMeaning`/`WordSource` của từ nháp do importer textbook tạo.
- Rủi ro: chỉ thêm một dòng, không khoá bảng lớn; chạy lại không đổi gì.
- Rollback: forward-only. Không xoá dòng khi đã có `WordMeaning`/`WordSource` trỏ tới.
- Kiểm sau chạy: `SELECT count(*) FROM "DataSource" WHERE code = 'HSK20_TEXTBOOK_PO_V1'` ra `1`.
- Kiểm tự động: `test/textbook-content-import.e2e-spec.ts` (dòng tồn tại, attribution không nhắc
  nguồn trung gian).

## 37. DataSource đề mẫu HSK 3.0 — `HSK30_EXAM_SAMPLE_V1` (M4.6b-F1)

Migration `20261203090000_hsk30_exam_sample_data_source`: một `INSERT … ON CONFLICT ("code") DO
NOTHING` vào `DataSource` (code `HSK30_EXAM_SAMPLE_V1`, version `1.0.0`), giống mẫu mục 36.

- Mục đích: gắn nguồn cho media ảnh của 18 đề mẫu HSK 3.0 cấp 1–3 do `content:import:exam` nạp (Q369–Q371).
- Giấy phép: chưa xác minh, chỉ dùng cho demo và đồ án (Q371); điều kiện ở mục 2 về license vẫn áp dụng trước production.
- Rủi ro: chỉ thêm một dòng, không khoá bảng lớn; chạy lại không đổi gì.
- Rollback: forward-only. Không xoá dòng khi đã có `Media` trỏ tới (trigger `DataSource_media_provenance_guard`).
- Kiểm sau chạy: `SELECT count(*) FROM "DataSource" WHERE code = 'HSK30_EXAM_SAMPLE_V1'` ra `1`.

## 38. Placement — `PlacementAttempt.idempotencyKey` và một bài đang làm (M2.3a Pha A)

Migration `20261203120000_placement_attempt_idempotency`, chỉ thêm (placement-spec §3.2):

- Cột `PlacementAttempt."idempotencyKey" TEXT NULL` + unique `("userId", "idempotencyKey")`
  (`PlacementAttempt_userId_idempotencyKey_key`, Prisma `@@unique`). Bài cũ giữ `NULL`; Postgres
  coi các `NULL` là khác nhau nên không đụng nhau.
- Partial unique chỉ có trong SQL: `PlacementAttempt_one_in_progress_per_user_key` trên `("userId")
  WHERE "status" = 'in_progress'` (ghi chú ở `schema.prisma`). Tầng chính là khoá `User FOR
  UPDATE` của service; index chặn mọi writer đi vòng.
- Không thêm cột hết hạn (24 giờ tính từ `startedAt`) và không đổi enum (`abandoned` đã có).
  `confirmedAt` của §3.2 để Pha B (`apply`).
- Preflight: trước deploy chạy
  `SELECT "userId", count(*) FROM "PlacementAttempt" WHERE status = 'in_progress' GROUP BY 1 HAVING count(*) > 1`.
  Phải rỗng; có dòng thì `CREATE UNIQUE INDEX` dừng migration. Chưa có API nào tạo placement trước
  M2.3a nên dự kiến rỗng; nếu có, xử lý tay (chuyển bài cũ hơn sang `abandoned`) sau khi TL duyệt.
- Khoá: `ALTER TABLE ADD COLUMN` nullable không default (không rewrite bảng) và hai `CREATE UNIQUE
  INDEX` trên bảng nhỏ; khoá `ACCESS EXCLUSIVE`/`SHARE` ngắn trên `PlacementAttempt`.
- Rollback: forward-only. App cũ bỏ qua cột mới; không drop cột/index. Lỗi thì forward-fix (§12).
- Kiểm: `npm run test:db:placement` (`backend/scripts/test/run-placement-schema-integration.ts`).
  Runner tự tạo rồi drop hai DB disposable trên server của `TEST_DATABASE_URL` (cần
  `NODE_ENV=test` và `DATABASE_URL` trùng `TEST_DATABASE_URL`, như `test:db:course`):
  (1) dựng mới từ 0 lên head, không drift, chạy `test/database/placement-idempotency.integration.sql`;
  (2) áp tới migration trước, ghi 4 bài cũ (`placement-idempotency.legacy-seed.sql`: 2 `completed`,
  1 `in_progress`, 1 `abandoned`), áp migration, kiểm bài cũ không đổi và key `NULL`
  (`placement-idempotency.legacy-assert.sql`), rồi chạy lại bộ ràng buộc. Bộ ràng buộc (BEGIN/ROLLBACK):
  bài `in_progress` thứ hai của một user bị từ chối; `completed`/`abandoned` không tính; user khác
  có bài riêng và dùng cùng key; key trùng của một user bị từ chối; nhiều key `NULL`; xong bài thì
  tạo được bài mới.

## 39. Audio phần Nghe của đề thi — `TestSection.audioId` (M4.6c Pha A, Q387)

Migration `20261204090000_test_section_audio`, chỉ thêm:

- Cột `TestSection."audioId" INTEGER NULL`, index `TestSection_audioId_idx`, FK
  `TestSection_audioId_fkey` → `Media("id")` `ON DELETE RESTRICT ON UPDATE CASCADE`. Không thêm bảng,
  không backfill.
- Ảnh hưởng ứng dụng: sau khi deploy code mới, đề đã xuất bản **có phần Nghe mà chưa gắn audio** không
  bắt đầu lượt mới được (`409 EXAM_TEST_UNAVAILABLE`, `section_audio_required`); lượt đang làm không đổi
  (snapshot). Preflight: `SELECT DISTINCT t.id, t.title FROM "Test" t JOIN "TestSection" s ON s."testId" = t.id
  WHERE t.status = 'published' AND s.skill = 'listening'` — mỗi dòng cần gắn audio (đề đã xuất bản chỉ
  đọc: duplicate, gắn audio, xuất bản bản mới) hoặc archive. Cột chưa tồn tại trước migration nên mọi
  đề trả về đều thiếu audio.
- Khoá: `ADD COLUMN` nullable không default; `CREATE INDEX` và `ADD CONSTRAINT FOREIGN KEY` trên bảng nhỏ
  (khoá ngắn trên `TestSection`, `Media`).
- Rollback: forward-only. App cũ bỏ qua cột mới. Không drop cột khi đã có audio gắn.
- Kiểm (04/12, DB disposable): dựng từ rỗng lên head; áp lên DB đã có đề có phần Nghe (cột `NULL`, dữ
  liệu giữ nguyên); `prisma migrate diff --from-url … --to-schema-datamodel` không khác biệt.

## 40. Chat AI — sáu bảng `Ai*` (M7.4c2, ADR-010)

Migration `20261207090000_ai_chat_schema`, chỉ thêm:

- Enum `AiAccessKind`, `AiConversationKind`, `AiMessageRole`, `AiTurnStatus`, `AiFeedbackRating`.
- Bảng `AiChatAccess` (quyền dùng chat do admin cấp, Q393; `tutorEnabled` mặc định `true`, Q391),
  `AiConversation`, `AiMessage`, `AiFeedback` (Q392), `AiTurn` và `AiUsageDay` (hạn mức, chat-spec §4).
  Mọi FK `userId` tới `User` là `ON DELETE CASCADE`; `AiChatAccess.grantedById` là `NOT NULL`,
  `ON DELETE RESTRICT` (chỉ admin cấp quyền, Q393; dòng `User` không bị xoá cứng theo ADR-001);
  `AiMessage` → `AiConversation` và `AiFeedback` → `AiMessage` cascade; `AiTurn.messageId` là
  `ON DELETE SET NULL`.
- `AiRuntimeState` (kill switch, chat-spec §5, §8) **chưa** có trong migration này: nó thuộc gateway
  và đi cùng M7.4c3.
- CHECK viết tay: `AiUsageDay.used >= 0`; `AiMessage.text` không rỗng; `AiTurn.clientEventId` không
  rỗng, `requestHash` là 64 ký tự hex; `AiFeedback.note` tối đa 500 ký tự.
- Không đụng bảng hay dòng có sẵn: không backfill, không preflight. Khoá: chỉ `CREATE TABLE` và FK
  tới `User` (khoá ngắn).
- Ảnh hưởng API: **chưa có route nào** đọc hay ghi các bảng này (M7.4c3), `openapi.json` không đổi.
  Hai luồng có sẵn đổi hành vi: file xuất dữ liệu có thêm mục `aiChat`; job ẩn danh tài khoản xoá cứng
  mọi dòng `Ai*` của tài khoản trong cùng transaction.
- Rollback: forward-only. App cũ không biết các bảng mới. Bỏ bảng chỉ bằng migration mới, sau khi đã
  xuất hoặc xoá dữ liệu chat theo yêu cầu của người học.
- Kiểm (07/12, DB disposable): dựng từ rỗng lên head; áp lên DB đã ở migration trước đó;
  `prisma migrate diff --from-url … --to-schema-datamodel` không khác biệt; `ai-chat-data.e2e-spec.ts`.

## 41. Chat AI — kill switch `AiRuntimeState` (M7.4c3, ADR-010 §5)

Migration `20261207120000_ai_runtime_state`, chỉ thêm:

- Bảng `AiRuntimeState(id, enabled, reason, blockedUntil, updatedById, updatedAt)` (chat-spec §5, §8).
  **Tối đa một dòng**: `id` mặc định `1` và CHECK viết tay `AiRuntimeState_single_row_check`
  (`id = 1`) cùng khoá chính chặn dòng thứ hai. CHECK `reason` tối đa 500 ký tự.
- Migration **không** chèn dòng nào. Không có dòng nghĩa là trạng thái mặc định: `enabled = true`,
  không bị tạm dừng. Dòng được tạo ở lần đầu admin gọi `PUT /api/v1/admin/ai/runtime` (upsert `id = 1`).
  Chat vẫn chỉ chạy khi `AI_CHAT_ENABLED=true` và tài khoản được cấp quyền (chat-spec §1).
- FK `updatedById` → `User`, `ON DELETE RESTRICT` (dòng `User` không bị xoá cứng theo ADR-001); `NULL`
  khi gateway tự tắt (`misconfigured`, chat-spec §5).
- Đây là trạng thái hệ thống, không phải dữ liệu người học: `EXPORT_COVERAGE` xếp vào `excluded`, job ẩn
  danh tài khoản không đụng tới.
- Không đụng bảng hay dòng có sẵn: không backfill, không preflight. Khoá: `CREATE TABLE` và một FK tới
  `User` (khoá ngắn).
- Ảnh hưởng API: các route mới ở `docs/api/api.md` mục A.14 (`/ai/status`, lịch sử, phản hồi, công tắc
  giảng viên, `/admin/users/:id/ai-access`, `/admin/ai/runtime`, `/admin/ai/feedback`); `openapi.json` và
  hai file type sinh của frontend, mobile đổi theo. Biến môi trường mới của backend: `AI_CHAT_ENABLED`
  (mặc định `false`), `AI_DAILY_TURNS` (mặc định 10), `AI_PROJECT_DAILY_CAP`, `AI_PROJECT_PER_MINUTE_CAP`,
  `AI_RAG_URL`, `AI_RAG_SHARED_SECRET` (ADR-010 §7); thiếu cả sáu thì app vẫn khởi động và chat tắt.
- Rollback: forward-only. App cũ không biết bảng mới. Tắt chat không cần rollback: đặt
  `AI_CHAT_ENABLED=false` rồi khởi động lại, hoặc `PUT /admin/ai/runtime` với `enabled: false`.
- Kiểm (07/12, DB disposable): dựng từ rỗng lên head bằng `prisma migrate deploy`;
  `ai-gateway.e2e-spec.ts` ghi và đọc bảng qua Prisma Client và chứng minh dòng `id = 2` bị từ chối.

## 42. Chat AI — `AiConversation.scenario` và `AiTurn.ragCalledAt` (M7.4c4, Q397)

Migration `20261207150000_ai_scenario_and_rag_marker`, chỉ thêm hai cột nullable:

- `AiConversation.scenario` (`TEXT NULL`): yêu cầu nhập vai người học gõ ở lượt mở hội thoại, lưu
  nguyên văn (Q397). CHECK viết tay `AiConversation_scenario_length_check` (`NULL` hoặc 1–200 ký tự,
  đếm bằng `char_length`) và `AiConversation_scenario_roleplay_only_check` (`NULL` trừ khi
  `kind = 'roleplay'`).
- `AiTurn.ragCalledAt` (`TIMESTAMP(3) NULL`): backend ghi ngay trước khi gọi `rag-api`; lần quét lượt
  `reserved` quá 2 phút chỉ hoàn lượt có cột này `NULL`, lượt còn lại được chốt `answered`
  (chat-spec §4).
- Không backfill, không preflight: dòng cũ giữ `NULL` ở cả hai cột và thoả cả hai CHECK. Hội thoại
  nhập vai tạo trước migration không có `scenario`, các lượt sau của chúng không gửi `scenario` như
  trước. Khoá: hai `ALTER TABLE … ADD COLUMN` không có default và hai `ADD CONSTRAINT … CHECK` (quét
  bảng `AiConversation` một lần; bảng chỉ có dữ liệu của tài khoản thử).
- Dữ liệu người học: `scenario` có trong mục `aiChat` của file xuất dữ liệu; bị xoá cùng hội thoại
  và khi ẩn danh tài khoản (các câu `DELETE` có sẵn xoá cả dòng). `ragCalledAt` là mốc kỹ thuật,
  `EXPORT_COVERAGE` xếp vào `excluded`.
- Ảnh hưởng API: không route nào trả `scenario`. `openapi.json` **có đổi** trong cùng task, không do
  migration này: `AiChatAnswer.nextActions` (schema `AiChatNextActionDto`, `AiChatNextActionTargetDto`; kèm
  `backend-generated-types.ts` của frontend và mobile). `GET /ai/status` và hai
  route `DELETE /ai/conversations…` đổi hành vi không liên quan schema (`docs/api/api.md` A.14, A.3b).
  Job mới `ai.purge-quota-ledger` (worker, hằng ngày 03:47) chốt lượt `reserved` quá 2 phút của mọi
  người học, rồi xoá `AiTurn` không còn `reserved` có
  `reservedAt` quá 30 ngày và `AiUsageDay` có `day` quá 30 ngày, mỗi lô 1.000 dòng; queue được tạo
  idempotent lúc khởi động như các queue khác, không cần migration.
- Rollback: forward-only. App cũ không đọc hai cột mới; khi chạy app cũ trên schema mới, lượt nhập
  vai không lưu `scenario` và lần quét hoàn lượt theo luật cũ.
- Kiểm (07/12, DB disposable `hsk_m74c4_e2e_test`): dựng từ rỗng lên head bằng
  `prisma migrate deploy` (`prepare-e2e-database.ts`); `ai-chat-data.e2e-spec.ts` (ba trường hợp
  CHECK, export, xoá, ẩn danh, job dọn), `ai-chat.e2e-spec.ts` (lưu và gửi lại `scenario`, mốc
  `ragCalledAt`); `prisma migrate diff --from-url … --to-schema-datamodel` không khác biệt. Chưa thử
  áp lên DB đã có dữ liệu ở migration trước đó.

## 43. Video YouTube — `Video`, `VideoSubtitleLine`, `VideoWord` (M3.8a Pha A1)

Hai migration, chỉ thêm:

- `20261210100000_content_entity_type_video`: đúng một câu `ALTER TYPE "ContentEntityType" ADD VALUE 'video'`
  (cùng lý do §32). Tách riêng vì migration sau dùng giá trị `'video'` trong CHECK.
- `20261210100100_video_schema`:
  - Bảng `Video` theo khuôn `Story`: `levelId` FK `Level` `ON DELETE RESTRICT` (HSK 7–9 là một Level
    `HSK7_9`), `youtubeVideoId` (chỉ lưu id, không gọi YouTube), `title`, `channel?`, `description?`,
    `orderIndex`, `status`, ba FK `createdById`/`updatedById`/`publishedById` tới `User`
    `ON DELETE SET NULL`, `publishedAt`, `deletedAt`.
  - `VideoSubtitleLine` (`lineIndex`, `startMs`, `endMs` mili giây kiểu `INTEGER`, `hanzi`, `pinyin?`,
    `meaningVi?`) và `VideoWord` (`hanzi`, `wordId?` FK `Word` `RESTRICT` — `Word` chỉ xoá mềm, và SET NULL sẽ phạm CHECK
    `levelId` chỉ khi có `wordId` —, `levelId?` FK `Level` SET NULL,
    `occurrences`, `orderIndex`); cả hai cascade theo `Video`.
  - CHECK viết tay: `Video_youtubeVideoId_check` (`^[A-Za-z0-9_-]{11}$`), độ dài `title` 1–200,
    `channel` 1–120, `description` ≤2 000, `orderIndex` 1–1 000 000, `Video_publishedAt_check`,
    `Video_archive_state_check` (như LessonExercise); `VideoSubtitleLine_time_check`
    (`startMs >= 0 AND endMs > startMs`), `lineIndex > 0`, `hanzi` không rỗng; `VideoWord` có
    `orderIndex > 0`, `occurrences > 0`, `hanzi` không rỗng, `levelId` chỉ khi có `wordId`;
    `ContentRevision_video_hash_check` (revision `video` phải có `contentHash`). Không chồng lấn giữa
    các dòng phụ đề được kiểm ở ứng dụng (không dùng exclusion constraint vì cần `btree_gist`).
  - Unique: `(videoId, lineIndex)`, `(videoId, hanzi)`, `(videoId, orderIndex)`.
- `EXPORT_COVERAGE.excluded` có thêm `Video` (nội dung biên tập, không phải dữ liệu cá nhân).
- Không đụng bảng hay dòng có sẵn: không backfill, không preflight. CHECK trên `ContentRevision` quét bảng
  một lần; mọi dòng cũ có `entityType` khác `'video'` nên thoả. Khoá: `CREATE TABLE`, FK tới `Level`,
  `User`, `Word` (khoá ngắn) và `ADD CONSTRAINT` trên `ContentRevision`.
- Ảnh hưởng API (Pha A1): hai route chỉ đọc `POST /admin/cms/videos/subtitles/parse|preview`
  (`docs/api/api.md` A.8c); chưa route nào ghi các bảng mới (Pha A2). `openapi.json` và hai file type sinh
  của frontend, mobile đổi theo.
- Rollback: forward-only. App cũ không biết bảng mới. Giá trị enum `video` để lại vô hại; bỏ bảng chỉ bằng
  migration mới.
- Kiểm (10/12, DB disposable): `prisma migrate diff --from-migrations … --to-schema-datamodel` không khác
  biệt (shadow `hsk_m38a_shadow_test`); `hsk_m38a_e2e_test` dựng từ rỗng lên head bằng `prisma migrate
  deploy`, `cms-video-subtitles.e2e-spec.ts` chứng minh các CHECK `Video_youtubeVideoId_check`,
  `VideoSubtitleLine_time_check`, `VideoWord_level_requires_word_check`, `ContentRevision_video_hash_check`
  và FK `VideoWord_wordId_fkey` chặn xoá cứng `Word` đang gắn. Chưa thử áp lên DB đã có dữ liệu ở migration
  trước đó.
- Vận hành (M3.8a A2): tách từ video chạy trong một transaction (để `SET LOCAL` có hiệu lực cho mọi truy vấn) với
  `SET LOCAL plan_cache_mode = force_custom_plan`. Sau 5 lần thực thi, PostgreSQL có thể dùng generic plan
  cho `"hanzi" = ANY($1)`; plan đó không băm được mảng tham số (khoảng 210 ms thay vì 20 ms cho 10 000
  chuỗi, và tới khoảng 16 s khi `Word` chưa có thống kê). Đo trên 121 857 `Word`, DB vừa seed: `preview` 400 dòng,
  33 lượt, p95 từ 17 012 ms xuống 205 ms (max 262 ms). Không thêm index; không cần đổi cấu hình server.
- Vận hành (M3.8a A3), **khuyến nghị, không phải code**: sau khi nạp dữ liệu hàng loạt trên môi trường mới
  (`npm run seed:dictionary`, import từ điển, import giáo trình), chạy ngay
  `psql "$DATABASE_URL" -c 'ANALYZE "Word"; ANALYZE "WordMeaning"; ANALYZE "WordLevel";'` thay vì chờ autoanalyze.
  Khi `Word` chưa có thống kê, planner ước tập Word công khai là 1 dòng (thực tế 120 540) và một phép join
  thường tốn 19 s (241 triệu dòng bị lọc; plan ở `~/hsk-evidence/m38a-a/a3/plans/old-join-fresh-seed.txt`).
  Chi tiết video người học đã tra `Word` theo khoá chính (`LATERAL`) nên không phụ thuộc việc này.

## 44. Mọi bài thuộc một unit — `Lesson.courseUnitId` NOT NULL (ADR-009 C4, GĐ5 M2.12d)

Migration `20261211120000_course_contract`, chạy **sau** `npm run content:course:backfill` (§34).

- Nội dung:
  - **Preflight trong migration** dừng với thông báo đọc được khi còn bài chưa có unit
    (`C4 preflight: N lesson(s) without a course unit; run npm run content:course:backfill first`),
    khi Level của bài khác Level của unit, hoặc khi có unit trái luật "unit khoá topic có Level,
    unit khoá khác không có". Dừng thì cả migration rollback, cột vẫn nullable.
  - Hàm `lesson_pending_course_unit()` (trả `NULL`) làm default của cột, Prisma ghi là
    `@default(dbgenerated("lesson_pending_course_unit()"))`: code và seed tạo bài chỉ với `levelId`
    (`POST /admin/cms/lessons`, `seed:learning`, importer pilot, fixture) không phải truyền unit.
  - Trigger `Lesson_assign_topic_unit` (BEFORE INSERT): bài có `levelId` mà chưa có unit được gán
    unit `HSK3_TOPIC` của Level đó, đúng luật backfill C2. Chưa có khoá `HSK3_TOPIC` thì tạo
    (published, `orderIndex` 1 hoặc cuối danh sách); chưa có unit của Level thì tạo (status theo
    Level, `orderIndex` = `Level.orderIndex`, bị chiếm thì xếp cuối). Việc tạo chạy sau
    `pg_advisory_xact_lock` và **đọc lại unit sau khi có khoá** (GĐ5-CLOSE F4), nên hai bài đầu của
    cùng một Level thêm cùng lúc chỉ tạo một unit. `HSK3_TOPIC` đã archive → trigger báo
    `check_violation` mang tên `Lesson_topic_course_live` (F9; CMS trả `409
    LESSON_TOPIC_COURSE_ARCHIVED`), không còn rơi xuống lỗi `NOT NULL` trần.
  - Index một phần `Course_one_topic_key` (`kind` khi `kind = 'topic' AND "deletedAt" IS NULL`):
    tối đa một khoá `topic` đang dùng (F5; CMS trả `400 COURSE_TOPIC_EXISTS`). Preflight dừng khi
    có hơn một khoá như vậy (`C4 preflight: N live topic course(s), at most 1 allowed; …`): archive
    khoá thừa rồi chạy lại. Prisma 5 không biểu diễn được predicate, index chỉ nằm trong SQL và
    được ghi chú cạnh model `Course`; `migrate diff` vẫn rỗng.
  - Constraint trigger `Lesson_level_matches_unit` (DEFERRABLE INITIALLY IMMEDIATE): `Lesson.levelId`
    luôn bằng `CourseUnit.levelId` của unit. Cùng với `CourseUnit_level_matches_kind` (unit khoá
    `topic` có Level, khoá khác không; unit đã có bài không đổi Level) và `Course_kind_matches_units`
    (đổi `kind` phải giữ luật unit), DB đảm bảo "bài của khoá topic có `levelId`" (ADR-009 §7 C4).
    Lỗi là `check_violation` (`23514`) mang tên constraint ở trên; CMS đã chặn trước bằng
    `COURSE_UNIT_LEVEL_REQUIRED`, `COURSE_UNIT_LEVEL_NOT_ALLOWED`, `COURSE_UNIT_HAS_LESSONS`.
  - `ALTER COLUMN "courseUnitId" SET NOT NULL`. `Lesson_level_or_unit_check` (§35) giữ nguyên, giờ
    luôn đúng.
- Preflight trước khi chạy trên DB có dữ liệu (chỉ đọc; số dùng ở GĐ5 Pha 0 trên DB `_verify` có
  giáo trình cấp 1–5: sau backfill cả bốn dòng đều `0`):

  ```sql
  SELECT count(*) FROM "Lesson" WHERE "courseUnitId" IS NULL;
  SELECT count(*) FROM "Lesson" l JOIN "CourseUnit" u ON u.id = l."courseUnitId"
   WHERE l."levelId" IS DISTINCT FROM u."levelId";
  SELECT count(*) FROM "CourseUnit" u JOIN "Course" c ON c.id = u."courseId"
   WHERE (c.kind = 'topic') <> (u."levelId" IS NOT NULL);
  SELECT count(*) FROM "Lesson" l JOIN "CourseUnit" u ON u.id = l."courseUnitId"
    JOIN "Course" c ON c.id = u."courseId" WHERE c.kind = 'topic' AND l."levelId" IS NULL;
  SELECT count(*) FROM "Course" WHERE kind = 'topic' AND "deletedAt" IS NULL;
  ```

  Dòng 1 khác 0 → chạy `npm run content:course:backfill` rồi đếm lại. Dòng 2–4 khác 0 → dừng, sửa
  dữ liệu bằng forward-fix (đổi unit hoặc archive bài), không xoá dòng. Dòng 5 lớn hơn 1 → archive
  khoá topic thừa (đã chuyển bài sang `HSK3_TOPIC`), không xoá dòng; **không bao giờ archive
  `HSK3_TOPIC`**: bài chỉ có `levelId` cần khoá này (F9), và CMS cũng từ chối (`400
  COURSE_TOPIC_REQUIRED`, R10).

  Nếu migration đã chạy và dừng ở preflight (`P3018` kèm thông báo `C4 preflight: …`), Prisma ghi nó
  là failed và từ chối deploy tiếp: sửa dữ liệu như trên, đếm lại tới khi dòng 1–4 ra `0` và dòng 5
  ra tối đa `1` (khoá còn lại là `HSK3_TOPIC`, chưa archive), rồi
  `npm run migrate:resolve:rolled-back:production -- --target-migration 20261211120000_course_contract`
  và `npm run migrate:deploy:production` (GĐ5-CLOSE F14, như các mục preflight khác).
- Rủi ro:
  - `SET NOT NULL` quét bảng `Lesson` và giữ khoá `ACCESS EXCLUSIVE` trong lúc quét; bảng nhỏ (hàng
    trăm bài) nên ngắn. Chạy ngoài giờ nạp nội dung.
  - Trigger thêm vài truy vấn nhỏ cho mỗi `INSERT` bài chỉ có `levelId`; luồng nạp giáo trình đi
    qua route unit nên không chạm nhánh tạo khoá/unit.
  - Hai lệnh tạo bài đồng thời cho một Level chưa có unit (F4): trigger chỉ tạo unit sau
    `pg_advisory_xact_lock(hashtext('lesson_assign_topic_unit'))`, một khoá chung cho mọi Level, giữ
    tới hết transaction. Lệnh sau chờ khoá; khi lệnh trước commit, nó **đọc lại** unit `HSK3_TOPIC`
    của Level (mức cô lập `READ COMMITTED` mặc định: câu đọc trong trigger thấy dữ liệu vừa commit)
    và dùng unit đó, nên chỉ có một unit. `ON CONFLICT DO NOTHING` trên `(courseId, orderIndex)` chỉ
    còn là lưới an toàn khi unit được tạo ngoài trigger (CMS) cùng lúc. Chạy migration hay nạp bài
    trong transaction `REPEATABLE READ`/`SERIALIZABLE` thì câu đọc lại không thấy unit mới: không
    làm vậy. Đổi lại, các lệnh tạo bài đầu tiên của các Level khác nhau cũng xếp hàng qua khoá này
    (vài mili giây mỗi lệnh).
- Ứng dụng: `content:course:backfill` sau C4 chỉ còn tạo unit cho Level chưa có bài và enrollment;
  bước "chạy lại backfill sau mỗi lần nạp qua `POST /admin/cms/lessons`" (content-pipeline §3
  bước 7) không còn cần cho unit. Trang chủ khoá topic chọn bài theo unit của khoá (api.md).
- Rollback: forward-only. Bỏ NOT NULL bằng một migration mới chỉ khi có lý do; không xoá trigger
  khi còn code tạo bài chỉ với `levelId`. Ứng dụng bản trước C4 vẫn chạy được trên schema này
  (nó luôn ghi `courseUnitId` hoặc để trigger gán).
- Kiểm sau chạy: `SELECT is_nullable FROM information_schema.columns WHERE table_name = 'Lesson'
  AND column_name = 'courseUnitId'` ra `NO`; bốn câu preflight đầu ra `0`, câu thứ năm ra tối đa `1`.
- Kiểm tự động: `npm run test:db:course`:
  - DB mới: chạy hết migration, không lệch schema, rồi `test/database/course-contract.integration.sql`;
  - DB nâng cấp: dừng trước C4 để chạy suite C1, C3b-1 và backfill, rồi chạy C4 và suite C4 trên dữ
    liệu đã backfill;
  - DB thứ ba: còn bài chưa có unit thì C4 dừng đúng thông báo preflight và cột vẫn nullable.

## 45. Nhắc học qua email — `StudyReminderDispatch` (M2.B7, Q462–Q463)

Migration `20261211150000_study_reminder_dispatch` (chỉ thêm): enum `StudyReminderChannel` (`email`;
push thêm ở M7.3 bằng `ALTER TYPE … ADD VALUE`), bảng `StudyReminderDispatch(id, userId, localDate
DATE, channel, createdAt, sentAt?)`, unique `(userId, localDate, channel)`, index `localDate`, FK
`userId` → `User` `ON DELETE CASCADE`.

- Mục đích: mỗi người tối đa một email nhắc học cho mỗi ngày địa phương. Job
  `mail.study-reminders` (worker, pg-boss cron `*/5 * * * *`, queue policy `singleton`, không retry)
  chọn người cần nhắc bằng `findDueReminders` (`backend/src/modules/reminders/study-reminder.reader.ts`),
  giữ chỗ bằng `INSERT … ON CONFLICT DO NOTHING` rồi mới gửi; lỗi gửi `retryable` thì xoá dòng để
  lượt 5 phút sau thử lại (vẫn trong cửa sổ 60 phút), lỗi khác giữ dòng với `sentAt` null (không gửi
  lại). Mỗi lượt xoá dòng có `localDate` cũ hơn 35 ngày.
- Luật chọn (Q463): goal đang dùng bật nhắc và có giờ; tài khoản `active`, chưa xoá, email đã xác
  minh; giờ địa phương theo `UserProfile.timezone` (zone PostgreSQL không biết thì dùng
  `Asia/Ho_Chi_Minh`) từ giờ hẹn tới trước giờ hẹn + 60 phút (gần nửa đêm tính cả ngày hôm trước);
  ngày đó chưa có `LearningEvent` `lesson_completed`/`topic_completed`/`exercise_submitted` (Q13);
  chưa có dòng dispatch cùng ngày và kênh. Không dùng consent marketing.
- Rủi ro: bảng mới, rỗng; không khoá bảng đang dùng. Câu chọn quét `UserGoal` đang bật nhắc và
  join `pg_timezone_names` một lần mỗi lượt (CTE `MATERIALIZED`); mỗi lượt tối đa 25 trang × 200
  người, phần dư sang lượt sau.
- Dữ liệu cá nhân: `userId` và ngày nhận nhắc, không có email hay nội dung thư. Job tự xoá dòng có
  `localDate` cũ hơn 35 ngày (`DISPATCH_RETENTION_DAYS` trong `send-study-reminders.job.ts`). Ẩn danh
  tài khoản **không** xoá các dòng này: chúng còn tới lượt xoá theo lịch, chỉ gắn với `userId` (GĐ5-CLOSE
  F13); chỉ xoá cứng `User` mới cascade (`docs/legal/data-inventory.md`). Log của job chỉ ghi `userId`,
  không ghi email. Link "Tắt nhắc nhở" mở Hồ sơ `#nhac-hoc` (F3); job đọc lại giờ cho mỗi trang và kiểm
  lại người học ngay trước mỗi lần gửi (F12).
- Rollback: forward-only. Tắt gửi bằng cách gỡ `SendStudyRemindersJob` khỏi `WorkerModule` ở bản
  sau (bảng giữ nguyên); không drop bảng khi còn bản app đọc nó.
- Kiểm sau chạy: `SELECT count(*) FROM "StudyReminderDispatch"` chạy được; `\d "StudyReminderDispatch"`
  có unique `(userId, localDate, channel)`.
- Kiểm tự động: `test/study-reminders.e2e-spec.ts` (mailer giả, không gửi email thật) và
  `src/modules/reminders/study-reminder.mail.spec.ts`.

## 46. Đăng nhập Google/Facebook — `AuthIdentity`, `OAuthLoginState` (M2.1e, Q448–Q452)

Migration `20261211170000_oauth_identity` (chỉ thêm): enum `AuthProvider` (`google`, `facebook`);
bảng `AuthIdentity(id, userId, provider, subject VARCHAR(255), providerVerifiedEmail, createdAt,
lastUsedAt)` với unique `(provider, subject)` và `(userId, provider)`, FK `userId` → `User` `ON DELETE
CASCADE`; bảng `OAuthLoginState(…)` với unique `stateHash`, `handoffHash`, index `expiresAt` và
`handoffExpiresAt` (GĐ5-CLOSE R4; không có cột "mã trao tay đã dùng": exchange xoá hàng, R6), CHECK
`intent IN ('signin','signup')`, `client IN ('web','mobile')`, FK `userId` (nullable) cascade.

- Mục đích: định danh theo `sub` của nhà cung cấp, không theo email (Q449); lượt đăng nhập dùng một
  lần, sống 10 phút, chỉ lưu băm của state, binding và mã trao tay (`docs/auth/social-sign-in.md`).
- Rủi ro: hai bảng mới, rỗng; không đổi `User`. Mỗi lần `authorize` hoặc `exchange` xoá tối đa 500
  dòng `OAuthLoginState` hết hạn quá một ngày, và mọi dòng có mã trao tay quá 60 giây (cùng danh tính
  nhà cung cấp luồng mobile giữ trên đó, R4).
- Dữ liệu cá nhân: `AuthIdentity` xuất trong bản xuất dữ liệu (nhà cung cấp và mốc thời gian, không
  xuất `subject`); `OAuthLoginState` loại khỏi bản xuất (kỹ thuật, chứa băm bí mật). Ẩn danh hoá xoá
  cả hai bảng của tài khoản. Đặt lại mật khẩu xoá danh tính có `providerVerifiedEmail = false`.
- Rollback: forward-only. Tắt tính năng bằng cách bỏ biến `GOOGLE_OAUTH_*`/`FACEBOOK_APP_*` (nút
  về "Tính năng sắp ra mắt."); không drop bảng.
- Kiểm sau chạy: `\d "AuthIdentity"` có hai unique; `SELECT count(*) FROM "OAuthLoginState"` chạy được.
- Kiểm tự động: `test/oauth-sign-in.e2e-spec.ts` (nhà cung cấp giả trên 127.0.0.1, không gọi
  Google/Facebook thật), `src/modules/auth/oauth/google-id-token.spec.ts`.

## 47. Bài nghe chép chính tả — `ExerciseType.dictation` (M3.7)

### 47.1. Migration `20261211090000_exercise_type_dictation`

```sql
ALTER TYPE "ExerciseType" ADD VALUE 'dictation';
```

- Chỉ một câu, như mục 32: giá trị enum mới không được dùng trong cùng transaction, nên CHECK và
  trigger nhắc `'dictation'` nằm ở migration sau.

### 47.2. Migration `20261211090100_dictation_audio_scope`

- Thay CHECK `LessonExercise_media_type_scope_check` thành
  `"mediaId" IS NULL OR type IN ('listening_choice', 'dictation')`.
- `CREATE OR REPLACE FUNCTION hsk_check_lesson_exercise_publish_readiness()`: thân hàm giữ nguyên
  bản của `20260811120000_exercise_authoring_import_validation_v1`, chỉ đổi
  `NEW.type = 'listening_choice'` thành `NEW.type IN ('listening_choice', 'dictation')`, nên
  `dictation` chỉ publish được khi có Media `audio` `ready`, chưa xoá, URL hợp lệ. Trigger
  `LessonExercise_publish_readiness` không đổi.
- Khoá: `DROP/ADD CONSTRAINT` kiểm lại toàn bảng `LessonExercise` dưới khoá `ACCESS EXCLUSIVE`
  ngắn (bảng nhỏ, mọi hàng hiện có đều thoả điều kiện mới vì điều kiện chỉ nới ra).
- Impact API: enum `type` trong OpenAPI có thêm `dictation`; attempt nhận `{ text }`;
  `correctAnswer` có thêm dạng dictation; attempt có thêm `toneMismatch?` (api.md A.7, A.9, A.11).
- Rollback/forward-fix: không `DROP VALUE` được. Trước khi rollback ứng dụng về bản không biết
  `dictation`, archive mọi bài `dictation` (route learner vẫn an toàn vì lọc theo danh sách loại
  publishable; CMS đọc enum lạ sẽ lỗi). CHECK và hàm trigger nới ra không cần đảo; muốn thu hẹp
  lại thì migration forward-fix sau khi đã archive.
- Kiểm (11/12/2026): `test/database/exercise-authoring-integrity.integration.sql` khẳng định
  `dictation` là giá trị cuối của enum, bài `dictation` có audio ready publish được, không audio
  hoặc audio `pending` thì bị từ chối, và `fill_blank` vẫn không nhận `mediaId`. Đã chạy
  `test:db:exercise-integrity`, `test:db:p0`, `test:db:activity-integrity` trên DB disposable ở
  hai đường: (1) dựng mới đủ migration; (2) DB ở migration trước rồi `migrate deploy` chỉ áp hai
  migration này. Cả sáu lượt exit 0.

## 48. App đang nhắc học — `UserProfile.reminderDeviceSeenAt` (M7.3, Q484–Q485)

Migration `20261213090000_user_profile_reminder_device` (chỉ thêm): cột
`"UserProfile"."reminderDeviceSeenAt" TIMESTAMP(3) NULL`, không default, không index.

- Mục đích: app mobile tự đặt lịch nhắc học bằng thông báo cục bộ (Q484) và báo server bằng
  `PUT /users/me/reminder-device { active }`: `true` ghi giờ server, `false` ghi `NULL`. Job email
  `mail.study-reminders` (§45) bỏ qua người có mốc trong `APP_REMINDER_DAYS` = 8 ngày gần nhất
  (`backend/src/modules/reminders/study-reminder.reader.ts`): app đặt 9 lịch (`REMINDER_DAYS`), để
  lịch cuối cùng trên máy luôn muộn hơn mốc + 8 ngày, không có ngày nào thiếu cả hai (ngày chồng nhau
  có thể nhận cả thông báo lẫn email). Gỡ app, thu hồi quyền hay tắt nhắc thì app thôi báo (hoặc gửi
  `false`), email chạy lại sau tối đa 8 ngày (Q485). Đặt ở `UserProfile` chứ không ở `UserGoal` để giữ khi người học đổi mục tiêu.
- Giới hạn đã biết: mốc là một giá trị cho mỗi tài khoản, máy nào báo sau thắng. Máy không có quyền
  thông báo hoặc vừa đăng xuất sẽ gửi `false`, làm email chạy lại dù máy khác vẫn đang nhắc (có thể
  nhận trùng, không mất nhắc).
- Rủi ro: thêm một cột nullable, Postgres chỉ sửa catalog; không khoá bảng lâu. Câu chọn của job đã
  join `UserProfile`, chỉ thêm một điều kiện.
- Dữ liệu cá nhân: một mốc thời gian, không có mã thiết bị, token push hay tên máy. Nằm trong bản
  xuất dữ liệu (`profile.reminderDeviceSeenAt`); ẩn danh tài khoản đặt về `NULL` (ADR-001).
- Rollback: forward-only. Tắt bằng cách bỏ điều kiện khỏi `findDueReminders` ở bản sau (email chạy
  lại cho mọi người bật nhắc); không drop cột khi còn bản app gọi route.
- Kiểm sau chạy: `\d "UserProfile"` có cột `reminderDeviceSeenAt`.
- Kiểm tự động: `test/user-profile.e2e-spec.ts` (route), `test/study-reminders.e2e-spec.ts` `[R8]`,
  `test/account-deletion.e2e-spec.ts` P7, `test/data-export.e2e-spec.ts` P3.

## 49. Duyệt lô nghĩa qua admin — `ImportJob.reviewedById`/`reviewedAt`, `ImportJobStatus.rolled_back` (M1.2a, Q460)

Migration `20261212090000_import_job_meaning_batch_review`:

```sql
ALTER TYPE "ImportJobStatus" ADD VALUE 'rolled_back';
ALTER TABLE "ImportJob" ADD COLUMN "reviewedById" INTEGER, ADD COLUMN "reviewedAt" TIMESTAMP(3);
CREATE INDEX "ImportJob_reviewedById_idx" ON "ImportJob"("reviewedById");
-- FK ImportJob_reviewedById_fkey → User(id) ON DELETE SET NULL ON UPDATE CASCADE
```

- Additive thuần: một giá trị enum (không dùng trong cùng transaction), hai cột nullable, một index, một FK.
  Không backfill, không preflight; mọi `ImportJob` cũ có hai cột mới `NULL`.
- Khoá: `ALTER TYPE` khoá ngắn kiểu enum; `ADD COLUMN` nullable không rewrite bảng; FK quét `ImportJob`
  (vài dòng import bài tập).
- Ảnh hưởng API: route mới `admin/cms/meaning-batches*` (`docs/api/api.md` A.8g); route cũ không đổi.
- Rollback: forward-only. App cũ không đọc hai cột mới; giá trị enum `rolled_back` để lại vô hại.

## 50. Hẹn giờ xuất bản — `ScheduledPublish`, `ScheduledPublishStatus` (M5.4)

Migration `20261212100000_scheduled_publish`:

```sql
CREATE TYPE "ScheduledPublishStatus" AS ENUM ('pending', 'done', 'failed', 'cancelled');
CREATE TABLE "ScheduledPublish" (id SERIAL PK, "entityType" "ContentEntityType", "entityId" INT,
  "revisionId" INT NULL, "expectedUpdatedAt" TIMESTAMP(3) NULL, "publishAt" TIMESTAMP(3),
  status DEFAULT 'pending', "requestedById" INT, "lastError" JSONB NULL, attempts INT DEFAULT 0, "completedAt", "cancelledAt",
  "createdAt", "updatedAt");
CREATE INDEX "ScheduledPublish_status_publishAt_idx" ON "ScheduledPublish"(status, "publishAt");
CREATE INDEX "ScheduledPublish_entityType_entityId_createdAt_idx" ...;
CREATE INDEX "ScheduledPublish_requestedById_idx" ...;
CREATE UNIQUE INDEX "ScheduledPublish_one_pending_per_entity_key"
  ON "ScheduledPublish"("entityType", "entityId") WHERE status = 'pending';  -- SQL-only
-- FK ScheduledPublish_requestedById_fkey → User(id) ON DELETE RESTRICT ON UPDATE RESTRICT (khuôn AuditLog actor)
```

- Additive thuần: một enum mới, một bảng mới rỗng. Không backfill, không preflight, không đụng bảng cũ.
- Khoá: chỉ trên bảng mới; FK tới `User` lấy khoá ngắn `SHARE ROW EXCLUSIVE` trên `User` lúc tạo
  constraint (bảng mới rỗng nên không quét).
- Partial unique chỉ khai báo trong SQL (Prisma không biểu diễn được), ghi chú ở `schema.prisma`.
- Job: queue pg-boss `cms.scheduled-publish` (policy `short`) và `cms.scheduled-publish-sweep` (cron mỗi
  phút) tạo idempotent lúc API/worker khởi động như các queue khác; không đổi schema `pgboss`.
- Ảnh hưởng API: route mới `admin/cms/scheduled-publishes*` (`docs/api/api.md` A.8h); route cũ không đổi.
- Rollback: forward-only. App cũ không đọc bảng mới; job còn trong queue khi chạy app cũ không có
  handler nên chờ tới khi hết hạn, không publish gì.

## 51. Nhập câu hỏi — `Question.sourceKey` (M5.4, Q99/Q114)

Migration `20261212110000_question_source_key`:

```sql
ALTER TABLE "Question" ADD COLUMN "sourceKey" TEXT;
ALTER TABLE "Question" ADD CONSTRAINT "Question_sourceKey_check" CHECK ("sourceKey" IS NULL OR (
  "dataSourceId" IS NOT NULL AND char_length("sourceKey") BETWEEN 1 AND 128
  AND "sourceKey" = btrim("sourceKey") AND "sourceKey" !~ '[[:space:]]'));  -- như LessonExercise_sourceKey_check
CREATE UNIQUE INDEX "Question_dataSourceId_sourceKey_key" ON "Question"("dataSourceId", "sourceKey");
```

- Additive thuần: một cột nullable, một CHECK, một unique index. Không backfill, không preflight: câu cũ có
  `sourceKey` NULL, Postgres coi NULL khác nhau nên unique không đụng dữ liệu cũ và CHECK đúng ngay.
- Khoá: `ADD COLUMN` nullable không rewrite bảng; `ADD CONSTRAINT CHECK` và `CREATE UNIQUE INDEX` quét
  `Question` (ngân hàng câu cỡ nghìn dòng) dưới khoá ghi ngắn.
- Ảnh hưởng API: route mới `admin/cms/question-imports*` (`docs/api/api.md` A.8i); route cũ không đổi,
  `sourceKey` không có trong response câu hỏi hiện có.
- Rollback: forward-only. App cũ không đọc cột mới.

## 52. Tắt nhắc học một chạm — `StudyReminderDispatch.optOutTokenHash` (M5.8, Q480)

Migration `20261212120000_reminder_opt_out_token`:

```sql
ALTER TABLE "StudyReminderDispatch" ADD COLUMN "optOutTokenHash" TEXT;
CREATE UNIQUE INDEX "StudyReminderDispatch_optOutTokenHash_key" ON "StudyReminderDispatch"("optOutTokenHash");
```

- Additive thuần: một cột nullable, một unique index. Không backfill: dòng cũ NULL, email đã gửi giữ link
  Hồ sơ cũ. Chỉ lưu sha256 hex của token (32 byte ngẫu nhiên, base64url); token thô chỉ nằm trong email.
- Hạn token 30 ngày tính từ `createdAt`; dòng dispatch giữ 35 ngày (`DISPATCH_RETENTION_DAYS`) nên hash
  bị xoá sau khi token đã hết hạn. Mail lỗi tạm thời xoá dòng thì token chết theo (mail chưa đi).
- Xuất dữ liệu (`data-export.job.ts`) chọn cột tường minh nên không xuất hash.
- Khoá: `ADD COLUMN` nullable không rewrite bảng; `CREATE UNIQUE INDEX` quét bảng nhỏ (≤ 35 ngày dòng).
- Ảnh hưởng API: route công khai mới `POST /api/v1/reminders/opt-out` (`docs/api/api.md`); route cũ không đổi.
- Rollback: forward-only. App cũ không đọc cột mới.

## 53. Bộ thủ — `Radical`, `Character.radicalId` (M3.4d, Q492–Q494)

Migration `20261214120000_hanzi_radicals` (chỉ thêm): bảng `Radical` rỗng, cột `Character.radicalId` nullable có FK
`ON DELETE SET NULL`, và một hàng `DataSource` `UNIHAN`. Không backfill trong migration.

Nạp dữ liệu sau khi deploy, theo thứ tự, trong `backend/` (cần nét chữ đã nhập trước vì bước đầu chỉ bổ sung chữ):

```
npm run dictionary:import:hanzi-info      # Radical, Character.radicalId/hanViet, Word.hanViet
npm run dictionary:import:measure-words   # WordMeasureWord từ CL: của CC-CEDICT, chỉ từ có cấp HSK
```

- `Radical` có 249 hàng: 209 mã của Unihan và 40 dạng biến thể (`64:扌`) của `content/hanzi/radical-forms.tsv`; mỗi chữ
  trỏ tới đúng dạng nằm trong nó.
- Chạy lại được: lần hai không đổi hàng nào. Chỉ ghi `hanViet`, `radicalId` của chữ trong tệp và `hanViet` của từ có
  ít nhất một chữ trong tệp; không đụng `strokeData`, `strokeCount` đã có hay `dataSourceId` của nét.
- Từ mới nhập sau đó: chạy lại cả hai lệnh. Từ có âm Hán Việt do admin nhập trong CMS (một revision có `hanViet`) giữ
  nguyên âm đó; số từ này ở `words.keptFromCms`.
- Rủi ro: thêm cột nullable không mặc định chỉ khoá `Character` (2970 hàng) trong chốc lát; FK kiểm bảng nhỏ này.
- Rollback: forward-only. Ứng dụng bản cũ bỏ qua bảng và cột mới. Muốn gỡ dữ liệu:
  `UPDATE "Character" SET "radicalId" = NULL, "hanViet" = NULL; UPDATE "Word" SET "hanViet" = NULL;` (lệnh sau xoá cả
  âm admin nhập; bản gốc còn trong `ContentRevision`).
- Kiểm tự động: `test/hanzi-info-import.e2e-spec.ts`, `test/dictionary-characters.e2e-spec.ts`.

## 54. Nguồn và cách đọc của danh sách từ HSK (M1.1, GĐ4-CLOSE)

Hai migration chỉ đổi dữ liệu, không đổi schema.

### 54.1. `20261214130000_hsk_word_list_provenance`

- Điền `license`, `attribution`, `referenceUrl` (ghim commit) và `notes` cho 7 dòng `HSK_WORD_LIST_*`, chỉ khi `license` còn
  `NULL`. `contentHash` giữ nguyên (hash file `.txt` đã import).
- Kiểm sau chạy: `SELECT count(*) FROM "DataSource" WHERE code LIKE 'HSK_WORD_LIST_%' AND license IS NULL` ra `0`.

### 54.2. `20261214130100_hsk2_9_reading_fix_gf0025`

- 141 lệnh gỡ `WordLevel`, 217 lệnh sửa `Word.pinyinTone`, 20 lệnh gán `WordLevel`, theo thứ tự đó, và 11 lệnh sửa `Word.traditional`. Mỗi lệnh so giá trị cũ, nên
  chạy lại không đổi gì và dòng admin đã sửa tay được giữ. Không thêm, không xoá dòng `Word`; thẻ ôn, tiến độ và Sổ từ của
  người học giữ nguyên vì gắn với `Word.id`.
- DB mới: migration chạy trước `seed:dictionary` nên không khớp dòng nào; `parsed/final_words.json` đã mang giá trị mới.
- Ảnh hưởng người học: pinyin hiển thị của 217 từ đổi thanh; một số từ rời hoặc vào danh sách từ của cấp. Audio của từ không
  đổi: từ đã có audio theo thanh cũ cần nghe lại (truy vấn bên dưới).

  ```sql
  SELECT id, hanzi, "pinyinTone" FROM "Word"
   WHERE "audioId" IS NOT NULL AND "updatedAt" >= '<giờ chạy migration>';
  ```
- **Sau migration**, DB đã nạp lượng từ (M2.9b) phải chạy lại `npm run dictionary:import:measure-words`: bộ nạp chọn lượng từ theo
  thanh điệu và cấp của từ. Lệnh chạy lại được nhiều lần.
- Khoá: mỗi lệnh chạm 0–1 dòng qua index `Word(hanzi)`; toàn bộ chạy 0,2 giây trên DB có 121.857 từ.
- Rollback: forward-only. Giá trị cũ của từng dòng nằm trong comment của migration và `docs/content/gf0025-level-audit.md`.
- Kiểm tự động: `test/hsk-word-list-provenance.e2e-spec.ts`, `gf0025-reading-audit.spec.ts`.

### 54.3. Lưu trữ bài tạm HSK2–HSK7_9 (Q503, chạy ở TN.1)

Không phải migration: script gọi API CMS của backend đang chạy, nên có `AuditLog`.

1. Điều kiện: bài pilot HSK1 đã xuất bản và `hsk1-archive-list.md` đã chạy xong. Thiếu bài HSK1 thì mọi cấp đều ẩn, bước chọn
   mục tiêu trống và không ai tạo được kế hoạch học.
2. Deploy bản có Q503 **trước**; nếu không, lộ trình hiện sáu cấp rỗng. Sao lưu DB.
3. `API_BASE_URL=…/api/v1 ADMIN_TOKEN=… npm run content:archive:placeholders -- --levels HSK2,HSK3,HSK4,HSK5,HSK6,HSK7_9 --dry-run`:
   phải in `"lessons": 30, "topics": 60, "skipped": []`. Có `skipped` thì bài đó đã có nội dung thật: dừng, hỏi biên tập viên.
4. Chạy lại không có `--dry-run`. Chạy lần hai in `0` bài, `0` topic.
5. Kiểm: `GET /learning/path` và `GET /onboarding/levels` chỉ còn `HSK1`; `GET /levels` vẫn đủ 7 cấp; `npm run content:check:release`
   không còn dòng nào của sáu cấp này (bài tạm HSK1 nếu chưa lưu trữ theo `hsk1-archive-list.md`, và 14 Story tới khi lưu trữ ở màn Truyện của CMS, vẫn bị báo).
- Ảnh hưởng: người học có mục tiêu ở sáu cấp này được đưa về bước chọn mục tiêu. Người học khoá giáo trình mà mục tiêu cũ nằm ở cấp bị ẩn cũng phải chọn lại mục tiêu một lần.
  Xếp trình độ đề xuất một cấp bị ẩn thì không áp dụng được (`409`), app nói cấp đó có thể chưa có bài. Tiến độ và lịch sử giữ nguyên.
- Rollback: CMS chưa có bỏ lưu trữ; khôi phục từ bản sao lưu.

## 55. Đăng ký Điều khoản và Chính sách bảo mật 1.0 (M1.7b2, GĐ4-CLOSE)

Tech Lead chạy, một lần cho mỗi phiên bản. Từ lúc hết hạn báo trước, mọi tài khoản chưa đồng ý nhận `403 CONSENT_REQUIRED` ở các
route học cho tới khi bấm đồng ý. Diễn tập tự động: `test/legal-release.e2e-spec.ts` (cùng script, cùng file).

1. PO duyệt và điền mọi `[CẦN PO: …]`: danh sách ở `docs/legal/data-inventory.md` mục 9.
   Ngày hiệu lực trong văn bản phải trùng `--effective-at` ở bước 6.
2. Kiểm không còn chỗ trống; lệnh phải không in gì:

   ```bash
   grep -n 'CẦN PO' docs/legal/terms-v1.0.md docs/legal/privacy-v1.0.md
   ```
3. `cd backend && npm run legal:generate`, rồi test `legal-text` của web và mobile. Commit bốn file cùng nhau:
   hai file `.md` và hai file `legal-text.generated.ts`.
4. GĐ78 M5.8 đã merge: bản deploy phải có trang `/reminders/off` (§52), vì văn bản hứa link đó trong mọi email nhắc học.
5. Deploy web và mobile **trước**. Đăng ký trước khi deploy thì người học đồng ý với hash của văn bản họ chưa được thấy.
6. Chạy từ `backend/` của một checkout có dev dependencies (image backend không có `docs/`), sau khi sao lưu. Script ghi vào
   `DATABASE_URL` của shell và không in tên DB, nên đặt biến này tường minh rồi kiểm đúng DB trước:

   ```bash
   psql "$DATABASE_URL" -c 'SELECT current_database(), inet_server_addr()'
   ```

   ```bash
   npm run legal:register-version -- --type terms --version 1.0 --file ../docs/legal/terms-v1.0.md --effective-at 2027-01-01T00:00:00+07:00
   ```

   ```bash
   npm run legal:register-version -- --type privacy --version 1.0 --file ../docs/legal/privacy-v1.0.md --effective-at 2027-01-01T00:00:00+07:00
   ```

   Thay ngày bằng ngày hiệu lực thật. Mỗi lệnh in `"status":"created"` và `sha256`; chạy lại in `"unchanged"`.
   Ngày hiệu lực cách hôm nay tối đa 14 ngày (`CONSENT_GRACE_DAYS`): trong thời gian đó app nhắc mà chưa chặn. Xa hơn thì app chưa
   nhắc gì; ngày đã qua thì chặn ngay.
7. Kiểm: `shasum -a 256` của hai file `.md` bằng `sha256` ở `GET /api/v1/legal/documents/current` (route này
   trả cả văn bản sắp hiệu lực trong 14 ngày). Mở `/terms`, `/privacy` và hai màn trên app.
   Sau ngày hiệu lực: một tài khoản cũ bị chặn, bấm đồng ý, vào học được.

Sai sót: bảng `LegalDocumentVersion` chỉ thêm. Script từ chối (exit 1) khi cùng phiên bản mà khác hash hoặc khác ngày. Sửa câu chữ sau
khi đăng ký thì phát hành 1.1, không sửa file 1.0.

## 56. Dashboard admin — định nghĩa chỉ số, SQL đối chiếu, `StudyReminderDispatch.optedOutAt` (M5.5, Q495)

Migration `20261215090000_reminder_opted_out_at`:

```sql
ALTER TABLE "StudyReminderDispatch" ADD COLUMN "optedOutAt" TIMESTAMP(3);
```

- Additive thuần, một cột nullable, không backfill: lượt tắt một chạm trước migration không đếm được. Ghi lúc link trong email
  thật sự tắt lời nhắc, mỗi email tối đa một lần. Dòng vẫn bị xoá sau 35 ngày (`DISPATCH_RETENTION_DAYS`).
- Có trong bản xuất dữ liệu cá nhân (`studyReminders[].optedOutAt`). Rollback: forward-only, app cũ không đọc cột.

Số liệu: `GET /admin/dashboard` (`docs/api/api.md` A.15), SQL ở `backend/src/modules/admin-dashboard/dashboard-queries.ts` và
`p0-product-metrics.ts`. Một transaction `READ ONLY`, `REPEATABLE READ`. Đổi SQL thì sửa cả mục này.

Quy ước chung:

- Kỳ `[từ ngày, đến ngày]` gồm cả hai đầu, theo ngày ở `Asia/Ho_Chi_Minh`. Kỳ trước: cùng số ngày, liền ngay trước. "Đến ngày" không được
  sau hôm nay (giờ Việt Nam); kỳ kết thúc hôm nay thì hôm nay mới có dữ liệu tới lúc xem.
- "Người học" là `User.role = 'user'`, gồm cả tài khoản đã ẩn danh. Thao tác của admin không bao giờ được tính.
- Cột thời gian là `timestamp` chứa giờ UTC; chỉ `pgboss.job` dùng `timestamptz`.

| Chỉ số | Định nghĩa | Phạm vi |
| --- | --- | --- |
| Người học đang hoạt động | Người học khác nhau có `LearningEvent`, bắt đầu đề (`ExamAttempt.startedAt`), có `Result`, hoặc chấm thẻ ôn tập (`ReviewEvent`) | Trong kỳ |
| Đăng ký, đã tạo lộ trình, kích hoạt 7 ngày, bài bắt đầu/hoàn thành, tỷ lệ hoàn thành bài học | [P0_PRODUCT_METRICS.md](../analytics/P0_PRODUCT_METRICS.md), `asOf` = hết kỳ, hoặc lúc xem khi kỳ kết thúc hôm nay (người đăng ký chưa đủ 7 ngày thì chưa tính) | Trong kỳ |
| Bài đã chấm, điểm trung bình | `Result` của người học, `maxScore > 0`, lượt thi không `invalidated`; điểm = `100 × score / maxScore`, 1 chữ số | Trong kỳ |
| Phân bố điểm | Các `Result` trên theo điểm: ≥ 90, 80–<90, 70–<80, 60–<70, < 60 | Trong kỳ |
| Tỷ lệ đúng theo kỹ năng | Tổng `correctCount` / tổng `questionCount` của `Result.detailJson.sections`; chỉ kỹ năng có câu | Trong kỳ |
| Từ thiếu nghĩa theo cấp | Từ `published` của cấp không có `WordMeaning.meaningVi` nào khác rỗng; từ ở nhiều cấp tính ở mỗi cấp | Hiện tại |
| Bài học, bài tập nháp / đã xuất bản | Đếm theo `status`, `deletedAt IS NULL` | Hiện tại |
| Câu nghe thiếu audio | `Question` kỹ năng `listening`, chưa lưu trữ, không có `audioId` và không nằm trong nhóm hay phần Nghe có mp3 (Q387, Q459) | Hiện tại |
| Lần nhập dữ liệu lỗi | `ImportJob.status = 'failed'` theo `createdAt`. Nhập bài tập, câu hỏi, từ vựng bị từ chối thì không tạo job nên không có ở đây; con số này là lô nghĩa | Trong kỳ |
| Lịch xuất bản lỗi | `ScheduledPublish.status = 'failed'` theo `updatedAt` (bảng không có cột giờ lỗi) | Trong kỳ |
| Media xử lý bị kẹt | `MediaIngestion` `processing` quá 15 phút (cùng điều kiện metric `hsk_media_stuck_processing`) | Hiện tại |
| Media chờ dọn | `MediaIngestion.status = 'cleanup_required'` | Hiện tại |
| Job nền lỗi | `pgboss.job.state = 'failed'` theo `completed_on` (đã hết lượt thử lại). pg-boss xoá job sau 7 ngày nên kỳ cũ hơn luôn là 0 | Trong kỳ |
| Email nhắc học mỗi ngày | `StudyReminderDispatch` có `sentAt`, theo `localDate` của người học. Giữ 35 ngày | Trong kỳ |
| Lượt tắt nhắc học từ email | `StudyReminderDispatch.optedOutAt`. Giữ 35 ngày | Trong kỳ |
| Báo lỗi nội dung quá hạn | Số dòng quá hạn của hàng đợi `/admin/content-reports` (Q519): một dòng cho mỗi (nội dung, loại) còn mở, mỗi khiếu nại một dòng; `new` quá `firstResponseDueAt`, hoặc chưa đóng mà quá `resolveDueAt` | Hiện tại |
| Hoạt động gần đây | 10 dòng mới nhất: hoàn thành bài, nộp đề, lần đăng nhập cuối của mỗi người (`User.lastLoginAt`). Tên che ở backend: "Nguyễn M. A."; tên rỗng hoặc chứa `@` thành "Học viên". Không email, id hay IP | Trong kỳ |

### Đối chiếu với bảng gốc

Chạy bằng role chỉ đọc. Đặt hai ngày rồi dán cả khối vào `psql`; mỗi dòng kết quả phải bằng số trên trang Tổng quan cùng kỳ:

```sql
\set tu_ngay '2026-12-01'
\set den_ngay '2026-12-14'
-- Hai mốc UTC: 00:00 ngày đầu và 00:00 ngày sau ngày cuối, giờ Việt Nam.
SELECT (:'tu_ngay'::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'UTC' AS tu,
       ((:'den_ngay'::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'UTC' AS den \gset

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

-- Người học và bài học
SELECT 'Người học đang hoạt động' AS chi_so, count(*)::text AS gia_tri FROM "User" u
WHERE u.role = 'user' AND (
  EXISTS (SELECT 1 FROM "LearningEvent" x WHERE x."userId" = u.id AND x."occurredAt" >= :'tu' AND x."occurredAt" < :'den')
  OR EXISTS (SELECT 1 FROM "ExamAttempt" x WHERE x."userId" = u.id AND x."startedAt" >= :'tu' AND x."startedAt" < :'den')
  OR EXISTS (SELECT 1 FROM "Result" x WHERE x."userId" = u.id AND x."createdAt" >= :'tu' AND x."createdAt" < :'den')
  OR EXISTS (SELECT 1 FROM "ReviewEvent" x JOIN "ReviewCard" c ON c.id = x."cardId"
             WHERE c."userId" = u.id AND x."reviewedAt" >= :'tu' AND x."reviewedAt" < :'den'))
UNION ALL
SELECT 'Đăng ký mới', count(*)::text FROM "User" WHERE role = 'user' AND "createdAt" >= :'tu' AND "createdAt" < :'den'
UNION ALL
SELECT 'Bài học đã hoàn thành', count(DISTINCT (e."userId", e."lessonId"))::text
FROM "LearningEvent" e JOIN "User" u ON u.id = e."userId" AND u.role = 'user'
WHERE e.type = 'lesson_completed' AND e."lessonId" IS NOT NULL AND e."occurredAt" >= :'tu' AND e."occurredAt" < :'den'
UNION ALL
SELECT 'Tỷ lệ hoàn thành bài học (%)', round(100.0 * count(*) FILTER (WHERE xong) / NULLIF(count(*), 0), 1)::text
FROM (
  SELECT s."userId", s."lessonId", EXISTS (
    SELECT 1 FROM "LearningEvent" c WHERE c."userId" = s."userId" AND c."lessonId" = s."lessonId"
      AND c.type = 'lesson_completed' AND c."occurredAt" < :'den') AS xong
  FROM "LearningEvent" s JOIN "User" u ON u.id = s."userId" AND u.role = 'user'
  WHERE s.type = 'lesson_started' AND s."occurredAt" >= :'tu' AND s."occurredAt" < :'den'
  GROUP BY 1, 2) cap;

-- Bài kiểm tra: số bài, trung bình, từng khoảng điểm
SELECT count(*) AS bai_da_cham, round(avg(d), 1) AS diem_trung_binh,
  count(*) FILTER (WHERE d >= 90) AS "90-100", count(*) FILTER (WHERE d >= 80 AND d < 90) AS "80-89",
  count(*) FILTER (WHERE d >= 70 AND d < 80) AS "70-79", count(*) FILTER (WHERE d >= 60 AND d < 70) AS "60-69",
  count(*) FILTER (WHERE d < 60) AS "duoi 60"
FROM (
  SELECT r.score * 100.0 / r."maxScore" AS d FROM "Result" r
  WHERE r."userId" IN (SELECT id FROM "User" WHERE role = 'user') AND r."maxScore" > 0
    AND r."createdAt" >= :'tu' AND r."createdAt" < :'den'
    AND NOT EXISTS (SELECT 1 FROM "ExamAttempt" a WHERE a.id = r."attemptId" AND a.status = 'invalidated')) t;

-- Kỹ năng: số câu đúng / số câu, cộng theo từng phần thi
SELECT s->>'skill' AS ky_nang, sum((s->>'correctCount')::int) AS dung, sum((s->>'questionCount')::int) AS cau
FROM "Result" r CROSS JOIN LATERAL jsonb_array_elements(r."detailJson"->'sections') s
WHERE r."userId" IN (SELECT id FROM "User" WHERE role = 'user') AND r."maxScore" > 0
  AND r."createdAt" >= :'tu' AND r."createdAt" < :'den'
  AND NOT EXISTS (SELECT 1 FROM "ExamAttempt" a WHERE a.id = r."attemptId" AND a.status = 'invalidated')
GROUP BY 1 ORDER BY 1;

-- Từ theo cấp: tổng và thiếu nghĩa
SELECT l.code, count(*) AS tu_da_xuat_ban, count(*) - count(co_nghia."wordId") AS thieu_nghia
FROM "Level" l JOIN "WordLevel" wl ON wl."levelId" = l.id JOIN "Word" w ON w.id = wl."wordId"
LEFT JOIN (SELECT DISTINCT "wordId" FROM "WordMeaning" WHERE btrim("meaningVi") <> '') co_nghia ON co_nghia."wordId" = w.id
WHERE l."deletedAt" IS NULL AND w.status = 'published' AND w."deletedAt" IS NULL
GROUP BY l.code, l."orderIndex" ORDER BY l."orderIndex";

-- Nội dung hiện tại
SELECT 'Bài học' AS loai, status::text, count(*) FROM "Lesson" WHERE "deletedAt" IS NULL AND status <> 'archived' GROUP BY 2
UNION ALL
SELECT 'Bài tập', status::text, count(*) FROM "LessonExercise" WHERE "deletedAt" IS NULL AND status <> 'archived' GROUP BY 2
UNION ALL
SELECT 'Câu nghe thiếu audio', '', count(*) FROM (
  SELECT q.id FROM "Question" q
  LEFT JOIN "TestQuestion" tq ON tq."questionId" = q.id
  LEFT JOIN "TestQuestionPlacement" p ON p."testQuestionId" = tq.id
  LEFT JOIN "QuestionGroup" g ON g.id = p."groupId"
  LEFT JOIN "TestSection" ts ON ts.id = p."sectionId"
  WHERE q.skill = 'listening' AND q.status <> 'archived' AND q."deletedAt" IS NULL AND q."audioId" IS NULL
  GROUP BY q.id HAVING count(g."audioId") + count(ts."audioId") = 0) thieu;

-- Vận hành
SELECT 'Nhập dữ liệu lỗi' AS chi_so, count(*) FROM "ImportJob" WHERE status = 'failed' AND "createdAt" >= :'tu' AND "createdAt" < :'den'
UNION ALL
SELECT 'Lịch xuất bản lỗi', count(*) FROM "ScheduledPublish" WHERE status = 'failed' AND "updatedAt" >= :'tu' AND "updatedAt" < :'den'
UNION ALL
SELECT 'Media bị kẹt', count(*) FROM "MediaIngestion" WHERE status = 'processing' AND "processingStartedAt" < now() AT TIME ZONE 'UTC' - interval '15 minutes'
UNION ALL
SELECT 'Media chờ dọn', count(*) FROM "MediaIngestion" WHERE status = 'cleanup_required'
UNION ALL
SELECT 'Job nền lỗi: ' || name, count(*) FROM pgboss.job
WHERE state = 'failed' AND completed_on AT TIME ZONE 'UTC' >= :'tu' AND completed_on AT TIME ZONE 'UTC' < :'den' GROUP BY name
UNION ALL
SELECT 'Email nhắc học ' || "localDate", count("sentAt") FROM "StudyReminderDispatch"
WHERE "localDate" BETWEEN :'tu_ngay' AND :'den_ngay' GROUP BY "localDate" HAVING count("sentAt") > 0
UNION ALL
SELECT 'Tắt nhắc học từ email', count("optedOutAt") FROM "StudyReminderDispatch" WHERE "optedOutAt" >= :'tu' AND "optedOutAt" < :'den'
UNION ALL
SELECT 'Báo lỗi nội dung quá hạn', (
  SELECT count(*) FROM (SELECT DISTINCT "targetType", "targetId", category FROM "ContentReport"
    WHERE (status = 'new' AND "firstResponseDueAt" <= now() AT TIME ZONE 'UTC')
       OR (status IN ('new', 'in_progress') AND "resolveDueAt" <= now() AT TIME ZONE 'UTC')) bao_cao
) + (
  SELECT count(*) FROM "ContentReportAppeal"
  WHERE (status = 'new' AND "firstResponseDueAt" <= now() AT TIME ZONE 'UTC')
     OR (status IN ('new', 'in_progress') AND "resolveDueAt" <= now() AT TIME ZONE 'UTC'));

COMMIT;
```

## 57. Mỗi cách đọc một dòng `Word`: HSK2–HSK3 (Q358, M1.2b)

Migration `20261215100000_hsk2_hsk3_reading_split` (chỉ dữ liệu), chạy sau §54.2. §54.2 đổi thanh ngay trên dòng cũ và chỉ
báo các mục "cần dòng `Word` riêng theo thanh"; migration này tạo các dòng đó cho HSK2–HSK3.

| Cấp | Dòng mới | Dòng đã có |
| --- | --- | --- |
| HSK2 | 倒 dào, 得 de, 过 guo, 头 tou | 倒 dǎo, 得 dé, 过 guò, 头 tóu |
| HSK3 | 背 bēi, 为 wéi, 只 zhī, 精神 jīngshen | 背 bèi, 为 wèi, 只 zhǐ, 精神 jīngshén |

- Dòng mới chép `pinyin`, `hanViet`, `isPure`, trạng thái, ngày và người xuất bản, hoạt hình nét chữ của dòng cũ; chữ phồn thể
  và nghĩa theo mục CC-CEDICT của chính cách đọc đó. Nghĩa đang nằm nhầm ở dòng cũ được **chuyển** sang (câu ví dụ gắn nghĩa
  đi theo). Không chép ảnh minh hoạ. Dòng cũ giữ `id` và cấp.
- 只, 背, 为: §54.2 đã đổi dòng cũ từ zhī, bēi, wéi thành zhǐ, bèi, wèi. Ai đã thấy từ đó **trước** khi §54.2 chạy
  (`createdAt` trước `_prisma_migrations.finished_at`, giờ UTC) thì tham chiếu chuyển sang dòng mới để vẫn thấy cách đọc cũ; tham chiếu
  tạo sau thì ở lại. Không có bản ghi §54.2 (DB baseline) thì coi mọi tham chiếu là tạo trước.

| Bảng | Chuyển? | Lý do |
| --- | --- | --- |
| `UserWord`, `PronunciationPractice` | Có, theo mốc thời gian | trạng thái hiện tại của người học |
| `ReviewCard`, `UserWordProgress` | Có, đi cùng `UserWord` của người đó; không còn lưu từ thì theo mốc thời gian | bỏ lưu rồi lưu lại vẫn dùng thẻ cũ, nên tách hai dòng sẽ làm thẻ rời hàng ôn |
| `QuestionWord` | Có, theo `Question.createdAt` | từ đích soạn khi dòng đó mang cách đọc cũ |
| `LessonWord` | Giáo trình HSK 2.0: theo bài dạy; bài khác (chỉ 只, 背, 为): theo `Lesson.createdAt` | bài dạy cách đọc của dòng mới: 得 cấp 2 bài 12; 倒 cấp 4 bài 17, cấp 5 bài 8; 只 cấp 3 bài 18; 为 cấp 3 bài 5, cấp 5 bài 5, 14; 背 cấp 5 bài 4. Cấp 3 bài 3 dạy 只 zhǐ nên ở lại |
| `WordMeaning`, `WordExample` | Nghĩa của cách đọc mới và ví dụ của nghĩa đó; ví dụ không gắn nghĩa theo mốc thời gian | đúng cách đọc |
| `WordMeasureWord.measureWordId` | Có, chỉ 只 | lượng từ 只 luôn đọc zhī (隻) |
| `Word.audioId` | Audio của giáo trình (得, 倒, 只, 为, 背); audio có trước mốc (chỉ 只, 背, 为) | audio đọc theo bài dạy hoặc theo cách đọc cũ; riêng 只 giữ ở cả hai dòng vì hai bài giáo trình dùng chung file |
| `ReviewEvent` | Không | sự kiện bất biến (ADR-001); vẫn gắn với thẻ ôn cũ qua `cardId` |
| Bản chụp đề, bài làm, `ContentRevision`, `VideoRevision`, `AuditLog`, trích dẫn trong lịch sử chat AI | Không | JSON bất biến (ADR-001) |
| `VideoWord` | Không | bản chiếu của `VideoRevision` bất biến, chỉ gắn theo mặt chữ và cấp thấp nhất |
| `WordRelation`, `WordMeasureWord.wordId`, `WordLevel`, `WordSource` của dòng cũ | Không | thuộc dòng cũ; dòng mới có `WordLevel`, `WordSource` riêng |

- Dòng mới đã có sẵn (admin tạo qua CMS): dùng lại dòng đó, cho hiện như dòng cũ (trạng thái, bỏ xoá mềm), thêm cấp, nguồn và nghĩa
  còn thiếu. Người học hay bài đã có cả hai dòng thì giữ nguyên cả hai, không gộp. Nghĩa tiếng Anh
  đã có ở dòng đó thì giữ một bản, ưu tiên bản có nguồn CC-CEDICT; ví dụ gắn vào bản đó. Bản thừa có nghĩa tiếng Việt thì giữ phần tiếng Việt, bản
  thừa chỉ có tiếng Anh bị xoá. Ví dụ chuyển sang được xếp sau ví dụ có sẵn.
- Chạy lại: không còn gì để chuyển nên không đổi gì. DB chưa seed từ điển: không khớp dòng nào; `parsed/final_words.json` đã có 8 dòng này.
- **Sau migration**, DB đã nạp lượng từ chạy lại `npm run dictionary:import:measure-words` (như §54.2).
  `content:load:demo` tự chạy lệnh này ở cuối mỗi lượt.
- Kiểm sau chạy: câu dưới ra 8 dòng; `WordLevel` HSK2 là 748, HSK3 là 955.

  ```sql
  SELECT w.hanzi, w."pinyinTone", l.code FROM "Word" w JOIN "WordLevel" x ON x."wordId" = w.id JOIN "Level" l ON l.id = x."levelId"
   WHERE (w.hanzi, w."pinyinTone") IN (('倒','dao4'),('得','de5'),('过','guo5'),('头','tou5'),('背','bei1'),('为','wei2'),('只','zhi1'),('精神','jing1 shen5'));
  ```
- Khoá: mỗi mục chạm vài dòng qua index `wordId`; cả migration là một transaction.
- Nghĩa tiếng Việt do biên tập viên nhập cho 只, 背, 为 mà không có nghĩa tiếng Anh tương ứng ở lại dòng cũ; kiểm tay nếu có.
- Rollback: forward-only. Sao lưu trước khi chạy; muốn gộp lại thì viết migration mới chuyển tham chiếu của 8 dòng về dòng cũ.
- Kiểm tự động: `test/hsk-reading-split.e2e-spec.ts`, `gf0025-reading-audit.spec.ts`.

## 58. Báo lỗi nội dung — `ContentReport`, `ContentReportAppeal` (M5.6, M5.7, Q519)

Migration `20261216090000_content_report`: enum `ContentReportCategory`, `ContentReportStatus`, `ContentReportOutcome`; hai bảng mới rỗng.

- Additive thuần: không backfill, không preflight, không đổi bảng cũ. FK tới `User` lấy khoá ngắn `SHARE ROW EXCLUSIVE` lúc tạo.
- `targetType` dùng lại `ContentEntityType`, không có FK tới nội dung: nội dung chỉ xoá mềm, và `targetLabel` giữ tên lúc gửi.
- SQL-only (Prisma không biểu diễn được):
  - partial unique `ContentReport_one_open_per_user_target_key` trên `(userId, targetType, targetId, category)` `WHERE status IN ('new','in_progress')`;
  - `ContentReport_targetType_check`: chỉ `word`, `lesson`, `question`, `video`;
  - `*_text_length_check` (≤ 1000), `*_closed_check` (đóng ⇔ có `closedAt` ⇔ có `outcome`), `*_rejected_reply_check` (từ chối phải có câu trả lời).
- Một khiếu nại mỗi báo cáo: unique `ContentReportAppeal.reportId`.
- **Giữ 24 tháng sau khi đóng** (có khiếu nại thì tính từ lúc đóng khiếu nại; còn mở thì không xoá): job pg-boss
  `content-report.purge-closed`, 04:17 hằng ngày, đăng ký khi worker khởi động. Chọn job vì worker đã có sẵn cơ chế lịch cho việc dọn dữ liệu;
  không cần lệnh npm hay cron riêng. `AuditLog` không xoá (bất biến) và không chứa chữ người học viết.
  Chi tiết: `docs/operations/WORKER_JOB_PROCESSING.md`.
- Ẩn danh tài khoản: `description` và `reason` thành `NULL`; loại, kết quả, câu trả lời giữ nguyên.
- Ảnh hưởng API: route mới ở `docs/api/api.md` A.16; `GET /admin/dashboard` thêm `operations.overdueContentReports`.
- Rollback: forward-only. App cũ không đọc hai bảng. Worker cũ không có handler cho lịch đã đăng ký nên job chờ tới khi hết hạn, không xoá gì.
- Kiểm tự động: `test/content-report.e2e-spec.ts`, `test/privacy-evidence.e2e-spec.ts`.

## 59. Đồng ý gửi bản ghi để chấm phát âm — `ConsentType.pronunciation` (M7.2, Q386)

Migration `20261217090000_consent_type_pronunciation`: một lệnh `ALTER TYPE "ConsentType" ADD VALUE`. Additive, không backfill, không khoá bảng.

- **Rollback: forward-only**, PostgreSQL không có `DROP VALUE`. Khi đã có người bật consent này, app cũ đọc `Consent` của họ sẽ lỗi vì Prisma cũ không
  biết giá trị mới. Phải chạy lại app cũ thì xoá các dòng đó trước (mất lựa chọn của người học, họ sẽ được hỏi lại): `DELETE FROM "Consent" WHERE "type" = 'pronunciation'`.
- App mobile bản cũ báo lỗi ở màn Đồng ý và Hồ sơ khi gặp `type` lạ: cập nhật app trước khi đưa backend này lên demo.
- Cùng lần cập nhật đó phải là app có player `speaking_repeat`, trước khi xuất bản bài nào thuộc dạng này (§60).
- Kiểm tự động: `test/consent.e2e-spec.ts`, `test/pronunciation.e2e-spec.ts`.

## 60. Xuất bản bài nói lặp lại — `speaking_repeat` (Q531)

Migration `20261218090000_speaking_repeat_publish`: không đổi cột, enum hay dữ liệu.

- CHECK `LessonExercise_media_type_scope_check` cho `speaking_repeat` mang `mediaId` (audio câu mẫu).
- Hàm `hsk_check_lesson_exercise_publish_readiness()`: bỏ nhánh từ chối `speaking_repeat`, thêm loại này vào nhánh đòi audio `ready` như
  `listening_choice` và `dictation`. Các nhánh khác giữ nguyên; trigger không tạo lại.
- Khoá: `ALTER TABLE` lấy `ACCESS EXCLUSIVE` trên `LessonExercise` và quét bảng một lần để kiểm CHECK mới. CHECK mới rộng hơn nên dữ liệu cũ luôn qua.
- Không preflight: trước migration không thể có `speaking_repeat` nào `published` hay có `mediaId`.
- Impact API (api.md A.7, A.9): publish `speaking_repeat` được khi có audio (`media_required`, `listening_media_not_ready`), bỏ mã `EXERCISE_TYPE_NOT_PUBLISHABLE`;
  enum `type` của activity có thêm `speaking_repeat`; attempt nhận `{ "answer": { "done": true } }`, trả `isCorrect` và `score` là `null`.
- **Trên demo: cài APK mới (có player `speaking_repeat`, Pha 3) trước, rồi mới xuất bản bài `speaking_repeat` đầu tiên.** App cũ hiện "Dạng bài này sắp ra mắt.",
  không nộp được nên người học không hoàn thành được bài. Web không cần chờ. UI admin từ Pha 3 không còn chặn, nên thứ tự này do người vận hành giữ.
- Thứ tự deploy: migration trước, app sau. App cũ vẫn chạy đúng trên DB mới (service cũ tự chặn publish).
- Rollback: đưa app về bản cũ trước, rồi đảo bằng tay. Điều kiện là câu dưới trả 0; khác 0 thì CHECK cũ không tạo lại được. Câu này đếm cả bản nháp và bài đã lưu trữ:

  ```sql
  SELECT count(*) FROM "LessonExercise" WHERE type = 'speaking_repeat' AND ("mediaId" IS NOT NULL OR status = 'published');
  ```

  Bằng 0 thì viết migration mới chép nguyên SQL của `20261211090100_dictation_audio_scope` (CHECK và hàm cũ). Khác 0 thì giữ migration này và forward-fix;
  bản app cũ vẫn ẩn dạng này với người học vì `PUBLIC_LESSON_EXERCISE_WHERE` của nó không có `speaking_repeat`.
- Kiểm tự động: `npm run test:db:exercise-integrity`, `test/exercise-authoring.e2e-spec.ts`, `test/lesson-activity.e2e-spec.ts`.

## 61. DataSource audio Kokoro — `HSK30_TTS_KOKORO_HSK1_WORDS`, `HSK30_TTS_KOKORO_MOCK01` (Q536)

Migration `20261219090000_kokoro_audio_data_source`: một `INSERT … ON CONFLICT ("code") DO NOTHING` hai dòng vào
`DataSource`, giống mẫu mục 37. Không đổi schema.

- Mục đích: gắn nguồn cho mp3 Kokoro v1.1-zh của 161 từ HSK1 không có bản thu và 20 câu Nghe `mock-01`.
- Giấy phép: Apache-2.0 ([tts-provider-comparison.md](../content/tts-provider-comparison.md), mục "Kokoro"). Nội dung hai dòng trùng `dataSource` của
  hai manifest trong `backend/content/hsk1/audio/`, có test so.
- Rủi ro: chỉ thêm hai dòng, không khoá bảng lớn; chạy lại không đổi gì.
- Rollback: forward-only. Không xoá dòng khi đã có `Media` trỏ tới (trigger `DataSource_media_provenance_guard`).
- Kiểm sau chạy: `SELECT count(*) FROM "DataSource" WHERE code LIKE 'HSK30_TTS_KOKORO_%'` ra `2`.

## 62. Tra nghĩa bỏ qua gạch nối — index trigram trên `replace(<nghĩa>, '-', '')` (Q566)

Migration `20261222090000_meaning_search_hyphen_trgm`: hai `CREATE INDEX … USING gin ((replace("meaningViNormalized"|"meaningEnNormalized", '-', '')) gin_trgm_ops)`
trên `WordMeaning`. Không đổi cột, không ghi dữ liệu, không backfill (index tính từ cột sẵn có).

- Mục đích: `GET /dictionary` so query bỏ gạch nối/khoảng trắng với nghĩa đã bỏ `-` (A.5); biểu thức trong SQL phải giữ đúng
  `replace(<cột>, '-', '')` để planner dùng index.
- Khoá: `CREATE INDEX` (không `CONCURRENTLY`, Prisma chạy migration trong transaction) chặn ghi `WordMeaning` trong lúc dựng; chưa đo
  thời gian dựng trên dữ liệu thật (CC-CEDICT khoảng 120 000 nghĩa). Chạy ngoài giờ import nghĩa.
- Rollback: forward-only bằng migration mới `DROP INDEX "WordMeaning_meaningViNormalized_nohyphen_trgm_idx", "WordMeaning_meaningEnNormalized_nohyphen_trgm_idx"`;
  app cũ không dùng hai index này. App mới chạy trên DB thiếu index vẫn đúng nhưng quét cả bảng ở mỗi lần tra nghĩa.
- Kiểm sau chạy: `SELECT count(*) FROM pg_indexes WHERE indexname LIKE 'WordMeaning_%_nohyphen_trgm_idx'` ra `2`.
- Kiểm tự động: `test/dictionary-search.e2e-spec.ts`.

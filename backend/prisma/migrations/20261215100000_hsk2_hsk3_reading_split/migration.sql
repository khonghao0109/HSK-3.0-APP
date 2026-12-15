-- Q358, M1.2b: mỗi cách đọc một dòng Word cho 8 mục HSK2–HSK3 mà 20261214130100_hsk2_9_reading_fix_gf0025
-- chỉ báo "cần dòng Word riêng theo thanh". Runbook §57. Danh sách VALUES sinh bởi
-- scripts/dictionary/split-gf0025-readings.ts. Chỉ đổi dữ liệu.
--
-- Migration đó đổi thanh ngay trên dòng cũ của 只 (zhi1 -> zhi3), 背 (bei1 -> bei4), 为 (wei2 -> wei4). Người học đã
-- lưu từ hay học bài trước lúc đó thấy cách đọc cũ, nên các tham chiếu ấy chuyển sang dòng mới mang cách đọc cũ.
-- Tham chiếu tạo sau lúc đó đã thấy cách đọc mới, nên ở lại.
-- Không đổi: ReviewEvent, bản chụp đề và bài (JSON), AuditLog, ContentRevision (ADR-001); VideoWord (phải khớp
-- VideoRevision bất biến và chỉ gắn theo mặt chữ).
DO $$
DECLARE
  -- Giờ 20261214130100 chạy xong. Không có bản ghi (shadow DB, DB baseline) thì coi mọi dòng là trước đó.
  renamed_at timestamp(3) := 'infinity';
  r record;
  base "Word"%ROWTYPE;
  new_id integer;
  -- Bài giáo trình HSK 2.0 dạy cách đọc của dòng mới. Trước khi có dòng đó, bộ nhập gắn chúng vào dòng duy nhất.
  taught text[];
  renamed boolean;
BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL THEN
    SELECT coalesce(max("finished_at") AT TIME ZONE 'UTC', 'infinity') INTO renamed_at
    FROM "_prisma_migrations"
    WHERE "migration_name" = '20261214130100_hsk2_9_reading_fix_gf0025' AND "rolled_back_at" IS NULL;
  END IF;

  FOR r IN
    SELECT * FROM (VALUES
      ('倒', '倒', 'dao', 'dao4', 'dao3', 'HSK2', ARRAY['to invert; to place upside down or frontside back', 'to pour out', 'to tip out; to dump', 'inverted; upside down; reversed', 'to go backward', 'contrary to what one might expect; but; yet'], ARRAY['to invert; to place upside down or frontside back', 'to pour out', 'to tip out; to dump', 'inverted; upside down; reversed', 'to go backward', 'contrary to what one might expect; but; yet']),
      ('得', '得', 'de', 'de5', 'de2', 'HSK2', ARRAY['structural particle: used after a verb (or adjective as main verb), linking it to following phrase indicating effect, degree, possibility etc'], ARRAY['structural particle: used after a verb (or adjective as main verb), linking it to following phrase indicating effect, degree, possibility etc']),
      ('过', '過', 'guo', 'guo5', 'guo4', 'HSK2', ARRAY['(experienced action marker)'], ARRAY['(experienced action marker)']),
      ('头', '頭', 'tou', 'tou5', 'tou2', 'HSK2', ARRAY['suffix for nouns'], ARRAY['suffix for nouns']),
      ('背', '背', 'bei', 'bei1', 'bei4', 'HSK3', ARRAY['to carry on one''s back', '(fig.) to bear; to shoulder (a burden, blame etc)'], ARRAY['to carry on one''s back', '(fig.) to bear; to shoulder (a burden, blame etc)']),
      ('精神', '精神', 'jing shen', 'jing1 shen5', 'jing1 shen2', 'HSK3', ARRAY['vigor; vitality', 'spirited', 'good-looking'], ARRAY['vigor; vitality', 'spirited', 'good-looking']),
      ('为', '為', 'wei', 'wei2', 'wei4', 'HSK3', ARRAY['as (in the capacity of)', 'to take sth as', 'to act as', 'to serve as', 'to behave as', 'to become', 'to be', 'to do', 'by (in the passive voice)'], ARRAY['as (in the capacity of)', 'to take sth as', 'to act as', 'to serve as', 'to behave as', 'to become', 'to be', 'to do', 'by (in the passive voice)']),
      ('只', '隻', 'zhi', 'zhi1', 'zhi3', 'HSK3', ARRAY['classifier for birds and certain animals, one of a pair, some utensils, vessels etc'], ARRAY['classifier for birds and certain animals, one of a pair, some utensils, vessels etc'])
    ) AS v(hanzi, traditional, pinyin, tone, base_tone, level, meanings, normalized)
  LOOP
    SELECT * INTO base FROM "Word" w
    WHERE w."hanzi" = r.hanzi AND w."pinyin" = r.pinyin AND w."pinyinTone" = r.base_tone;
    CONTINUE WHEN NOT FOUND; -- DB chưa seed từ điển
    renamed := r.hanzi IN ('只', '背', '为');
    taught := CASE r.hanzi
      WHEN '得' THEN ARRAY['hsk2-textbook-g2-l12-%']
      WHEN '倒' THEN ARRAY['hsk2-textbook-g4-l17-%', 'hsk2-textbook-g5-l08-%']
      WHEN '只' THEN ARRAY['hsk2-textbook-g3-l18-%'] -- cấp 3 bài 3 dạy 只 zhǐ
      WHEN '为' THEN ARRAY['hsk2-textbook-g3-l05-%', 'hsk2-textbook-g5-l05-%', 'hsk2-textbook-g5-l14-%']
      WHEN '背' THEN ARRAY['hsk2-textbook-g5-l04-%']
      ELSE ARRAY[]::text[]
    END;

    SELECT w."id" INTO new_id FROM "Word" w
    WHERE w."hanzi" = r.hanzi AND w."pinyin" = r.pinyin AND w."pinyinTone" = r.tone;
    IF NOT FOUND THEN
      INSERT INTO "Word" (
        "hanzi", "traditional", "pinyin", "pinyinNormalized", "pinyinTone", "hanViet", "isPure", "strokeAnimationId",
        "status", "createdById", "updatedById", "publishedById", "publishedAt", "deletedAt", "createdAt", "updatedAt"
      ) VALUES (
        r.hanzi, r.traditional, base."pinyin", base."pinyinNormalized", r.tone, base."hanViet", base."isPure",
        base."strokeAnimationId", base."status", base."createdById", base."updatedById", base."publishedById",
        base."publishedAt", base."deletedAt", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
      ) RETURNING "id" INTO new_id;
    ELSE
      -- Admin đã tạo dòng này: dùng lại, và cho hiện như dòng cũ vì tham chiếu của người học sắp trỏ vào.
      UPDATE "Word" w SET "status" = base."status", "deletedAt" = base."deletedAt",
        "publishedAt" = coalesce(w."publishedAt", base."publishedAt"), "updatedAt" = CURRENT_TIMESTAMP
      WHERE w."id" = new_id AND base."status" = 'published' AND base."deletedAt" IS NULL
        AND (w."status" <> 'published' OR w."deletedAt" IS NOT NULL);
    END IF;
    INSERT INTO "WordLevel" ("wordId", "levelId", "dataSourceId")
    SELECT new_id, l."id", ds."id" FROM "Level" l
    LEFT JOIN "DataSource" ds ON ds."code" = 'HSK_WORD_LIST_' || r.level
    WHERE l."code" = r.level
    ON CONFLICT ("wordId", "levelId") DO NOTHING;
    INSERT INTO "WordSource" ("wordId", "dataSourceId", "sourceKey", "isPrimary")
    SELECT new_id, ds."id", r.hanzi || ':' || r.pinyin, true
    FROM "DataSource" ds WHERE ds."code" = 'CC_CEDICT_2026_05_04'
    ON CONFLICT ("wordId", "dataSourceId") DO NOTHING;

    -- Dòng dùng lại đã có ví dụ: dời thứ tự của ví dụ sắp chuyển ra sau, để không đụng chỉ mục duy nhất
    -- ("wordId", "orderIndex") của ví dụ chưa xoá.
    IF EXISTS (SELECT 1 FROM "WordExample" e WHERE e."wordId" = new_id AND e."deletedAt" IS NULL) THEN
      UPDATE "WordExample" e SET "orderIndex" = o.ord
      FROM (
        SELECT x."id", row_number() OVER (ORDER BY x."orderIndex", x."id")
          + (SELECT max(y."orderIndex") FROM "WordExample" y WHERE y."wordId" IN (base."id", new_id)) AS ord
        FROM "WordExample" x LEFT JOIN "WordMeaning" m ON m."id" = x."meaningId"
        WHERE x."wordId" = base."id"
          AND (m."meaningEn" = ANY (r.meanings) OR (renamed AND x."meaningId" IS NULL AND x."createdAt" < renamed_at))
      ) o WHERE e."id" = o."id";
    END IF;

    -- Nghĩa của cách đọc mới đang nằm ở dòng cũ: chuyển cả dòng, câu ví dụ gắn nghĩa đi theo (FK ON UPDATE CASCADE).
    UPDATE "WordMeaning" m SET "wordId" = new_id, "meaningOrder" = o.ord, "updatedAt" = CURRENT_TIMESTAMP
    FROM (
      SELECT x."id", row_number() OVER (ORDER BY array_position(r.meanings, x."meaningEn"), x."id")
        + (SELECT coalesce(max(y."meaningOrder"), 0) FROM "WordMeaning" y WHERE y."wordId" = new_id) AS ord
      FROM "WordMeaning" x WHERE x."wordId" = base."id" AND x."meaningEn" = ANY (r.meanings)
    ) o WHERE m."id" = o."id";
    -- Dòng dùng lại có thể đã có đúng nghĩa tiếng Anh đó. Giữ một bản, ưu tiên bản có nguồn: CMS xoá rồi ghi lại các nghĩa
    -- không nguồn mỗi lần xuất bản từ, và câu ví dụ đang gắn sẽ chặn việc xoá đó. Bản thừa có nghĩa tiếng Việt thì chỉ bỏ
    -- phần tiếng Anh, không mất chữ nào của biên tập viên.
    UPDATE "WordExample" e SET "meaningId" = k.keep_id
    FROM (
      SELECT x."id", first_value(x."id") OVER (PARTITION BY x."meaningEn" ORDER BY (x."dataSourceId" IS NULL), x."id") AS keep_id
      FROM "WordMeaning" x WHERE x."wordId" = new_id AND x."meaningEn" = ANY (r.meanings)
    ) k WHERE e."meaningId" = k."id" AND k."id" <> k.keep_id;
    UPDATE "WordMeaning" m SET "meaningEn" = NULL, "meaningEnNormalized" = NULL, "updatedAt" = CURRENT_TIMESTAMP
    FROM (
      SELECT x."id", first_value(x."id") OVER (PARTITION BY x."meaningEn" ORDER BY (x."dataSourceId" IS NULL), x."id") AS keep_id
      FROM "WordMeaning" x WHERE x."wordId" = new_id AND x."meaningEn" = ANY (r.meanings)
    ) k WHERE m."id" = k."id" AND k."id" <> k.keep_id AND m."meaningVi" IS NOT NULL;
    DELETE FROM "WordMeaning" m USING (
      SELECT x."id", first_value(x."id") OVER (PARTITION BY x."meaningEn" ORDER BY (x."dataSourceId" IS NULL), x."id") AS keep_id
      FROM "WordMeaning" x WHERE x."wordId" = new_id AND x."meaningEn" = ANY (r.meanings)
    ) k WHERE m."id" = k."id" AND k."id" <> k.keep_id;
    INSERT INTO "WordMeaning" ("wordId", "meaningOrder", "meaningEn", "meaningEnNormalized", "dataSourceId", "createdAt", "updatedAt")
    SELECT new_id, row_number() OVER (ORDER BY g.ord) + (SELECT coalesce(max(x."meaningOrder"), 0) FROM "WordMeaning" x WHERE x."wordId" = new_id),
      g.en, g.norm, (SELECT ds."id" FROM "DataSource" ds WHERE ds."code" = 'CC_CEDICT_2026_05_04'),
      CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    FROM unnest(r.meanings, r.normalized) WITH ORDINALITY AS g(en, norm, ord)
    WHERE NOT EXISTS (SELECT 1 FROM "WordMeaning" x WHERE x."wordId" = new_id AND x."meaningEn" = g.en);

    -- Mọi lệnh chuyển dưới đây bỏ qua chỗ dòng mới đã có sẵn cùng bài hay cùng người học (khoá duy nhất).
    UPDATE "LessonWord" lw SET "wordId" = new_id FROM "Lesson" l
    WHERE l."id" = lw."lessonId" AND lw."wordId" = base."id"
      AND (l."slug" LIKE ANY (taught)
        OR (renamed AND l."slug" NOT LIKE 'hsk2-textbook-%' AND l."createdAt" < renamed_at))
      AND NOT EXISTS (SELECT 1 FROM "LessonWord" y WHERE y."lessonId" = lw."lessonId" AND y."wordId" = new_id);

    -- Audio của giáo trình đọc theo bài dạy; audio có trước khi đổi thanh đọc cách đọc cũ. 只.mp3 dùng cho cả hai bài
    -- của giáo trình nên giữ ở cả hai dòng.
    IF EXISTS (
      SELECT 1 FROM "Media" a LEFT JOIN "DataSource" ds ON ds."id" = a."dataSourceId"
      WHERE a."id" = base."audioId"
        AND ((ds."code" = 'HSK20_TEXTBOOK_PO_V1' AND cardinality(taught) > 0) OR (renamed AND a."createdAt" < renamed_at))
    ) THEN
      UPDATE "Word" SET "audioId" = base."audioId" WHERE "id" = new_id AND "audioId" IS NULL;
      UPDATE "Word" SET "audioId" = NULL, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = base."id" AND r.hanzi <> '只';
    END IF;

    CONTINUE WHEN NOT renamed; -- cách đọc người học thấy ở dòng cũ chưa từng đổi

    UPDATE "UserWord" x SET "wordId" = new_id
    WHERE x."wordId" = base."id" AND x."createdAt" < renamed_at
      AND NOT EXISTS (SELECT 1 FROM "UserWord" y WHERE y."userId" = x."userId" AND y."wordId" = new_id);
    -- Thẻ ôn và tiến độ đi cùng từ đang lưu (bỏ lưu rồi lưu lại vẫn dùng thẻ cũ); không còn lưu thì theo ngày tạo thẻ.
    UPDATE "ReviewCard" x SET "wordId" = new_id
    WHERE x."wordId" = base."id"
      AND NOT EXISTS (SELECT 1 FROM "UserWord" u WHERE u."userId" = x."userId" AND u."wordId" = base."id")
      AND (x."createdAt" < renamed_at
        OR EXISTS (SELECT 1 FROM "UserWord" u WHERE u."userId" = x."userId" AND u."wordId" = new_id))
      AND NOT EXISTS (SELECT 1 FROM "ReviewCard" y WHERE y."userId" = x."userId" AND y."wordId" = new_id);
    UPDATE "UserWordProgress" x SET "wordId" = new_id
    WHERE x."wordId" = base."id"
      AND NOT EXISTS (SELECT 1 FROM "UserWord" u WHERE u."userId" = x."userId" AND u."wordId" = base."id")
      AND (x."createdAt" < renamed_at
        OR EXISTS (SELECT 1 FROM "UserWord" u WHERE u."userId" = x."userId" AND u."wordId" = new_id))
      AND NOT EXISTS (SELECT 1 FROM "UserWordProgress" y WHERE y."userId" = x."userId" AND y."wordId" = new_id);
    UPDATE "PronunciationPractice" x SET "wordId" = new_id WHERE x."wordId" = base."id" AND x."createdAt" < renamed_at;
    UPDATE "WordExample" x SET "wordId" = new_id
    WHERE x."wordId" = base."id" AND x."meaningId" IS NULL AND x."createdAt" < renamed_at;
    UPDATE "QuestionWord" x SET "wordId" = new_id FROM "Question" q
    WHERE q."id" = x."questionId" AND x."wordId" = base."id" AND q."createdAt" < renamed_at
      AND NOT EXISTS (SELECT 1 FROM "QuestionWord" y WHERE y."questionId" = x."questionId" AND y."wordId" = new_id);
    -- Lượng từ 只 luôn là zhī (隻).
    UPDATE "WordMeasureWord" x SET "measureWordId" = new_id
    WHERE x."measureWordId" = base."id" AND r.hanzi = '只'
      AND NOT EXISTS (SELECT 1 FROM "WordMeasureWord" y WHERE y."wordId" = x."wordId" AND y."measureWordId" = new_id);
  END LOOP;
END $$;

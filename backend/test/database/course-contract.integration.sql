-- ADR-009 C4 contract (GĐ5 M2.12d): Lesson.courseUnitId NOT NULL, the HSK3_TOPIC
-- unit trigger and the Level rules between Lesson, CourseUnit and Course
-- (BEGIN/ROLLBACK). Self-contained: runs on a fresh and on an upgraded database.
BEGIN;

DO $test$
DECLARE
  level_a INTEGER;
  level_b INTEGER;
  topic_id INTEGER;
  unit_a INTEGER;
  lesson_id INTEGER;
  second_id INTEGER;
  book_id INTEGER;
  book_unit INTEGER;
  rejected BOOLEAN;
  fresh_levels BOOLEAN;
  n INTEGER;
  err_state TEXT;
  err_constraint TEXT;
BEGIN
  IF (SELECT is_nullable FROM information_schema.columns
      WHERE table_name = 'Lesson' AND column_name = 'courseUnitId') <> 'NO' THEN
    RAISE EXCEPTION 'Lesson.courseUnitId is still nullable';
  END IF;
  IF (SELECT column_default FROM information_schema.columns
      WHERE table_name = 'Lesson' AND column_name = 'courseUnitId') <> 'lesson_pending_course_unit()' THEN
    RAISE EXCEPTION 'Lesson.courseUnitId default is not lesson_pending_course_unit()';
  END IF;
  RAISE NOTICE 'ok - Lesson.courseUnitId NOT NULL, default lesson_pending_course_unit()';

  IF EXISTS (SELECT 1 FROM "Lesson" l JOIN "CourseUnit" u ON u.id = l."courseUnitId"
             WHERE l."levelId" IS DISTINCT FROM u."levelId") THEN
    RAISE EXCEPTION 'existing lesson whose Level differs from its unit';
  END IF;
  RAISE NOTICE 'ok - every existing lesson has its unit''s Level';

  -- Two new Levels (Level_code_band_check allows only the HSK codes): a
  -- single-band one not in the database yet, and HSK7_9 when free. An upgraded
  -- database already has every code; it reuses two Levels with an HSK3_TOPIC
  -- unit and skips the unit-creation checks, which the fresh database runs.
  INSERT INTO "Level" (name, code, "orderIndex", "minBand", "maxBand", status, "updatedAt")
  SELECT 'C4 verify A', 'HSK' || b, 970001, b, b, 'published', CURRENT_TIMESTAMP
  FROM generate_series(6, 1, -1) b
  WHERE NOT EXISTS (SELECT 1 FROM "Level" WHERE code = 'HSK' || b)
  LIMIT 1
  RETURNING id INTO level_a;
  INSERT INTO "Level" (name, code, "orderIndex", "minBand", "maxBand", status, "updatedAt")
  SELECT 'C4 verify B', 'HSK7_9', 970002, 7, 9, 'draft', CURRENT_TIMESTAMP
  WHERE NOT EXISTS (SELECT 1 FROM "Level" WHERE code = 'HSK7_9')
  RETURNING id INTO level_b;
  fresh_levels := level_a IS NOT NULL AND level_b IS NOT NULL;
  IF NOT fresh_levels THEN
    SELECT u."levelId" INTO level_a FROM "CourseUnit" u JOIN "Course" c ON c.id = u."courseId"
    WHERE c.code = 'HSK3_TOPIC' ORDER BY u."levelId" LIMIT 1;
    SELECT u."levelId" INTO level_b FROM "CourseUnit" u JOIN "Course" c ON c.id = u."courseId"
    WHERE c.code = 'HSK3_TOPIC' AND u."levelId" <> level_a ORDER BY u."levelId" LIMIT 1;
    IF level_b IS NULL THEN RAISE EXCEPTION 'upgraded database needs two HSK3_TOPIC units'; END IF;
    RAISE NOTICE 'skip - unit creation (every Level code exists here; checked on the fresh database)';
  END IF;

  -- A lesson with only a Level goes into the HSK3_TOPIC unit of that Level,
  -- created (with the course when missing) like content:course:backfill.
  INSERT INTO "Lesson" ("levelId", title, "orderIndex", slug, "updatedAt")
  VALUES (level_a, 'C4 level only', 960001, 'c4-level-only', CURRENT_TIMESTAMP)
  RETURNING id, "courseUnitId" INTO lesson_id, unit_a;
  SELECT c.id INTO topic_id FROM "Course" c WHERE c.code = 'HSK3_TOPIC' AND c.kind = 'topic';
  IF topic_id IS NULL THEN RAISE EXCEPTION 'HSK3_TOPIC missing after the trigger'; END IF;
  PERFORM 1 FROM "CourseUnit" u
  WHERE u.id = unit_a AND u."courseId" = topic_id AND u."levelId" = level_a;
  IF NOT FOUND THEN RAISE EXCEPTION 'lesson not put in the HSK3_TOPIC unit of its Level'; END IF;
  IF fresh_levels THEN
    PERFORM 1 FROM "CourseUnit" u
    WHERE u.id = unit_a AND u."orderIndex" = 970001
      AND u."gradeNumber" = (SELECT "minBand" FROM "Level" WHERE id = level_a)
      AND u.status = 'published' AND u.title = 'C4 verify A';
    IF NOT FOUND THEN RAISE EXCEPTION 'new unit does not mirror its Level like the backfill'; END IF;
  END IF;
  RAISE NOTICE 'ok - lesson with only a Level gets the HSK3_TOPIC unit of the Level';

  INSERT INTO "Lesson" ("levelId", title, "orderIndex", slug, "updatedAt")
  VALUES (level_a, 'C4 level only 2', 960002, 'c4-level-only-2', CURRENT_TIMESTAMP)
  RETURNING id INTO second_id;
  SELECT count(*) INTO n FROM "CourseUnit" WHERE "courseId" = topic_id AND "levelId" = level_a;
  IF n <> 1 OR (SELECT "courseUnitId" FROM "Lesson" WHERE id = second_id) <> unit_a THEN
    RAISE EXCEPTION 'second lesson of the Level did not reuse the unit (% units)', n;
  END IF;
  RAISE NOTICE 'ok - a second lesson of the Level reuses its unit';

  IF fresh_levels THEN
    -- A unit orderIndex already taken moves the new unit to the end.
    UPDATE "Level" SET "orderIndex" = 970003 WHERE id = level_b;
    INSERT INTO "CourseUnit" ("courseId", "orderIndex", title, "levelId", "updatedAt")
    VALUES (topic_id, 970003, 'C4 squatter', level_a, CURRENT_TIMESTAMP);
    INSERT INTO "Lesson" ("levelId", title, "orderIndex", slug, "updatedAt")
    VALUES (level_b, 'C4 level B', 960001, 'c4-level-b', CURRENT_TIMESTAMP)
    RETURNING id INTO lesson_id;
    PERFORM 1 FROM "Lesson" l JOIN "CourseUnit" u ON u.id = l."courseUnitId"
    WHERE l.id = lesson_id AND u."levelId" = level_b AND u."gradeNumber" IS NULL AND u.status = 'draft'
      AND u."orderIndex" = (SELECT max("orderIndex") FROM "CourseUnit" WHERE "courseId" = topic_id);
    IF NOT FOUND THEN RAISE EXCEPTION 'unit with a taken orderIndex not moved to the end'; END IF;
    RAISE NOTICE 'ok - a taken unit orderIndex moves the new unit to the end';
  END IF;

  -- An archived unit of the Level is never reused (final review).
  UPDATE "CourseUnit" SET status = 'archived', "deletedAt" = CURRENT_TIMESTAMP WHERE id = unit_a;
  INSERT INTO "Lesson" ("levelId", title, "orderIndex", slug, "updatedAt")
  VALUES (level_a, 'C4 after archive', 960003, 'c4-after-archive', CURRENT_TIMESTAMP)
  RETURNING id INTO lesson_id;
  PERFORM 1 FROM "Lesson" l JOIN "CourseUnit" u ON u.id = l."courseUnitId"
  WHERE l.id = lesson_id AND u.id <> unit_a AND u."levelId" = level_a AND u."deletedAt" IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'lesson filed in an archived unit'; END IF;
  UPDATE "CourseUnit" SET status = 'published', "deletedAt" = NULL WHERE id = unit_a;
  DELETE FROM "Lesson" WHERE id = lesson_id;
  RAISE NOTICE 'ok - an archived HSK3_TOPIC unit is not reused';

  -- Neither a Level nor a unit: NOT NULL refuses it.
  rejected := false;
  BEGIN
    INSERT INTO "Lesson" ("levelId", title, "orderIndex", slug, "updatedAt")
    VALUES (NULL, 'C4 orphan', 1, 'c4-orphan', CURRENT_TIMESTAMP);
  EXCEPTION WHEN not_null_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'lesson without Level or unit accepted'; END IF;
  rejected := false;
  BEGIN
    UPDATE "Lesson" SET "courseUnitId" = NULL WHERE id = second_id;
  EXCEPTION WHEN not_null_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'unit removed from a lesson'; END IF;
  RAISE NOTICE 'ok - courseUnitId NOT NULL on insert and update';

  -- A lesson's Level is its unit's Level.
  rejected := false;
  BEGIN
    INSERT INTO "Lesson" ("levelId", "courseUnitId", title, "orderIndex", slug, "updatedAt")
    VALUES (level_b, unit_a, 'C4 wrong level', 960098, 'c4-wrong-level', CURRENT_TIMESTAMP);
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'lesson of Level B in a unit of Level A accepted'; END IF;
  rejected := false;
  BEGIN
    UPDATE "Lesson" SET "levelId" = NULL WHERE id = second_id;
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'topic lesson lost its Level'; END IF;
  RAISE NOTICE 'ok - Lesson_level_matches_unit on insert and update';

  -- A textbook unit has no Level; its lessons have none either.
  INSERT INTO "Course" (code, kind, "curriculumVersion", title, "orderIndex", "updatedAt")
  VALUES ('C4_TB_VERIFY', 'textbook', 'HSK_2_0', 'C4 textbook', 970001, CURRENT_TIMESTAMP)
  RETURNING id INTO book_id;
  INSERT INTO "CourseUnit" ("courseId", "orderIndex", title, "updatedAt")
  VALUES (book_id, 1, 'C4 book unit', CURRENT_TIMESTAMP)
  RETURNING id INTO book_unit;
  INSERT INTO "Lesson" ("courseUnitId", title, "orderIndex", slug, "updatedAt")
  VALUES (book_unit, 'C4 book lesson', 1, 'c4-book-lesson', CURRENT_TIMESTAMP);
  rejected := false;
  BEGIN
    INSERT INTO "Lesson" ("levelId", "courseUnitId", title, "orderIndex", slug, "updatedAt")
    VALUES (level_a, book_unit, 'C4 book with level', 960099, 'c4-book-level', CURRENT_TIMESTAMP);
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'levelled lesson in a textbook unit accepted'; END IF;
  RAISE NOTICE 'ok - textbook lesson without Level accepted, with a Level refused';

  rejected := false;
  BEGIN
    INSERT INTO "CourseUnit" ("courseId", "orderIndex", title, "levelId", "updatedAt")
    VALUES (book_id, 2, 'C4 book unit with level', level_a, CURRENT_TIMESTAMP);
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'textbook unit with a Level accepted'; END IF;
  rejected := false;
  BEGIN
    INSERT INTO "CourseUnit" ("courseId", "orderIndex", title, "updatedAt")
    VALUES (topic_id, 970999, 'C4 topic unit without level', CURRENT_TIMESTAMP);
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'topic unit without a Level accepted'; END IF;
  RAISE NOTICE 'ok - CourseUnit_level_matches_kind on insert';

  rejected := false;
  BEGIN
    UPDATE "CourseUnit" SET "levelId" = level_b WHERE id = unit_a;
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'Level of a unit with lessons changed'; END IF;
  INSERT INTO "CourseUnit" ("courseId", "orderIndex", title, "levelId", "updatedAt")
  VALUES (topic_id, 970100, 'C4 empty unit', level_a, CURRENT_TIMESTAMP)
  RETURNING id INTO book_unit;
  UPDATE "CourseUnit" SET "levelId" = level_b WHERE id = book_unit;
  RAISE NOTICE 'ok - a unit with lessons keeps its Level, an empty one may change it';

  rejected := false;
  BEGIN
    UPDATE "Course" SET kind = 'textbook' WHERE id = topic_id;
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'topic course with levelled units turned textbook'; END IF;
  -- With HSK3_TOPIC live the one-topic index refuses first (F5, below); archive
  -- it for a moment so only the unit rule is left to refuse.
  UPDATE "Course" SET "deletedAt" = CURRENT_TIMESTAMP WHERE id = topic_id;
  rejected := false;
  BEGIN
    UPDATE "Course" SET kind = 'topic' WHERE id = book_id;
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  UPDATE "Course" SET "deletedAt" = NULL WHERE id = topic_id;
  IF NOT rejected THEN RAISE EXCEPTION 'textbook course with a unit without Level turned topic'; END IF;
  RAISE NOTICE 'ok - Course_kind_matches_units';

  -- GĐ5-CLOSE F5: one live topic course. A second one, created or turned
  -- topic, hits Course_one_topic_key; an archived one does not count.
  err_constraint := NULL;
  BEGIN
    INSERT INTO "Course" (code, kind, "curriculumVersion", title, "orderIndex", "updatedAt")
    VALUES ('C4_TOPIC_2', 'topic', 'HSK_3_0', 'C4 second topic', 970201, CURRENT_TIMESTAMP);
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS err_constraint = CONSTRAINT_NAME;
  END;
  IF err_constraint IS DISTINCT FROM 'Course_one_topic_key' THEN
    RAISE EXCEPTION 'second live topic course accepted (constraint %)', err_constraint;
  END IF;
  err_constraint := NULL;
  BEGIN
    INSERT INTO "Course" (code, kind, "curriculumVersion", title, "orderIndex", "updatedAt")
    VALUES ('C4_SPEC_VERIFY', 'specialty', 'HSK_3_0', 'C4 specialty', 970202, CURRENT_TIMESTAMP);
    UPDATE "Course" SET kind = 'topic' WHERE code = 'C4_SPEC_VERIFY';
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS err_constraint = CONSTRAINT_NAME;
  END;
  IF err_constraint IS DISTINCT FROM 'Course_one_topic_key' THEN
    RAISE EXCEPTION 'course turned into a second live topic course (constraint %)', err_constraint;
  END IF;
  INSERT INTO "Course" (code, kind, "curriculumVersion", title, "orderIndex", "updatedAt", "deletedAt")
  VALUES ('C4_TOPIC_OLD', 'topic', 'HSK_3_0', 'C4 archived topic', 970203, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
  RAISE NOTICE 'ok - Course_one_topic_key: one live topic course, archived ones aside';

  -- GĐ5-CLOSE F9: HSK3_TOPIC archived, a lesson with only a Level (no live unit)
  -- is refused with a named check_violation, not a bare NOT NULL.
  UPDATE "Course" SET "deletedAt" = CURRENT_TIMESTAMP WHERE id = topic_id;
  err_state := NULL;
  err_constraint := NULL;
  BEGIN
    INSERT INTO "Lesson" ("levelId", title, "orderIndex", slug, "updatedAt")
    VALUES (level_a, 'C4 topic archived', 960200, 'c4-topic-archived', CURRENT_TIMESTAMP);
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS err_state = RETURNED_SQLSTATE, err_constraint = CONSTRAINT_NAME;
  END;
  UPDATE "Course" SET "deletedAt" = NULL WHERE id = topic_id;
  IF err_state IS DISTINCT FROM '23514' OR err_constraint IS DISTINCT FROM 'Lesson_topic_course_live' THEN
    RAISE EXCEPTION 'lesson under an archived HSK3_TOPIC: % %', err_state, err_constraint;
  END IF;
  RAISE NOTICE 'ok - archived HSK3_TOPIC refuses a lesson with Lesson_topic_course_live';
END
$test$;

ROLLBACK;

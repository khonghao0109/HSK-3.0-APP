-- ADR-009 C4 contract (GĐ5 M2.12d): every lesson belongs to a course unit, and
-- a lesson's Level is its unit's Level (a topic unit has a Level, any other
-- unit has none), so "a lesson of a topic course has a levelId" holds in the DB.
-- Forward-only (runbook §44). Run `npm run content:course:backfill` first.

-- 1. Preflight: stop with a readable message instead of a bare constraint error.
DO $preflight$
DECLARE
  without_unit BIGINT;
  level_mismatch BIGINT;
  bad_units BIGINT;
  live_topics BIGINT;
BEGIN
  SELECT count(*) INTO without_unit FROM "Lesson" WHERE "courseUnitId" IS NULL;
  IF without_unit > 0 THEN
    RAISE EXCEPTION 'C4 preflight: % lesson(s) without a course unit; run npm run content:course:backfill first (runbook §34, §44)', without_unit;
  END IF;
  SELECT count(*) INTO level_mismatch
  FROM "Lesson" l JOIN "CourseUnit" u ON u.id = l."courseUnitId"
  WHERE l."levelId" IS DISTINCT FROM u."levelId";
  IF level_mismatch > 0 THEN
    RAISE EXCEPTION 'C4 preflight: % lesson(s) whose Level differs from their unit''s Level', level_mismatch;
  END IF;
  SELECT count(*) INTO bad_units
  FROM "CourseUnit" u JOIN "Course" c ON c.id = u."courseId"
  WHERE (c.kind = 'topic') <> (u."levelId" IS NOT NULL);
  IF bad_units > 0 THEN
    RAISE EXCEPTION 'C4 preflight: % unit(s) break "a topic unit has a Level, another unit has none"', bad_units;
  END IF;
  -- GĐ5-CLOSE F5: one live topic course (index Course_one_topic_key below).
  SELECT count(*) INTO live_topics FROM "Course" WHERE kind = 'topic' AND "deletedAt" IS NULL;
  IF live_topics > 1 THEN
    RAISE EXCEPTION 'C4 preflight: % live topic course(s), at most 1 allowed; archive the extra ones first (runbook §44)', live_topics;
  END IF;
END
$preflight$;

-- 2. Column default: a lesson created with only a Level is pending (NULL) until
-- the BEFORE INSERT trigger below puts it in the HSK3_TOPIC unit of that Level.
-- Prisma maps it as @default(dbgenerated("lesson_pending_course_unit()")).
CREATE FUNCTION lesson_pending_course_unit() RETURNS INTEGER
  LANGUAGE sql IMMUTABLE AS $$ SELECT NULL::INTEGER $$;

-- 3. Same rule as content:course:backfill (ADR-009 C2), one lesson at a time:
-- find the live HSK3_TOPIC unit of the Level, creating the course (published)
-- and the unit (status of the Level) when they are missing. An archived unit
-- is never reused (a new one is made); a unit orderIndex that is taken moves
-- to the end instead of failing.
CREATE FUNCTION lesson_assign_topic_unit() RETURNS TRIGGER
  LANGUAGE plpgsql AS $$
DECLARE
  topic_id INTEGER;
  unit_id INTEGER;
BEGIN
  IF NEW."courseUnitId" IS NOT NULL OR NEW."levelId" IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT u.id INTO unit_id
  FROM "CourseUnit" u JOIN "Course" c ON c.id = u."courseId"
  WHERE c.code = 'HSK3_TOPIC' AND u."levelId" = NEW."levelId"
    AND u."deletedAt" IS NULL AND c."deletedAt" IS NULL
  ORDER BY u.id LIMIT 1;
  IF unit_id IS NULL THEN
    -- One creator at a time: two first lessons of different Levels must not
    -- both pick the same free orderIndex (final review).
    PERFORM pg_advisory_xact_lock(hashtext('lesson_assign_topic_unit'));
    -- GĐ5-CLOSE F4: the lock holder before us may have made this very unit
    -- (first lessons of one Level at once): look again before creating.
    SELECT u.id INTO unit_id
    FROM "CourseUnit" u JOIN "Course" c ON c.id = u."courseId"
    WHERE c.code = 'HSK3_TOPIC' AND u."levelId" = NEW."levelId"
      AND u."deletedAt" IS NULL AND c."deletedAt" IS NULL
    ORDER BY u.id LIMIT 1;
  END IF;
  IF unit_id IS NULL THEN
    INSERT INTO "Course" (code, kind, "curriculumVersion", title, "orderIndex", status, "publishedAt", "updatedAt")
    SELECT 'HSK3_TOPIC', 'topic', 'HSK_3_0', 'Chủ đề HSK 3.0',
           CASE WHEN EXISTS (SELECT 1 FROM "Course" WHERE "orderIndex" = 1)
                THEN (SELECT max("orderIndex") + 1 FROM "Course") ELSE 1 END,
           'published', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
    -- Any conflict: the code (live or archived) or Course_one_topic_key.
    ON CONFLICT DO NOTHING;
    SELECT id INTO topic_id FROM "Course" WHERE code = 'HSK3_TOPIC' AND "deletedAt" IS NULL;
    IF topic_id IS NULL THEN
      -- GĐ5-CLOSE F9: HSK3_TOPIC archived (or another topic course is the
      -- live one): a named check_violation the CMS maps, not a bare NOT NULL.
      -- The constraint name is in the text too: Prisma passes on only the message.
      RAISE EXCEPTION 'Lesson_topic_course_live: a lesson of Level % needs the live HSK3_TOPIC course', NEW."levelId"
        USING ERRCODE = 'check_violation', CONSTRAINT = 'Lesson_topic_course_live';
    END IF;
    INSERT INTO "CourseUnit" ("courseId", "orderIndex", "gradeNumber", title, "levelId", status, "updatedAt")
    SELECT topic_id,
           CASE WHEN EXISTS (
                  SELECT 1 FROM "CourseUnit" x WHERE x."courseId" = topic_id AND x."orderIndex" = l."orderIndex")
                THEN (SELECT max(x."orderIndex") + 1 FROM "CourseUnit" x WHERE x."courseId" = topic_id)
                ELSE l."orderIndex" END,
           CASE WHEN l."minBand" = l."maxBand" THEN l."minBand" END,
           l.name, l.id, l.status, CURRENT_TIMESTAMP
    FROM "Level" l WHERE l.id = NEW."levelId"
    ON CONFLICT DO NOTHING;
    -- Read again: a concurrent insert may have created the unit first.
    SELECT u.id INTO unit_id
    FROM "CourseUnit" u JOIN "Course" c ON c.id = u."courseId"
    WHERE c.code = 'HSK3_TOPIC' AND u."levelId" = NEW."levelId"
      AND u."deletedAt" IS NULL AND c."deletedAt" IS NULL
    ORDER BY u.id LIMIT 1;
  END IF;
  -- Still NULL (no such Level): NOT NULL refuses the row.
  NEW."courseUnitId" := unit_id;
  RETURN NEW;
END
$$;

CREATE TRIGGER "Lesson_assign_topic_unit"
  BEFORE INSERT ON "Lesson"
  FOR EACH ROW EXECUTE FUNCTION lesson_assign_topic_unit();

-- 4. A lesson's Level is its unit's Level.
CREATE FUNCTION lesson_level_matches_unit() RETURNS TRIGGER
  LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "CourseUnit" u
    WHERE u.id = NEW."courseUnitId" AND u."levelId" IS DISTINCT FROM NEW."levelId"
  ) THEN
    RAISE EXCEPTION 'Lesson % Level % differs from the Level of unit %', NEW.id, NEW."levelId", NEW."courseUnitId"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'Lesson_level_matches_unit';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER "Lesson_level_matches_unit"
  AFTER INSERT OR UPDATE OF "levelId", "courseUnitId" ON "Lesson"
  DEFERRABLE INITIALLY IMMEDIATE
  FOR EACH ROW EXECUTE FUNCTION lesson_level_matches_unit();

-- 5. A topic unit has a Level, any other unit has none; a unit with lessons
-- keeps its Level (same rules as the CMS: COURSE_UNIT_LEVEL_REQUIRED,
-- COURSE_UNIT_LEVEL_NOT_ALLOWED, COURSE_UNIT_HAS_LESSONS).
CREATE FUNCTION course_unit_level_matches_kind() RETURNS TRIGGER
  LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "Course" c
    WHERE c.id = NEW."courseId" AND (c.kind = 'topic') <> (NEW."levelId" IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Unit % Level % does not fit the kind of course %', NEW.id, NEW."levelId", NEW."courseId"
      USING ERRCODE = 'check_violation', CONSTRAINT = 'CourseUnit_level_matches_kind';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW."levelId" IS DISTINCT FROM OLD."levelId"
     AND EXISTS (SELECT 1 FROM "Lesson" WHERE "courseUnitId" = NEW.id) THEN
    RAISE EXCEPTION 'Unit % has lessons, its Level cannot change', NEW.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'CourseUnit_level_fixed_with_lessons';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER "CourseUnit_level_matches_kind"
  AFTER INSERT OR UPDATE OF "levelId", "courseId" ON "CourseUnit"
  DEFERRABLE INITIALLY IMMEDIATE
  FOR EACH ROW EXECUTE FUNCTION course_unit_level_matches_kind();

-- 6. Changing a course's kind must keep the unit rule.
CREATE FUNCTION course_kind_matches_units() RETURNS TRIGGER
  LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "CourseUnit" u
    WHERE u."courseId" = NEW.id AND (NEW.kind = 'topic') <> (u."levelId" IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Course % kind % does not fit its units', NEW.id, NEW.kind
      USING ERRCODE = 'check_violation', CONSTRAINT = 'CourseUnit_level_matches_kind';
  END IF;
  RETURN NULL;
END
$$;

CREATE CONSTRAINT TRIGGER "Course_kind_matches_units"
  AFTER UPDATE OF kind ON "Course"
  DEFERRABLE INITIALLY IMMEDIATE
  FOR EACH ROW EXECUTE FUNCTION course_kind_matches_units();

-- 7. Contract.
ALTER TABLE "Lesson" ALTER COLUMN "courseUnitId" SET DEFAULT lesson_pending_course_unit();
ALTER TABLE "Lesson" ALTER COLUMN "courseUnitId" SET NOT NULL;

-- GĐ5-CLOSE F5: at most one live topic course, so "two topic courses share a
-- Level" (Home, ADR-009 §4) cannot happen. Partial index: SQL only, outside
-- Prisma's model like the other partial unique indexes (runbook §44).
CREATE UNIQUE INDEX "Course_one_topic_key" ON "Course" (kind)
  WHERE kind = 'topic' AND "deletedAt" IS NULL;

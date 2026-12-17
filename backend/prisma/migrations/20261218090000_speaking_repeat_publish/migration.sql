-- Q531: speaking_repeat can be published, with one ready audio Media (the sample
-- sentence) like listening_choice and dictation. Widens the media scope CHECK
-- and the trigger function from 20261211090100_dictation_audio_scope; the rest
-- of the function body is unchanged (messages keep the word "listening").
ALTER TABLE "LessonExercise"
  DROP CONSTRAINT "LessonExercise_media_type_scope_check",
  ADD CONSTRAINT "LessonExercise_media_type_scope_check"
    CHECK ("mediaId" IS NULL OR type IN ('listening_choice', 'dictation', 'speaking_repeat'));

CREATE OR REPLACE FUNCTION hsk_check_lesson_exercise_publish_readiness()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  media_type "MediaType";
  media_status "MediaProcessingStatus";
  media_deleted_at TIMESTAMP(3);
  media_url TEXT;
BEGIN
  IF NEW.status <> 'published' THEN
    RETURN NEW;
  END IF;

  IF NEW."publishedAt" IS NULL THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      CONSTRAINT = 'LessonExercise_publish_readiness',
      MESSAGE = 'LessonExercise publish readiness violation: publishedAt is required.';
  END IF;

  IF NEW.type IN ('listening_choice', 'dictation', 'speaking_repeat') THEN
    IF NEW."mediaId" IS NULL THEN
      RAISE EXCEPTION USING
        ERRCODE = '23514',
        CONSTRAINT = 'LessonExercise_publish_readiness',
        MESSAGE = 'LessonExercise publish readiness violation: listening audio is required.';
    END IF;

    SELECT type, "processingStatus", "deletedAt", url
      INTO media_type, media_status, media_deleted_at, media_url
    FROM "Media"
    WHERE id = NEW."mediaId"
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION USING
        ERRCODE = '23514',
        CONSTRAINT = 'LessonExercise_publish_readiness',
        MESSAGE = 'LessonExercise publish readiness violation: listening media is unavailable.';
    END IF;

    IF media_type <> 'audio'
      OR media_status <> 'ready'
      OR media_deleted_at IS NOT NULL
      OR char_length(media_url) = 0
      OR media_url ~ '[[:space:]]'
    THEN
      RAISE EXCEPTION USING
        ERRCODE = '23514',
        CONSTRAINT = 'LessonExercise_publish_readiness',
        MESSAGE = 'LessonExercise publish readiness violation: listening media is not ready audio.';
    END IF;
  END IF;

  RETURN NEW;
END
$$;

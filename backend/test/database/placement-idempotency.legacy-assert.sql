-- M2.3a Pha A: legacy rows survive the migration unchanged, with a NULL key.
\set ON_ERROR_STOP 1
DO $$
BEGIN
  IF (SELECT count(*) FROM "PlacementAttempt") <> 4 THEN
    RAISE EXCEPTION 'expected 4 legacy attempts';
  END IF;
  IF (SELECT count(*) FROM "PlacementAttempt" WHERE "idempotencyKey" IS NOT NULL) <> 0 THEN
    RAISE EXCEPTION 'legacy attempts got a key';
  END IF;
  IF (SELECT string_agg(status::text || ':' || coalesce(score::text, '-'), ',' ORDER BY id)
      FROM "PlacementAttempt") <> 'completed:5,completed:7,in_progress:-,abandoned:-' THEN
    RAISE EXCEPTION 'legacy attempts changed';
  END IF;
  RAISE NOTICE 'ok - 4 legacy attempts unchanged, key NULL';
END $$;

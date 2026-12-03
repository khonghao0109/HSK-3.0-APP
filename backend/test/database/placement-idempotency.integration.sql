-- M2.3a Pha A: constraints of 20261203120000_placement_attempt_idempotency.
-- Runs inside BEGIN/ROLLBACK; every rejected case uses a SAVEPOINT.
\set ON_ERROR_STOP 1
BEGIN;

INSERT INTO "User" (email, password, status, "updatedAt")
  VALUES ('m23a-it@example.invalid', 'x', 'active', CURRENT_TIMESTAMP);
INSERT INTO "User" (email, password, status, "updatedAt")
  VALUES ('m23a-it-other@example.invalid', 'x', 'active', CURRENT_TIMESTAMP);

DO $$
DECLARE
  u int := (SELECT id FROM "User" WHERE email = 'm23a-it@example.invalid');
  o int := (SELECT id FROM "User" WHERE email = 'm23a-it-other@example.invalid');
  rejected boolean;
BEGIN
  -- one in_progress per user
  INSERT INTO "PlacementAttempt" ("userId", status, "idempotencyKey", "updatedAt")
    VALUES (u, 'in_progress', 'k1', CURRENT_TIMESTAMP);
  BEGIN
    INSERT INTO "PlacementAttempt" ("userId", status, "idempotencyKey", "updatedAt")
      VALUES (u, 'in_progress', 'k2', CURRENT_TIMESTAMP);
    rejected := false;
  EXCEPTION WHEN unique_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'second in_progress for one user was accepted'; END IF;
  RAISE NOTICE 'ok - second in_progress rejected';

  -- completed/abandoned rows do not count
  INSERT INTO "PlacementAttempt" ("userId", status, "idempotencyKey", "completedAt", "updatedAt")
    VALUES (u, 'completed', 'k3', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
           (u, 'abandoned', 'k4', NULL, CURRENT_TIMESTAMP);
  RAISE NOTICE 'ok - completed and abandoned beside one in_progress';

  -- another user may have its own in_progress and reuse the same key
  INSERT INTO "PlacementAttempt" ("userId", status, "idempotencyKey", "updatedAt")
    VALUES (o, 'in_progress', 'k1', CURRENT_TIMESTAMP);
  RAISE NOTICE 'ok - other user: own in_progress and same key';

  -- key unique per user
  BEGIN
    INSERT INTO "PlacementAttempt" ("userId", status, "idempotencyKey", "updatedAt")
      VALUES (u, 'abandoned', 'k1', CURRENT_TIMESTAMP);
    rejected := false;
  EXCEPTION WHEN unique_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'duplicate (userId, idempotencyKey) was accepted'; END IF;
  RAISE NOTICE 'ok - duplicate key per user rejected';

  -- NULL keys never collide (legacy rows)
  INSERT INTO "PlacementAttempt" ("userId", status, "updatedAt")
    VALUES (u, 'abandoned', CURRENT_TIMESTAMP), (u, 'abandoned', CURRENT_TIMESTAMP);
  RAISE NOTICE 'ok - many NULL keys';

  -- finishing the in_progress row frees the slot
  UPDATE "PlacementAttempt" SET status = 'completed', "completedAt" = CURRENT_TIMESTAMP WHERE "userId" = u AND status = 'in_progress';
  INSERT INTO "PlacementAttempt" ("userId", status, "idempotencyKey", "updatedAt")
    VALUES (u, 'in_progress', 'k5', CURRENT_TIMESTAMP);
  RAISE NOTICE 'ok - new in_progress after completing the old one';
END $$;

ROLLBACK;

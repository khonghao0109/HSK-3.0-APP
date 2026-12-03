-- M2.3a Pha A: PlacementAttempt rows written before 20261203120000_placement_attempt_idempotency.
-- One user with two completed attempts and one in_progress, one user with one abandoned.
INSERT INTO "User" (email, password, status, "updatedAt") VALUES
  ('m23a-legacy-a@example.invalid', 'x', 'active', CURRENT_TIMESTAMP),
  ('m23a-legacy-b@example.invalid', 'x', 'active', CURRENT_TIMESTAMP);
INSERT INTO "PlacementAttempt" ("userId", status, score, "completedAt", "updatedAt")
SELECT id, s.status::"PlacementAttemptStatus", s.score,
  CASE WHEN s.status = 'completed' THEN CURRENT_TIMESTAMP END, CURRENT_TIMESTAMP
FROM "User", (VALUES ('completed', 5), ('completed', 7), ('in_progress', NULL)) AS s(status, score)
WHERE email = 'm23a-legacy-a@example.invalid';
INSERT INTO "PlacementAttempt" ("userId", status, "updatedAt")
SELECT id, 'abandoned', CURRENT_TIMESTAMP FROM "User" WHERE email = 'm23a-legacy-b@example.invalid';

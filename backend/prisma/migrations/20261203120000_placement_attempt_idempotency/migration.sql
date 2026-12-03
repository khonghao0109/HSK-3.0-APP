-- M2.3a Pha A (docs/product/placement-spec.md §3.2): chỉ thêm, không đổi hay xoá dữ liệu cũ.
--
-- 1. `idempotencyKey` cho `POST /onboarding/placements`, unique theo user như các model khác.
--    Cột nullable: bài cũ giữ `NULL`, mà Postgres coi các NULL là khác nhau, nên không đụng.
-- 2. Partial unique: mỗi user tối đa một bài `in_progress`. Khoá row `User` ở service là
--    tầng chính; index chặn mọi writer đi vòng. Preflight (runbook §38): nếu có user mang hơn
--    một bài `in_progress` thì migration này dừng ở CREATE INDEX, cần xử lý tay trước.
-- Hết hạn 24 giờ tính từ `startedAt` (§1.2), không cần cột mới; `abandoned` đã có trong enum.

ALTER TABLE "PlacementAttempt" ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "PlacementAttempt_userId_idempotencyKey_key"
  ON "PlacementAttempt"("userId", "idempotencyKey");

CREATE UNIQUE INDEX "PlacementAttempt_one_in_progress_per_user_key"
  ON "PlacementAttempt"("userId")
  WHERE "status" = 'in_progress';

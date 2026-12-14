-- M5.8 (Q480): link "Tắt nhắc nhở" một chạm trong email nhắc học. Chỉ lưu sha256 (hex)
-- của token; token thô chỉ nằm trong email. Additive thuần: một cột nullable, một unique
-- index. Dòng cũ có NULL (Postgres coi NULL khác nhau nên unique không đụng dữ liệu cũ),
-- email cũ giữ link Hồ sơ. Không backfill. Rollback: forward-only (app cũ không đọc cột).
ALTER TABLE "StudyReminderDispatch" ADD COLUMN "optOutTokenHash" TEXT;

CREATE UNIQUE INDEX "StudyReminderDispatch_optOutTokenHash_key"
  ON "StudyReminderDispatch"("optOutTokenHash");

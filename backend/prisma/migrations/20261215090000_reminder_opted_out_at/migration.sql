-- M5.5 (Q495): số lượt tắt nhắc học một chạm trên dashboard admin. Ghi lúc link trong email
-- thật sự tắt lời nhắc (bấm lại không ghi thêm). Additive thuần: một cột nullable, không
-- backfill (lượt tắt trước migration không đếm được). Dòng giữ 35 ngày như trước.
-- Rollback: forward-only (app cũ không đọc cột).
ALTER TABLE "StudyReminderDispatch" ADD COLUMN "optedOutAt" TIMESTAMP(3);

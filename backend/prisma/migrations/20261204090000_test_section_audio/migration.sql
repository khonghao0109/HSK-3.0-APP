-- M4.6c (Q387, PO 04/12/2026): mỗi đề có một file mp3 cho cả phần Nghe.
--
-- Expand-only: một cột nullable, một index, một FK. Không backfill; đề đã có giữ
-- nguyên. Đề có phần Nghe chưa gắn audio bị cổng xuất bản/bắt đầu thi từ chối ở
-- tầng ứng dụng (`section_audio_required`), không phải ở DB.

ALTER TABLE "TestSection" ADD COLUMN "audioId" INTEGER;

CREATE INDEX "TestSection_audioId_idx" ON "TestSection"("audioId");

ALTER TABLE "TestSection"
  ADD CONSTRAINT "TestSection_audioId_fkey"
  FOREIGN KEY ("audioId") REFERENCES "Media"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

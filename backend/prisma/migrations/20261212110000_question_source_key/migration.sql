-- M5.4 nhập câu hỏi (Q99/Q114): mã nguồn ổn định của câu hỏi trong một DataSource.
-- Additive thuần: một cột nullable, một CHECK (như LessonExercise_sourceKey_check),
-- một unique index. Câu cũ có "sourceKey" NULL; Postgres coi NULL là khác nhau nên
-- unique không đụng dữ liệu cũ. Không backfill. Rollback: forward-only (app cũ không đọc cột).
ALTER TABLE "Question" ADD COLUMN "sourceKey" TEXT;

ALTER TABLE "Question" ADD CONSTRAINT "Question_sourceKey_check"
  CHECK (
    "sourceKey" IS NULL
    OR (
      "dataSourceId" IS NOT NULL
      AND char_length("sourceKey") BETWEEN 1 AND 128
      AND "sourceKey" = btrim("sourceKey")
      AND "sourceKey" !~ '[[:space:]]'
    )
  );

CREATE UNIQUE INDEX "Question_dataSourceId_sourceKey_key"
  ON "Question"("dataSourceId", "sourceKey");

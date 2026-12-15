-- M5.6, M5.7 (Q496, Q519): báo lỗi nội dung và khiếu nại (runbook §58).
-- Additive thuần: ba enum, hai bảng rỗng. Không backfill, không preflight,
-- không đụng bảng cũ. Rollback: forward-only (app cũ không đọc hai bảng này).

-- CreateEnum
CREATE TYPE "ContentReportCategory" AS ENUM ('wrong_meaning', 'wrong_pinyin', 'audio_problem', 'inappropriate', 'wrong_answer', 'copyright', 'other');

-- CreateEnum
CREATE TYPE "ContentReportStatus" AS ENUM ('new', 'in_progress', 'resolved', 'rejected');

-- CreateEnum
CREATE TYPE "ContentReportOutcome" AS ENUM ('fixed', 'not_an_error', 'duplicate', 'cannot_reproduce', 'removed');

-- CreateTable
CREATE TABLE "ContentReport" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "targetType" "ContentEntityType" NOT NULL,
    "targetId" INTEGER NOT NULL,
    "contentVersion" INTEGER NOT NULL,
    "targetLabel" TEXT NOT NULL,
    "category" "ContentReportCategory" NOT NULL,
    "description" TEXT,
    "status" "ContentReportStatus" NOT NULL DEFAULT 'new',
    "outcome" "ContentReportOutcome",
    "reply" TEXT,
    "handledById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstResponseDueAt" TIMESTAMP(3) NOT NULL,
    "resolveDueAt" TIMESTAMP(3) NOT NULL,
    "firstRespondedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentReportAppeal" (
    "id" SERIAL NOT NULL,
    "reportId" INTEGER NOT NULL,
    "reason" TEXT,
    "status" "ContentReportStatus" NOT NULL DEFAULT 'new',
    "outcome" "ContentReportOutcome",
    "reply" TEXT,
    "handledById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "firstResponseDueAt" TIMESTAMP(3) NOT NULL,
    "resolveDueAt" TIMESTAMP(3) NOT NULL,
    "firstRespondedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentReportAppeal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContentReport_status_targetType_targetId_category_idx" ON "ContentReport"("status", "targetType", "targetId", "category");

-- CreateIndex
CREATE INDEX "ContentReport_userId_createdAt_idx" ON "ContentReport"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ContentReportAppeal_reportId_key" ON "ContentReportAppeal"("reportId");

-- CreateIndex
CREATE INDEX "ContentReportAppeal_status_idx" ON "ContentReportAppeal"("status");

-- AddForeignKey
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentReportAppeal" ADD CONSTRAINT "ContentReportAppeal_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "ContentReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentReportAppeal" ADD CONSTRAINT "ContentReportAppeal_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- SQL-only dưới đây: Prisma không biểu diễn được.

-- Một báo cáo đang mở cho mỗi (người, nội dung, loại).
CREATE UNIQUE INDEX "ContentReport_one_open_per_user_target_key"
  ON "ContentReport"("userId", "targetType", "targetId", "category")
  WHERE "status" IN ('new', 'in_progress');

ALTER TABLE "ContentReport"
  ADD CONSTRAINT "ContentReport_targetType_check"
    CHECK ("targetType" IN ('word', 'lesson', 'question', 'video')),
  ADD CONSTRAINT "ContentReport_text_length_check"
    CHECK (char_length("description") <= 1000 AND char_length("reply") <= 1000),
  -- Đóng thì phải có kết quả và giờ đóng; đang mở thì không có cả hai.
  ADD CONSTRAINT "ContentReport_closed_check"
    CHECK (("status" IN ('resolved', 'rejected')) = ("closedAt" IS NOT NULL)
       AND ("closedAt" IS NOT NULL) = ("outcome" IS NOT NULL)),
  -- Từ chối bắt buộc có câu trả lời.
  ADD CONSTRAINT "ContentReport_rejected_reply_check"
    CHECK ("status" <> 'rejected' OR btrim(coalesce("reply", '')) <> '');

ALTER TABLE "ContentReportAppeal"
  ADD CONSTRAINT "ContentReportAppeal_text_length_check"
    CHECK (char_length("reason") <= 1000 AND char_length("reply") <= 1000),
  ADD CONSTRAINT "ContentReportAppeal_closed_check"
    CHECK (("status" IN ('resolved', 'rejected')) = ("closedAt" IS NOT NULL)
       AND ("closedAt" IS NOT NULL) = ("outcome" IS NOT NULL)),
  ADD CONSTRAINT "ContentReportAppeal_rejected_reply_check"
    CHECK ("status" <> 'rejected' OR btrim(coalesce("reply", '')) <> '');

-- M5.4 hẹn giờ xuất bản (backend). Additive thuần: một enum mới, một bảng mới, không đụng bảng cũ.
-- Job pg-boss `cms.scheduled-publish` (ADR-008, không thêm queue mới) đọc bảng này và gọi lại đúng
-- hàm publish hiện có. Không backfill. Rollback: forward-only (bảng rỗng vô hại với app cũ).
CREATE TYPE "ScheduledPublishStatus" AS ENUM ('pending', 'done', 'failed', 'cancelled');

CREATE TABLE "ScheduledPublish" (
    "id" SERIAL NOT NULL,
    "entityType" "ContentEntityType" NOT NULL,
    "entityId" INTEGER NOT NULL,
    "revisionId" INTEGER,
    "expectedUpdatedAt" TIMESTAMP(3),
    "publishAt" TIMESTAMP(3) NOT NULL,
    "status" "ScheduledPublishStatus" NOT NULL DEFAULT 'pending',
    "requestedById" INTEGER NOT NULL,
    "lastError" JSONB,
    -- Số lượt job lỗi hạ tầng; tới trần thì lịch thành `failed` thay vì chạy lại mãi.
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduledPublish_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ScheduledPublish_status_publishAt_idx" ON "ScheduledPublish"("status", "publishAt");
CREATE INDEX "ScheduledPublish_entityType_entityId_createdAt_idx" ON "ScheduledPublish"("entityType", "entityId", "createdAt");
CREATE INDEX "ScheduledPublish_requestedById_idx" ON "ScheduledPublish"("requestedById");

-- Mỗi nội dung chỉ có một lịch đang chờ; Prisma không biểu diễn được partial index.
CREATE UNIQUE INDEX "ScheduledPublish_one_pending_per_entity_key"
  ON "ScheduledPublish"("entityType", "entityId") WHERE "status" = 'pending';

ALTER TABLE "ScheduledPublish" ADD CONSTRAINT "ScheduledPublish_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

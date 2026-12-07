-- M7.4c3 (ADR-010 §5, docs/ai/chat-spec.md §5, §8): the database kill switch of
-- the AI chat. One row at most (`id = 1`); no row means the default state
-- (enabled, not blocked). System state, not learner data: it is neither
-- exported nor touched by account anonymization. Additive only: one new table,
-- no existing table or row is changed, so there is no backfill and no preflight.

-- CreateTable
CREATE TABLE "AiRuntimeState" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "reason" TEXT,
    "blockedUntil" TIMESTAMP(3),
    "updatedById" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiRuntimeState_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "AiRuntimeState" ADD CONSTRAINT "AiRuntimeState_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity rules Prisma cannot express.
ALTER TABLE "AiRuntimeState"
  ADD CONSTRAINT "AiRuntimeState_single_row_check" CHECK ("id" = 1),
  ADD CONSTRAINT "AiRuntimeState_reason_length_check" CHECK ("reason" IS NULL OR char_length("reason") <= 500);

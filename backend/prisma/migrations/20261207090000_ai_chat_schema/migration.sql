-- M7.4c2 (ADR-010, docs/ai/chat-spec.md §1.1, §4, §8): tables of the AI chat in
-- the core database. `AiRuntimeState` (kill switch, chat-spec §5) belongs to the
-- gateway and comes with M7.4c3. Additive only: six new tables and five enums, no existing
-- table or row is changed, so there is no backfill and no preflight.
-- All of it is learner-owned chat data: account anonymization hard-deletes it
-- (anonymize-account.job.ts) and the data export includes it.

-- CreateEnum
CREATE TYPE "AiAccessKind" AS ENUM ('internal_test', 'committee_demo');

-- CreateEnum
CREATE TYPE "AiConversationKind" AS ENUM ('assistant', 'roleplay', 'explain', 'coach');

-- CreateEnum
CREATE TYPE "AiMessageRole" AS ENUM ('user', 'model');

-- CreateEnum
CREATE TYPE "AiTurnStatus" AS ENUM ('reserved', 'answered', 'refunded');

-- CreateEnum
CREATE TYPE "AiFeedbackRating" AS ENUM ('helpful', 'unclear', 'report');

-- CreateTable
CREATE TABLE "AiChatAccess" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "kind" "AiAccessKind" NOT NULL,
    "grantedById" INTEGER NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "tutorEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiChatAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiConversation" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "kind" "AiConversationKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiMessage" (
    "id" SERIAL NOT NULL,
    "conversationId" INTEGER NOT NULL,
    "role" "AiMessageRole" NOT NULL,
    "text" TEXT NOT NULL,
    "citations" JSONB,
    "incomplete" BOOLEAN NOT NULL DEFAULT false,
    "refused" BOOLEAN NOT NULL DEFAULT false,
    "outOfCurriculum" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiTurn" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "clientEventId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "messageId" INTEGER,
    "status" "AiTurnStatus" NOT NULL DEFAULT 'reserved',
    "day" DATE NOT NULL,
    "reservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiTurn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsageDay" (
    "userId" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "used" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AiUsageDay_pkey" PRIMARY KEY ("userId","day")
);

-- CreateTable
CREATE TABLE "AiFeedback" (
    "id" SERIAL NOT NULL,
    "messageId" INTEGER NOT NULL,
    "rating" "AiFeedbackRating" NOT NULL,
    "reason" TEXT,
    "note" TEXT,
    "questionText" TEXT NOT NULL,
    "answerText" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiChatAccess_userId_key" ON "AiChatAccess"("userId");

-- CreateIndex
CREATE INDEX "AiChatAccess_grantedById_idx" ON "AiChatAccess"("grantedById");

-- CreateIndex
CREATE INDEX "AiConversation_userId_id_idx" ON "AiConversation"("userId", "id");

-- CreateIndex
CREATE INDEX "AiMessage_conversationId_id_idx" ON "AiMessage"("conversationId", "id");

-- CreateIndex
CREATE INDEX "AiTurn_userId_reservedAt_idx" ON "AiTurn"("userId", "reservedAt");

-- CreateIndex
CREATE INDEX "AiTurn_messageId_idx" ON "AiTurn"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "AiTurn_userId_clientEventId_key" ON "AiTurn"("userId", "clientEventId");

-- CreateIndex
CREATE UNIQUE INDEX "AiFeedback_messageId_key" ON "AiFeedback"("messageId");

-- CreateIndex
CREATE INDEX "AiFeedback_rating_id_idx" ON "AiFeedback"("rating", "id");

-- AddForeignKey
ALTER TABLE "AiChatAccess" ADD CONSTRAINT "AiChatAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiChatAccess" ADD CONSTRAINT "AiChatAccess_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiConversation" ADD CONSTRAINT "AiConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiMessage" ADD CONSTRAINT "AiMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AiConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiTurn" ADD CONSTRAINT "AiTurn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiTurn" ADD CONSTRAINT "AiTurn_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "AiMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsageDay" ADD CONSTRAINT "AiUsageDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiFeedback" ADD CONSTRAINT "AiFeedback_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "AiMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Integrity rules Prisma cannot express.
ALTER TABLE "AiUsageDay"
  ADD CONSTRAINT "AiUsageDay_used_nonnegative_check" CHECK ("used" >= 0);
ALTER TABLE "AiMessage"
  ADD CONSTRAINT "AiMessage_text_nonblank_check" CHECK (btrim("text") <> '');
ALTER TABLE "AiTurn"
  ADD CONSTRAINT "AiTurn_clientEventId_nonblank_check" CHECK (btrim("clientEventId") <> ''),
  ADD CONSTRAINT "AiTurn_requestHash_format_check" CHECK ("requestHash" ~ '^[0-9a-f]{64}$');
ALTER TABLE "AiFeedback"
  ADD CONSTRAINT "AiFeedback_note_length_check" CHECK ("note" IS NULL OR char_length("note") <= 500);

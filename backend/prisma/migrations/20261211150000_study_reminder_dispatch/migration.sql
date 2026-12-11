-- M2.B7 (Q462, Q463): one study reminder per user, local day and channel.
-- Additive only (runbook §45).

-- CreateEnum
CREATE TYPE "StudyReminderChannel" AS ENUM ('email');

-- CreateTable
CREATE TABLE "StudyReminderDispatch" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "localDate" DATE NOT NULL,
    "channel" "StudyReminderChannel" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "StudyReminderDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudyReminderDispatch_localDate_idx" ON "StudyReminderDispatch"("localDate");

-- CreateIndex
CREATE UNIQUE INDEX "StudyReminderDispatch_userId_localDate_channel_key" ON "StudyReminderDispatch"("userId", "localDate", "channel");

-- AddForeignKey
ALTER TABLE "StudyReminderDispatch" ADD CONSTRAINT "StudyReminderDispatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


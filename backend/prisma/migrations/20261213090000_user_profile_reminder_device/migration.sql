-- M7.3 (Q485): when the app last said it schedules study reminders on a device.
-- Additive only, nullable, no default (runbook §48).

-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN "reminderDeviceSeenAt" TIMESTAMP(3);

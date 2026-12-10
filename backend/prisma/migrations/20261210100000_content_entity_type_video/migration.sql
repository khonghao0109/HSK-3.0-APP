-- M3.8a A1: ContentRevision rows for videos. Alone in its migration: PostgreSQL
-- allows ADD VALUE inside Prisma's transaction only when the new value is not
-- used in that transaction, and 20261210100100_video_schema uses it in a CHECK.
-- PostgreSQL has no DROP VALUE: rollback is forward-fix only (runbook §43).
ALTER TYPE "ContentEntityType" ADD VALUE 'video';

-- M3.8a A1: YouTube videos with self-authored, timed subtitles (runbook §43).
-- Additive only: three new tables, one CHECK on ContentRevision that only
-- applies to the new entity type. No backfill, no preflight.

CREATE TABLE "Video" (
    "id" SERIAL NOT NULL,
    "levelId" INTEGER NOT NULL,
    "youtubeVideoId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "channel" TEXT,
    "description" TEXT,
    "orderIndex" INTEGER NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'draft',
    "createdById" INTEGER,
    "updatedById" INTEGER,
    "publishedById" INTEGER,
    "publishedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Video_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VideoSubtitleLine" (
    "id" SERIAL NOT NULL,
    "videoId" INTEGER NOT NULL,
    "lineIndex" INTEGER NOT NULL,
    "startMs" INTEGER NOT NULL,
    "endMs" INTEGER NOT NULL,
    "hanzi" TEXT NOT NULL,
    "pinyin" TEXT,
    "meaningVi" TEXT,

    CONSTRAINT "VideoSubtitleLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "VideoWord" (
    "id" SERIAL NOT NULL,
    "videoId" INTEGER NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "hanzi" TEXT NOT NULL,
    "wordId" INTEGER,
    "levelId" INTEGER,
    "occurrences" INTEGER NOT NULL,

    CONSTRAINT "VideoWord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Video_levelId_status_deletedAt_orderIndex_idx" ON "Video"("levelId", "status", "deletedAt", "orderIndex");
CREATE INDEX "Video_createdById_idx" ON "Video"("createdById");
CREATE INDEX "Video_updatedById_idx" ON "Video"("updatedById");
CREATE INDEX "Video_publishedById_idx" ON "Video"("publishedById");
CREATE UNIQUE INDEX "VideoSubtitleLine_videoId_lineIndex_key" ON "VideoSubtitleLine"("videoId", "lineIndex");
CREATE INDEX "VideoWord_wordId_idx" ON "VideoWord"("wordId");
CREATE INDEX "VideoWord_levelId_idx" ON "VideoWord"("levelId");
CREATE UNIQUE INDEX "VideoWord_videoId_hanzi_key" ON "VideoWord"("videoId", "hanzi");
CREATE UNIQUE INDEX "VideoWord_videoId_orderIndex_key" ON "VideoWord"("videoId", "orderIndex");
ALTER TABLE "Video" ADD CONSTRAINT "Video_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Video" ADD CONSTRAINT "Video_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Video" ADD CONSTRAINT "Video_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Video" ADD CONSTRAINT "Video_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VideoSubtitleLine" ADD CONSTRAINT "VideoSubtitleLine_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VideoWord" ADD CONSTRAINT "VideoWord_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "Video"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "VideoWord" ADD CONSTRAINT "VideoWord_wordId_fkey" FOREIGN KEY ("wordId") REFERENCES "Word"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VideoWord" ADD CONSTRAINT "VideoWord_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "Level"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Integrity rules Prisma cannot express.
ALTER TABLE "Video"
  ADD CONSTRAINT "Video_youtubeVideoId_check" CHECK ("youtubeVideoId" ~ '^[A-Za-z0-9_-]{11}$'),
  ADD CONSTRAINT "Video_title_check" CHECK (char_length(btrim("title")) BETWEEN 1 AND 200),
  ADD CONSTRAINT "Video_channel_check" CHECK ("channel" IS NULL OR char_length(btrim("channel")) BETWEEN 1 AND 120),
  ADD CONSTRAINT "Video_description_check" CHECK ("description" IS NULL OR char_length("description") <= 2000),
  ADD CONSTRAINT "Video_orderIndex_check" CHECK ("orderIndex" BETWEEN 1 AND 1000000),
  ADD CONSTRAINT "Video_publishedAt_check" CHECK ("status" <> 'published' OR "publishedAt" IS NOT NULL),
  ADD CONSTRAINT "Video_archive_state_check" CHECK (("status" = 'archived') = ("deletedAt" IS NOT NULL));

ALTER TABLE "VideoSubtitleLine"
  ADD CONSTRAINT "VideoSubtitleLine_lineIndex_check" CHECK ("lineIndex" > 0),
  ADD CONSTRAINT "VideoSubtitleLine_time_check" CHECK ("startMs" >= 0 AND "endMs" > "startMs"),
  ADD CONSTRAINT "VideoSubtitleLine_hanzi_check" CHECK (btrim("hanzi") <> '');

ALTER TABLE "VideoWord"
  ADD CONSTRAINT "VideoWord_orderIndex_check" CHECK ("orderIndex" > 0),
  ADD CONSTRAINT "VideoWord_occurrences_check" CHECK ("occurrences" > 0),
  ADD CONSTRAINT "VideoWord_hanzi_check" CHECK (btrim("hanzi") <> ''),
  ADD CONSTRAINT "VideoWord_level_requires_word_check" CHECK ("wordId" IS NOT NULL OR "levelId" IS NULL);

ALTER TABLE "ContentRevision"
  ADD CONSTRAINT "ContentRevision_video_hash_check"
    CHECK ("entityType" <> 'video' OR NULLIF(btrim("contentHash"), '') IS NOT NULL);

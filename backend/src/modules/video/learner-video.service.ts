import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PUBLIC_CONTENT_WHERE } from '../../common/policies/lesson-readiness.policy';
import { PrismaService } from '../../prisma/prisma.service';
import { PUBLIC_WORD_SQL } from '../dictionary/public-word.policy';

import {
  LearnerVideoDetailDto,
  LearnerVideoDto,
  LearnerVideosQueryDto,
} from './learner-video.dto';

/** Published, not soft-deleted, on a published Level that is not deleted. */
export const LEARNER_VIDEO_WHERE = {
  ...PUBLIC_CONTENT_WHERE,
  level: { is: PUBLIC_CONTENT_WHERE },
} satisfies Prisma.VideoWhereInput;

/**
 * M3.8a A3: read-only learner view of published videos. Writes nothing (no
 * LearningEvent, no progress). Missing, draft, archived and hidden-level
 * videos all answer the same 404.
 */
@Injectable()
export class LearnerVideoService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: LearnerVideosQueryDto) {
    const where: Prisma.VideoWhereInput = {
      ...LEARNER_VIDEO_WHERE,
      ...(query.levelId ? { levelId: query.levelId } : {}),
    };
    const [videos, total] = await this.prisma.$transaction([
      this.prisma.video.findMany({
        where,
        orderBy: [
          { level: { orderIndex: 'asc' } },
          { orderIndex: 'asc' },
          { id: 'asc' },
        ],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          title: true,
          channel: true,
          description: true,
          youtubeVideoId: true,
          level: { select: { id: true, code: true, name: true } },
        },
      }),
      this.prisma.video.count({ where }),
    ]);
    const stats = await this.prisma.videoSubtitleLine.groupBy({
      by: ['videoId'],
      where: { videoId: { in: videos.map((video) => video.id) } },
      _count: { _all: true },
      _max: { endMs: true },
    });
    const data: LearnerVideoDto[] = videos.map((video) => {
      const row = stats.find((entry) => entry.videoId === video.id);
      return {
        ...video,
        subtitleDurationMs: row?._max.endMs ?? null,
        lineCount: row?._count._all ?? 0,
      };
    });
    return {
      success: true as const,
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  /**
   * One query: the video, its live lines by `startMs`, and its words with
   * `saved` for this reader (Q473): a `UserWord` row, the table the dictionary
   * save route writes, for the public Word only (text-only words are never saved).
   */
  async detail(videoId: number, userId: number) {
    const [video] = await this.prisma.$queryRaw<LearnerVideoDetailDto[]>`
      SELECT v."id", v."title", v."channel", v."description", v."youtubeVideoId",
        json_build_object('id', l."id", 'code', l."code", 'name', l."name") AS "level",
        (SELECT max(s."endMs") FROM "VideoSubtitleLine" s WHERE s."videoId" = v."id") AS "subtitleDurationMs",
        (SELECT count(*)::int FROM "VideoSubtitleLine" s WHERE s."videoId" = v."id") AS "lineCount",
        (SELECT coalesce(json_agg(json_build_object(
            'startMs', s."startMs", 'endMs', s."endMs", 'hanzi', s."hanzi",
            'pinyin', s."pinyin", 'meaningVi', s."meaningVi")
          ORDER BY s."startMs", s."lineIndex"), '[]'::json)
          FROM "VideoSubtitleLine" s WHERE s."videoId" = v."id") AS "lines",
        (SELECT coalesce(json_agg(json_build_object(
            'hanzi', vw."hanzi", 'wordId', w."id",
            'levelCode', CASE WHEN w."id" IS NOT NULL THEN wl."code" END,
            'pinyin', w."pinyin",
            'meaningVi', (SELECT m."meaningVi" FROM "WordMeaning" m
              WHERE m."wordId" = w."id" AND btrim(coalesce(m."meaningVi", '')) <> ''
              ORDER BY m."meaningOrder" LIMIT 1),
            'occurrences', vw."occurrences",
            'saved', EXISTS (SELECT 1 FROM "UserWord" uw
              WHERE uw."userId" = ${userId} AND uw."wordId" = w."id"))
          ORDER BY vw."orderIndex"), '[]'::json)
          FROM "VideoWord" vw
          -- Per-row PK lookup: a plain join to an unanalysed "Word" planned 241 M join-filter rows (19 s → 16 ms, M3.8a A3).
          LEFT JOIN LATERAL (
            SELECT w."id", w."pinyin" FROM "Word" w
            WHERE w."id" = vw."wordId" AND ${PUBLIC_WORD_SQL}
          ) w ON TRUE
          LEFT JOIN "Level" wl ON wl."id" = vw."levelId"
            AND wl."status" = 'published' AND wl."deletedAt" IS NULL
          WHERE vw."videoId" = v."id") AS "words"
      FROM "Video" v
      JOIN "Level" l ON l."id" = v."levelId"
      WHERE v."id" = ${videoId}
        AND v."status" = 'published' AND v."deletedAt" IS NULL
        AND l."status" = 'published' AND l."deletedAt" IS NULL`;
    if (!video) throw new NotFoundException('Video not found.');
    return { success: true as const, data: video };
  }
}

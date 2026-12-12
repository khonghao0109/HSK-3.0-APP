import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import {
  canonicalJson,
  sha256CanonicalJson,
} from '../../../common/utils/canonical-json';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  PUBLIC_WORD_LEVELS,
  PUBLIC_WORD_WHERE,
} from '../../dictionary/public-word.policy';
import {
  assertAdminActor,
  classifyCmsPersistenceError,
  CmsActor,
  decidePublishAction,
} from '../cms-workflow';
import {
  CmsTransactionCoordinator,
  CmsTransactionOperation,
} from '../cms-transaction-coordinator';
import { ReviewRevisionDto } from '../dto/review-revision.dto';
import {
  AdminVideosQueryDto,
  CreateVideoDto,
  CreateVideoRevisionDto,
  UpdateVideoDto,
  VideoReviewState,
} from '../dto/video-authoring.dto';

import { SubtitleLine, validateSubtitleLines } from './subtitle-lines';
import { VideoDictionaryService } from './video-dictionary.service';
import {
  hasSubmittableLine,
  liveWords,
  parseVideoSnapshot,
  snapshotWordTags,
  VideoSnapshot,
} from './video-snapshot';
import {
  subtitlesInvalid,
  VIDEO_SUBTITLE_ERRORS_SHOWN,
} from './video-subtitles.service';
import {
  applyVideoWordTags,
  VideoWordTag,
  VideoWordTagLookup,
} from './video-word-tags';
import { parseYoutubeVideoId } from './youtube-url';

const VIDEO_ADMIN_SELECT = {
  id: true,
  levelId: true,
  youtubeVideoId: true,
  title: true,
  channel: true,
  description: true,
  orderIndex: true,
  status: true,
  createdById: true,
  updatedById: true,
  publishedById: true,
  publishedAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.VideoSelect;

const REVIEW_SELECT = {
  id: true,
  reviewerId: true,
  decision: true,
  note: true,
  createdAt: true,
} satisfies Prisma.ContentReviewSelect;

const REVISION_SELECT = {
  id: true,
  entityId: true,
  revision: true,
  snapshot: true,
  contentHash: true,
  authorId: true,
  createdAt: true,
  reviews: {
    orderBy: [{ createdAt: 'desc' as const }, { id: 'desc' as const }],
    select: REVIEW_SELECT,
  },
} satisfies Prisma.ContentRevisionSelect;

type VideoMetadata = Pick<
  VideoSnapshot,
  | 'youtubeVideoId'
  | 'title'
  | 'channel'
  | 'description'
  | 'levelId'
  | 'orderIndex'
>;
type VideoRow = Prisma.VideoGetPayload<{ select: typeof VIDEO_ADMIN_SELECT }>;
type MutationContext = { correlationId: string };
type VideoStats = {
  videoId: number;
  lineCount: number;
  completeLineCount: number;
  subtitleDurationMs: number | null;
  wordCount: number;
  linkedWordCount: number;
};

/**
 * M3.8a A2: video lifecycle on the CMS revision workflow (create → PATCH while
 * no revision → "Gửi duyệt" revision → review → publish → archive), shaped
 * like Topic in CmsService. Live rows hold the published version; while the
 * video is a draft, each revision also replaces them so the editor and list
 * show the latest submission.
 */
/** First non-blank Vietnamese meaning, as the learner detail picks it (btrim <> ''). */
function firstMeaningVi(
  meanings: readonly { meaningVi: string | null }[] | undefined,
): string | null {
  return (
    meanings?.find((meaning) => meaning.meaningVi?.trim())?.meaningVi ?? null
  );
}

@Injectable()
export class VideoAuthoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactionCoordinator: CmsTransactionCoordinator,
    private readonly dictionary: VideoDictionaryService,
  ) {}

  async listVideos(actor: CmsActor, query: AdminVideosQueryDto) {
    assertAdminActor(actor);
    const where: Prisma.VideoWhereInput = {
      ...(query.levelId ? { levelId: query.levelId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.reviewState
        ? { id: { in: await this.videoIdsInReviewState(query.reviewState) } }
        : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { channel: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [videos, total] = await this.prisma.$transaction([
      this.prisma.video.findMany({
        where,
        orderBy: [{ levelId: 'asc' }, { orderIndex: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: VIDEO_ADMIN_SELECT,
      }),
      this.prisma.video.count({ where }),
    ]);
    const ids = videos.map((video) => video.id);
    const [stats, revisions] = await Promise.all([
      this.statsByVideo(ids),
      this.latestRevisions(ids),
    ]);
    return {
      success: true as const,
      data: videos.map((video) => {
        const latestRevision = revisions.get(video.id) ?? null;
        return {
          ...video,
          ...statsOf(stats, video.id),
          reviewState: reviewStateOf(latestRevision),
          latestRevision,
        };
      }),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getVideo(actor: CmsActor, videoId: number) {
    assertAdminActor(actor);
    const video = await this.prisma.video.findUnique({
      where: { id: videoId },
      select: {
        ...VIDEO_ADMIN_SELECT,
        subtitleLines: {
          orderBy: { lineIndex: 'asc' },
          select: {
            lineIndex: true,
            startMs: true,
            endMs: true,
            hanzi: true,
            pinyin: true,
            meaningVi: true,
          },
        },
        words: {
          orderBy: { orderIndex: 'asc' },
          select: {
            hanzi: true,
            wordId: true,
            levelId: true,
            occurrences: true,
            level: { select: { code: true } },
            word: {
              select: {
                pinyin: true,
                meanings: {
                  where: { meaningVi: { not: null } },
                  orderBy: { meaningOrder: 'asc' },
                  select: { meaningVi: true },
                },
              },
            },
          },
        },
      },
    });
    if (!video) throw new NotFoundException('Video not found.');
    const { subtitleLines, words, ...row } = video;
    const [stats, revisions] = await Promise.all([
      this.statsByVideo([videoId]),
      this.prisma.contentRevision.findMany({
        where: { entityType: 'video', entityId: videoId },
        orderBy: [{ revision: 'desc' }, { id: 'desc' }],
        select: REVISION_SELECT,
      }),
    ]);
    return {
      success: true as const,
      data: {
        video: {
          ...row,
          ...statsOf(stats, videoId),
          reviewState: reviewStateOf(revisions[0] ?? null),
        },
        lines: subtitleLines,
        words: words.map(({ level, word, ...entry }) => ({
          ...entry,
          levelCode: level?.code ?? null,
          pinyin: word?.pinyin ?? null,
          meaningVi: firstMeaningVi(word?.meanings),
          status: entry.levelId === null ? 'pending' : 'linked',
        })),
        revisions,
        wordTags: await this.describeWordTags(
          snapshotWordTags(
            parseVideoSnapshot(revisions[0]?.snapshot)?.words ?? [],
          ),
        ),
      },
    };
  }

  async createVideo(
    actor: CmsActor,
    dto: CreateVideoDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    const metadata = metadataOf(dto);
    return this.executeMutation(() =>
      this.prisma.$transaction(async (tx) => {
        await assertLevelUsable(tx, metadata.levelId);
        const video = await tx.video.create({
          data: { ...metadata, createdById: actor.id, updatedById: actor.id },
          select: VIDEO_ADMIN_SELECT,
        });
        await this.writeAudit(tx, actor.id, context, 'video.created', video);
        return { success: true as const, data: { video } };
      }),
    );
  }

  async updateVideo(
    actor: CmsActor,
    videoId: number,
    dto: UpdateVideoDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return this.executeMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.lockMutableVideo(
          tx,
          'video.update',
          videoId,
        );
        const revisions = await tx.contentRevision.count({
          where: { entityType: 'video', entityId: videoId },
        });
        if (revisions > 0) {
          throw new ConflictException({
            code: 'VIDEO_HAS_REVISION',
            message:
              'Video metadata can only change through a new revision once one exists.',
          });
        }
        const metadata = metadataOf({
          youtubeUrl:
            dto.youtubeUrl ?? `https://youtu.be/${current.youtubeVideoId}`,
          title: dto.title ?? current.title,
          channel: dto.channel !== undefined ? dto.channel : current.channel,
          description:
            dto.description !== undefined
              ? dto.description
              : current.description,
          levelId: dto.levelId ?? current.levelId,
          orderIndex: dto.orderIndex ?? current.orderIndex,
        });
        await assertLevelUsable(tx, metadata.levelId);
        const video = await tx.video.update({
          where: { id: videoId },
          data: { ...metadata, updatedById: actor.id },
          select: VIDEO_ADMIN_SELECT,
        });
        await this.writeAudit(tx, actor.id, context, 'video.updated', video);
        return { success: true as const, data: { video } };
      }),
    );
  }

  /** "Gửi duyệt" (Q426): one revision per distinct content; identical → idempotent. */
  async createRevision(
    actor: CmsActor,
    videoId: number,
    dto: CreateVideoRevisionDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    const metadata = metadataOf(dto);
    const lines: SubtitleLine[] = dto.lines.map((line) => ({
      startMs: line.startMs,
      endMs: line.endMs,
      hanzi: line.hanzi,
      pinyin: line.pinyin ?? null,
      meaningVi: line.meaningVi ?? null,
    }));
    const issues = validateSubtitleLines(lines);
    if (issues.length > 0) throw subtitlesInvalid(issues);
    if (!hasSubmittableLine(lines)) {
      throw new UnprocessableEntityException({
        code: 'VIDEO_SUBMIT_REQUIREMENTS',
        message:
          'At least one subtitle line needs hanzi and a Vietnamese meaning.',
      });
    }
    // Segment and check tags before the transaction: dictionary reads must not hold the lock.
    const segmented = (await this.dictionary.segment(lines)).map(
      ({ hanzi, wordId, levelId, occurrences }) => ({
        hanzi,
        wordId,
        levelId,
        occurrences,
      }),
    );
    const tags = dto.wordTags ?? [];
    const { words, issues: tagIssues } = applyVideoWordTags(
      segmented,
      tags,
      await this.wordTagLookup(tags, segmented),
    );
    if (tagIssues.length > 0) {
      throw new BadRequestException({
        code: 'VIDEO_WORD_TAGS_INVALID',
        message: 'Video word tags are invalid.',
        errors: tagIssues.slice(0, VIDEO_SUBTITLE_ERRORS_SHOWN),
        errorsTotal: tagIssues.length,
      });
    }
    const snapshot: VideoSnapshot = { ...metadata, lines, words };
    const contentHash = sha256CanonicalJson(snapshot);
    return this.executeMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.lockMutableVideo(
          tx,
          'video.create_revision',
          videoId,
        );
        await assertLevelUsable(tx, metadata.levelId);
        const latest = await latestRevision(tx, videoId);
        if (latest?.contentHash === contentHash) {
          return {
            success: true as const,
            data: { video: current, revision: latest, idempotent: true },
          };
        }
        const revision = await tx.contentRevision.create({
          data: {
            entityType: 'video',
            entityId: videoId,
            revision: (latest?.revision ?? 0) + 1,
            snapshot,
            contentHash,
            authorId: actor.id,
          },
          select: REVISION_SELECT,
        });
        const video =
          current.status === 'draft'
            ? await applySnapshot(tx, videoId, snapshot, actor.id, false)
            : current;
        await this.writeAudit(
          tx,
          actor.id,
          context,
          'video.revision_created',
          video,
          revision,
        );
        return {
          success: true as const,
          data: { video, revision, idempotent: false },
        };
      }),
    );
  }

  /**
   * Manual tags with what the editor shows for them (M3.8b C0 V3): pinyin and
   * first non-blank Vietnamese meaning of the Word while it is public, code of the Level
   * while it is published; null otherwise, so a stale tag is visible as such.
   */
  private async describeWordTags(tags: ReturnType<typeof snapshotWordTags>) {
    if (tags.length === 0) return [];
    const [words, levels] = await Promise.all([
      this.prisma.word.findMany({
        where: {
          id: { in: tags.map((tag) => tag.wordId) },
          ...PUBLIC_WORD_WHERE,
        },
        select: {
          id: true,
          pinyin: true,
          meanings: {
            where: { meaningVi: { not: null } },
            orderBy: { meaningOrder: 'asc' },
            select: { meaningVi: true },
          },
        },
      }),
      this.prisma.level.findMany({
        where: {
          id: { in: tags.map((tag) => tag.levelId) },
          status: 'published',
          deletedAt: null,
        },
        select: { id: true, code: true },
      }),
    ]);
    const wordById = new Map(words.map((word) => [word.id, word]));
    const codeById = new Map(levels.map((level) => [level.id, level.code]));
    return tags.map((tag) => {
      const word = wordById.get(tag.wordId);
      return {
        ...tag,
        levelCode: codeById.get(tag.levelId) ?? null,
        pinyin: word?.pinyin ?? null,
        meaningVi: firstMeaningVi(word?.meanings),
      };
    });
  }

  /** Public Words (lowest published level) and published Levels named by tags or, for level-only tags, by segmentation. */
  private async wordTagLookup(
    tags: readonly VideoWordTag[],
    segmented: readonly { hanzi: string; wordId: number | null }[],
  ): Promise<VideoWordTagLookup> {
    const segmentedWordId = new Map(
      segmented.map((word) => [word.hanzi, word.wordId]),
    );
    const wordIds = [
      ...new Set(
        tags.flatMap(
          (tag) => tag.wordId ?? segmentedWordId.get(tag.hanzi) ?? [],
        ),
      ),
    ];
    const levelIds = [...new Set(tags.flatMap((tag) => tag.levelId ?? []))];
    const [publicWords, levels] = await Promise.all([
      wordIds.length > 0
        ? this.prisma.word.findMany({
            where: { id: { in: wordIds }, ...PUBLIC_WORD_WHERE },
            select: {
              id: true,
              wordLevels: {
                where: PUBLIC_WORD_LEVELS.where,
                orderBy: PUBLIC_WORD_LEVELS.orderBy,
                take: 1,
                select: { levelId: true },
              },
            },
          })
        : [],
      levelIds.length > 0
        ? this.prisma.level.findMany({
            where: {
              id: { in: levelIds },
              status: 'published',
              deletedAt: null,
            },
            select: { id: true },
          })
        : [],
    ]);
    return {
      publicWords: new Map(
        publicWords.map((word) => [
          word.id,
          word.wordLevels[0]?.levelId ?? null,
        ]),
      ),
      publishedLevels: new Set(levels.map((level) => level.id)),
    };
  }

  async reviewRevision(
    actor: CmsActor,
    videoId: number,
    revisionId: number,
    dto: ReviewRevisionDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return this.executeMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const video = await this.lockMutableVideo(tx, 'video.review', videoId);
        const revision = await requestedLatestRevision(tx, videoId, revisionId);
        const note = dto.note?.trim() || null;
        const last = revision.reviews[0];
        if (
          last &&
          last.reviewerId === actor.id &&
          last.decision === dto.decision &&
          last.note === note
        ) {
          return {
            success: true as const,
            data: { revision, review: last, idempotent: true },
          };
        }
        const review = await tx.contentReview.create({
          data: {
            revisionId,
            reviewerId: actor.id,
            decision: dto.decision,
            note,
          },
          select: { ...REVIEW_SELECT, revisionId: true },
        });
        await this.writeAudit(
          tx,
          actor.id,
          context,
          'video.reviewed',
          video,
          revision,
          dto.decision,
        );
        return {
          success: true as const,
          data: { revision, review, idempotent: false },
        };
      }),
    );
  }

  async publishRevision(
    actor: CmsActor,
    videoId: number,
    revisionId: number,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return this.executeMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.lockMutableVideo(
          tx,
          'video.publish',
          videoId,
        );
        const revision = await requestedLatestRevision(tx, videoId, revisionId);
        const snapshot = parseVideoSnapshot(revision.snapshot);
        if (!snapshot || !revision.contentHash) {
          throw new ConflictException({
            code: 'CONTENT_REVISION_INVALID',
            message:
              'Video revision is invalid or has no line with a Vietnamese meaning.',
          });
        }
        const action = decidePublishAction({
          requestedRevisionId: revisionId,
          latestRevisionId: revision.id,
          latestDecision: revision.reviews[0]?.decision ?? null,
          liveContentHash: null,
          requestedContentHash: revision.contentHash,
          liveContentMatchesRevision:
            current.status === 'published' &&
            canonicalJson(await liveSnapshot(tx, current)) ===
              canonicalJson({ ...snapshot, words: liveWords(snapshot.words) }),
        });
        if (action === 'idempotent') {
          return {
            success: true as const,
            data: { video: current, revision, idempotent: true },
          };
        }
        const level = await tx.level.findFirst({
          where: { id: snapshot.levelId, status: 'published', deletedAt: null },
          select: { id: true },
        });
        if (!level) {
          throw new ConflictException({
            code: 'VIDEO_LEVEL_NOT_PUBLISHED',
            message: 'Video requires a published, non-deleted level.',
          });
        }
        const video = await applySnapshot(
          tx,
          videoId,
          snapshot,
          actor.id,
          true,
        );
        await this.writeAudit(
          tx,
          actor.id,
          context,
          'video.published',
          video,
          revision,
        );
        return {
          success: true as const,
          data: { video, revision, idempotent: false },
        };
      }),
    );
  }

  async archiveVideo(
    actor: CmsActor,
    videoId: number,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return this.executeMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const current = await this.lockVideo(tx, 'video.archive', videoId);
        if (current.status === 'archived') {
          return {
            success: true as const,
            data: { video: current, idempotent: true },
          };
        }
        const video = await tx.video.update({
          where: { id: videoId },
          data: {
            status: 'archived',
            deletedAt: new Date(),
            updatedById: actor.id,
          },
          select: VIDEO_ADMIN_SELECT,
        });
        const latest = await latestRevision(tx, videoId);
        await this.writeAudit(
          tx,
          actor.id,
          context,
          'video.archived',
          video,
          latest ?? undefined,
        );
        return { success: true as const, data: { video, idempotent: false } };
      }),
    );
  }

  private async lockVideo(
    tx: Prisma.TransactionClient,
    operation: CmsTransactionOperation,
    videoId: number,
  ): Promise<VideoRow> {
    const checkpoint = (phase: 'before_lock' | 'after_lock') =>
      this.transactionCoordinator.checkpoint({
        operation,
        phase,
        entityType: 'video',
        entityId: videoId,
        transaction: tx,
      });
    await checkpoint('before_lock');
    const rows = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "Video" WHERE "id" = ${videoId} FOR UPDATE`;
    if (rows.length !== 1) throw new NotFoundException('Video not found.');
    await checkpoint('after_lock');
    return tx.video.findUniqueOrThrow({
      where: { id: videoId },
      select: VIDEO_ADMIN_SELECT,
    });
  }

  private async lockMutableVideo(
    tx: Prisma.TransactionClient,
    operation: CmsTransactionOperation,
    videoId: number,
  ): Promise<VideoRow> {
    const video = await this.lockVideo(tx, operation, videoId);
    if (video.status === 'archived') {
      throw new ConflictException({
        code: 'CONTENT_ARCHIVED',
        message: 'Archived Video cannot be changed.',
      });
    }
    return video;
  }

  /** Review state of each video's latest revision; `draft` = no revision. */
  private async videoIdsInReviewState(
    state: VideoReviewState,
  ): Promise<number[]> {
    // shortcut: scans every video's latest revision; fine at CMS scale, move to a column if lists grow large.
    const rows = await this.prisma.$queryRaw<Array<{ id: number }>>`
      SELECT v."id" FROM "Video" v
      LEFT JOIN LATERAL (
        SELECT r."id" FROM "ContentRevision" r
        WHERE r."entityType" = 'video' AND r."entityId" = v."id"
        ORDER BY r."revision" DESC, r."id" DESC LIMIT 1
      ) lr ON TRUE
      LEFT JOIN LATERAL (
        SELECT cr."decision"::text AS "decision" FROM "ContentReview" cr
        WHERE cr."revisionId" = lr."id"
        ORDER BY cr."createdAt" DESC, cr."id" DESC LIMIT 1
      ) lv ON TRUE
      WHERE CASE ${state}::text
        WHEN 'draft' THEN lr."id" IS NULL
        WHEN 'pending' THEN lr."id" IS NOT NULL AND lv."decision" IS NULL
        ELSE lv."decision" = ${state}
      END`;
    return rows.map((row) => row.id);
  }

  /** x/y of the list: lines with hanzi, pinyin and meaning / all lines (TL Phần 0). */
  private async statsByVideo(ids: number[]): Promise<VideoStats[]> {
    if (ids.length === 0) return [];
    return this.prisma.$queryRaw<VideoStats[]>`
      SELECT v."id" AS "videoId",
        (SELECT count(*)::int FROM "VideoSubtitleLine" l WHERE l."videoId" = v."id") AS "lineCount",
        (SELECT count(*)::int FROM "VideoSubtitleLine" l WHERE l."videoId" = v."id"
          AND l."pinyin" IS NOT NULL AND l."meaningVi" IS NOT NULL) AS "completeLineCount",
        (SELECT max(l."endMs") FROM "VideoSubtitleLine" l WHERE l."videoId" = v."id") AS "subtitleDurationMs",
        (SELECT count(*)::int FROM "VideoWord" w WHERE w."videoId" = v."id") AS "wordCount",
        (SELECT count(*)::int FROM "VideoWord" w WHERE w."videoId" = v."id"
          AND w."levelId" IS NOT NULL) AS "linkedWordCount"
      FROM "Video" v WHERE v."id" = ANY(${ids}::int[])`;
  }

  private async latestRevisions(ids: number[]) {
    // shortcut: loads every revision of the page's videos; switch to DISTINCT ON if histories grow long.
    const revisions = await this.prisma.contentRevision.findMany({
      where: { entityType: 'video', entityId: { in: ids } },
      orderBy: [{ entityId: 'asc' }, { revision: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        entityId: true,
        revision: true,
        authorId: true,
        createdAt: true,
        reviews: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { decision: true, reviewerId: true, createdAt: true },
        },
      },
    });
    const latest = new Map<number, (typeof revisions)[number]>();
    for (const revision of revisions)
      if (!latest.has(revision.entityId))
        latest.set(revision.entityId, revision);
    return latest;
  }

  private writeAudit(
    tx: Prisma.TransactionClient,
    actorId: number,
    context: MutationContext,
    action: string,
    video: VideoRow,
    revision?: { revision: number; contentHash: string | null },
    decision?: string,
  ) {
    return tx.auditLog.create({
      data: {
        actorId,
        action,
        targetType: 'video',
        targetId: String(video.id),
        correlationId: context.correlationId,
        afterSummary: {
          entityType: 'video',
          entityId: video.id,
          revision: revision?.revision ?? null,
          status: decision ?? video.status,
          contentHash: revision?.contentHash ?? null,
        },
      },
      select: { id: true },
    });
  }

  private async executeMutation<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      const classification = classifyCmsPersistenceError(error);
      if (classification === 'unique_conflict') {
        throw new ConflictException({
          code: 'CONTENT_UNIQUE_CONFLICT',
          message: 'Content conflicts with an existing slug or order.',
        });
      }
      if (classification === 'constraint_conflict') {
        throw new ConflictException({
          code: 'CONTENT_CONSTRAINT_CONFLICT',
          message: 'Content violates a database integrity constraint.',
        });
      }
      if (classification === 'concurrent_retry') {
        throw new ConflictException({
          code: 'CONTENT_CONCURRENT_UPDATE',
          message: 'Concurrent content update detected; retry the request.',
        });
      }
      if (classification === 'timeout' || classification === 'connection') {
        throw new ServiceUnavailableException(
          'Content operation is temporarily unavailable; retry the request.',
        );
      }
      throw new InternalServerErrorException('Content operation failed.');
    }
  }
}

function metadataOf(dto: CreateVideoDto): VideoMetadata {
  const youtubeVideoId = parseYoutubeVideoId(dto.youtubeUrl);
  if (!youtubeVideoId) {
    throw new UnprocessableEntityException({
      code: 'VIDEO_URL_INVALID',
      message:
        'Use a YouTube link like https://www.youtube.com/watch?v=… or https://youtu.be/….',
    });
  }
  return {
    youtubeVideoId,
    title: dto.title,
    channel: dto.channel ?? null,
    description: dto.description ?? null,
    levelId: dto.levelId,
    orderIndex: dto.orderIndex,
  };
}

/** Any existing, non-deleted Level (HSK7_9 is one Level); publish needs it published. */
async function assertLevelUsable(
  tx: Prisma.TransactionClient,
  levelId: number,
): Promise<void> {
  const level = await tx.level.findFirst({
    where: { id: levelId, deletedAt: null },
    select: { id: true },
  });
  if (!level) {
    throw new UnprocessableEntityException({
      code: 'VIDEO_LEVEL_INVALID',
      message: 'Level does not exist.',
    });
  }
}

function latestRevision(tx: Prisma.TransactionClient, videoId: number) {
  return tx.contentRevision.findFirst({
    where: { entityType: 'video', entityId: videoId },
    orderBy: [{ revision: 'desc' }, { id: 'desc' }],
    select: REVISION_SELECT,
  });
}

async function requestedLatestRevision(
  tx: Prisma.TransactionClient,
  videoId: number,
  revisionId: number,
) {
  const latest = await latestRevision(tx, videoId);
  if (!latest || latest.id !== revisionId) {
    const exists = await tx.contentRevision.count({
      where: { id: revisionId, entityType: 'video', entityId: videoId },
    });
    if (exists === 0)
      throw new NotFoundException('Content revision not found.');
    throw new ConflictException({
      code: 'REVISION_NOT_LATEST',
      message: 'Only the latest content revision can be used for this action.',
    });
  }
  return latest;
}

/** Replaces the live metadata, lines and words; `publish` also flips status. */
async function applySnapshot(
  tx: Prisma.TransactionClient,
  videoId: number,
  snapshot: VideoSnapshot,
  actorId: number,
  publish: boolean,
): Promise<VideoRow> {
  const { lines, words, ...metadata } = snapshot;
  await tx.videoSubtitleLine.deleteMany({ where: { videoId } });
  await tx.videoWord.deleteMany({ where: { videoId } });
  await tx.videoSubtitleLine.createMany({
    data: lines.map((line, index) => ({
      videoId,
      lineIndex: index + 1,
      ...line,
    })),
  });
  await tx.videoWord.createMany({
    data: liveWords(words).map((word, index) => ({
      videoId,
      orderIndex: index + 1,
      ...word,
    })),
  });
  return tx.video.update({
    where: { id: videoId },
    data: {
      ...metadata,
      updatedById: actorId,
      ...(publish
        ? {
            status: 'published',
            publishedAt: new Date(),
            publishedById: actorId,
          }
        : {}),
    },
    select: VIDEO_ADMIN_SELECT,
  });
}

/** The live version in snapshot form, to make a repeated publish idempotent. */
async function liveSnapshot(
  tx: Prisma.TransactionClient,
  video: VideoRow,
): Promise<VideoSnapshot> {
  const [lines, words] = await Promise.all([
    tx.videoSubtitleLine.findMany({
      where: { videoId: video.id },
      orderBy: { lineIndex: 'asc' },
      select: {
        startMs: true,
        endMs: true,
        hanzi: true,
        pinyin: true,
        meaningVi: true,
      },
    }),
    tx.videoWord.findMany({
      where: { videoId: video.id },
      orderBy: { orderIndex: 'asc' },
      select: { hanzi: true, wordId: true, levelId: true, occurrences: true },
    }),
  ]);
  return {
    youtubeVideoId: video.youtubeVideoId,
    title: video.title,
    channel: video.channel,
    description: video.description,
    levelId: video.levelId,
    orderIndex: video.orderIndex,
    lines,
    words,
  };
}

function statsOf(stats: VideoStats[], videoId: number) {
  const row = stats.find((entry) => entry.videoId === videoId);
  return {
    lineCount: row?.lineCount ?? 0,
    completeLineCount: row?.completeLineCount ?? 0,
    subtitleDurationMs: row?.subtitleDurationMs ?? null,
    wordCount: row?.wordCount ?? 0,
    linkedWordCount: row?.linkedWordCount ?? 0,
  };
}

function reviewStateOf(
  revision: { reviews: Array<{ decision: string }> } | null,
): VideoReviewState {
  if (!revision) return 'draft';
  return (revision.reviews[0]?.decision as VideoReviewState) ?? 'pending';
}

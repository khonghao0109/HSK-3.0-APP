import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

import {
  canonicalJson,
  sha256CanonicalJson,
} from '../../common/utils/canonical-json';
import { normalizeMeaning } from '../../common/utils/normalize-meaning';
import { normalizePinyin } from '../../common/utils/normalize-pinyin';
import { PrismaService } from '../../prisma/prisma.service';

import { lockActiveCmsActor } from './cms-actor-lock';
import {
  CmsTransactionCoordinator,
  CmsTransactionOperation,
} from './cms-transaction-coordinator';
import {
  assertAdminActor,
  CmsActor,
  decidePublishAction,
  runCmsMutation,
} from './cms-workflow';
import {
  REVISION_SELECT,
  REVISION_SUMMARY_SELECT,
  requireContentHash,
} from './cms.service';
import { pageMeta } from './course-authoring.service';
import { AdminWordsQueryDto, WordRevisionDto } from './dto/word-authoring.dto';
import { ReviewRevisionDto } from './dto/review-revision.dto';
import { parseWordSnapshot, WordSnapshot, wordSnapshot } from './word-snapshot';

type MutationContext = { correlationId: string };
type Tx = Prisma.TransactionClient;

const PURE_HAN = /^\p{Script=Han}+$/u;

export const WORD_ADMIN_SELECT = {
  id: true,
  hanzi: true,
  traditional: true,
  pinyin: true,
  pinyinTone: true,
  hanViet: true,
  isPure: true,
  audioId: true,
  status: true,
  createdById: true,
  updatedById: true,
  publishedById: true,
  publishedAt: true,
  deletedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.WordSelect;

export type WordRow = Prisma.WordGetPayload<{
  select: typeof WORD_ADMIN_SELECT;
}>;
export type RevisionRow = Prisma.ContentRevisionGetPayload<{
  select: typeof REVISION_SELECT;
}>;

/** Admin-authored rows: no DataSource. Source rows are never written here. */
const ADMIN_OWNED = { dataSourceId: null };
const HAS_VI = {
  meaningVi: { not: null },
} satisfies Prisma.WordMeaningWhereInput;

/**
 * M5.4 Word CMS (Từ vựng) on the Story pattern: revision → review → publish.
 * The Word row follows the snapshot while it is a draft; meanings and levels
 * are written only on publish, and only the admin-owned rows
 * (`dataSourceId IS NULL`). Lock order: actor → Level(s) FOR SHARE → Word
 * FOR UPDATE. Q460: meanings carry no status.
 */
@Injectable()
export class WordAuthoringService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coordinator: CmsTransactionCoordinator,
  ) {}

  async listWords(actor: CmsActor, query: AdminWordsQueryDto) {
    assertAdminActor(actor);
    const where: Prisma.WordWhereInput = {
      ...(query.levelId
        ? { wordLevels: { some: { levelId: query.levelId } } }
        : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.hasMeaningVi === 'true'
        ? { meanings: { some: HAS_VI } }
        : query.hasMeaningVi === 'false'
          ? { meanings: { none: HAS_VI } }
          : {}),
      ...(query.q ? { OR: searchConditions(query.q) } : {}),
    };
    const [words, total] = await this.prisma.$transaction([
      this.prisma.word.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        select: {
          id: true,
          hanzi: true,
          pinyin: true,
          pinyinTone: true,
          audioId: true,
          status: true,
          updatedAt: true,
          meanings: {
            orderBy: { meaningOrder: 'asc' },
            select: { meaningVi: true, meaningEn: true },
          },
          wordLevels: {
            orderBy: { level: { orderIndex: 'asc' } },
            select: { level: { select: { code: true } } },
          },
        },
      }),
      this.prisma.word.count({ where }),
    ]);
    // shortcut: loads every revision of the page's words; switch to
    // DISTINCT ON when revision histories grow large.
    const revisions = await this.prisma.contentRevision.findMany({
      where: { entityType: 'word', entityId: { in: words.map((w) => w.id) } },
      orderBy: [{ entityId: 'asc' }, { revision: 'desc' }, { id: 'desc' }],
      select: REVISION_SUMMARY_SELECT,
    });
    return {
      success: true as const,
      data: words.map(({ meanings, wordLevels, audioId, ...word }) => ({
        ...word,
        meaningVi: meanings.find((m) => m.meaningVi)?.meaningVi ?? null,
        meaningEn: meanings.find((m) => m.meaningEn)?.meaningEn ?? null,
        levels: wordLevels.map((row) => row.level.code),
        hasAudio: audioId !== null,
        latestRevision: revisions.find((r) => r.entityId === word.id) ?? null,
      })),
      meta: pageMeta(query, total),
    };
  }

  async getWord(actor: CmsActor, wordId: number) {
    assertAdminActor(actor);
    const word = await this.prisma.word.findUnique({
      where: { id: wordId },
      select: WORD_ADMIN_SELECT,
    });
    if (!word) throw new NotFoundException('Word not found.');
    const [meanings, levels, revisions] = await Promise.all([
      this.prisma.wordMeaning.findMany({
        where: { wordId },
        orderBy: { meaningOrder: 'asc' },
        select: {
          id: true,
          meaningOrder: true,
          meaningVi: true,
          meaningEn: true,
          partOfSpeech: true,
          dataSourceId: true,
          dataSource: { select: { code: true } },
        },
      }),
      this.prisma.wordLevel.findMany({
        where: { wordId },
        orderBy: { level: { orderIndex: 'asc' } },
        select: {
          levelId: true,
          dataSourceId: true,
          level: { select: { code: true } },
          dataSource: { select: { code: true } },
        },
      }),
      // shortcut: every revision, unpaginated; paginate when histories grow.
      this.prisma.contentRevision.findMany({
        where: { entityType: 'word', entityId: wordId },
        orderBy: [{ revision: 'desc' }, { id: 'desc' }],
        select: REVISION_SELECT,
      }),
    ]);
    return {
      success: true as const,
      data: {
        word,
        meanings: meanings.map(({ dataSource, ...m }) => ({
          ...m,
          source: dataSource?.code ?? null,
        })),
        levels: levels.map(({ level, dataSource, ...row }) => ({
          ...row,
          code: level.code,
          source: dataSource?.code ?? null,
        })),
        revisions,
        /** Prefill for the editor; keeps source levels the latest revision asked for. */
        currentSnapshot: await liveSnapshot(
          this.prisma,
          word,
          revisions[0] ? parseWordSnapshot(revisions[0].snapshot).levelIds : [],
        ),
      },
    };
  }

  async createWord(
    actor: CmsActor,
    dto: WordRevisionDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    const snapshot = wordSnapshot(dto);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        await lockActiveCmsActor(tx, actor.id);
        await lockLevels(tx, snapshot.levelIds);
        const { word, revision } = await this.createDraftInTx(
          tx,
          actor.id,
          snapshot,
        );
        await audit(tx, actor.id, context, 'word.created', word, revision);
        return {
          success: true as const,
          data: { word, revision, idempotent: false },
        };
      }),
    );
  }

  async createWordRevision(
    actor: CmsActor,
    wordId: number,
    dto: WordRevisionDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    const snapshot = wordSnapshot(dto);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const word = await this.lockWord(
          tx,
          actor.id,
          'word.create_revision',
          wordId,
          snapshot.levelIds,
        );
        assertMutable(word);
        const latest = await latestRevision(tx, wordId);
        const contentHash = sha256CanonicalJson(snapshot);
        if (
          latest &&
          (latest.contentHash === contentHash ||
            canonicalJson(latest.snapshot) === canonicalJson(snapshot))
        ) {
          return {
            success: true as const,
            data: { word, revision: latest, idempotent: true },
          };
        }
        const { word: current, revision } = await this.addRevisionInTx(
          tx,
          actor.id,
          word,
          latest,
          snapshot,
        );
        await audit(
          tx,
          actor.id,
          context,
          'word.revision_created',
          current,
          revision,
        );
        return {
          success: true as const,
          data: { word: current, revision, idempotent: false },
        };
      }),
    );
  }

  async reviewWordRevision(
    actor: CmsActor,
    wordId: number,
    revisionId: number,
    dto: ReviewRevisionDto,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const word = await this.lockWord(tx, actor.id, 'word.review', wordId);
        assertMutable(word);
        const revision = await requestedLatestRevision(tx, wordId, revisionId);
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
          select: {
            id: true,
            revisionId: true,
            reviewerId: true,
            decision: true,
            note: true,
            createdAt: true,
          },
        });
        await audit(tx, actor.id, context, 'word.reviewed', word, revision, {
          status: dto.decision,
        });
        return {
          success: true as const,
          data: { revision, review, idempotent: false },
        };
      }),
    );
  }

  async publishWordRevision(
    actor: CmsActor,
    wordId: number,
    revisionId: number,
    context: MutationContext,
  ) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        // Revisions are immutable: read the target levels before the locks.
        const requested = await tx.contentRevision.findFirst({
          where: { id: revisionId, entityType: 'word', entityId: wordId },
          select: { snapshot: true },
        });
        const target = requested ? parseWordSnapshot(requested.snapshot) : null;
        const word = await this.lockWord(
          tx,
          actor.id,
          'word.publish',
          wordId,
          target?.levelIds,
        );
        assertMutable(word);
        const revision = await requestedLatestRevision(tx, wordId, revisionId);
        const snapshot = parseWordSnapshot(revision.snapshot);
        const live = await liveSnapshot(tx, word, snapshot.levelIds);
        const action = decidePublishAction({
          requestedRevisionId: revisionId,
          latestRevisionId: revision.id,
          latestDecision: revision.reviews[0]?.decision ?? null,
          liveContentHash:
            word.status === 'published' ? sha256CanonicalJson(live) : null,
          requestedContentHash: requireContentHash(revision.contentHash),
          liveContentMatchesRevision:
            word.status === 'published' &&
            canonicalJson(live) === canonicalJson(snapshot),
        });
        if (action === 'idempotent') {
          return {
            success: true as const,
            data: { word, revision, idempotent: true },
          };
        }
        const sourceMeanings = await tx.wordMeaning.aggregate({
          where: { wordId, dataSourceId: { not: null } },
          _count: { _all: true },
          _max: { meaningOrder: true },
        });
        if (sourceMeanings._count._all + snapshot.meanings.length === 0) {
          throw new ConflictException({
            code: 'WORD_NO_MEANING',
            message: 'A published word needs at least one meaning.',
          });
        }
        await applyMeaningsAndLevels(
          tx,
          wordId,
          snapshot,
          sourceMeanings._max.meaningOrder ?? 0,
        );
        const published = await tx.word.update({
          where: { id: wordId },
          data: {
            ...wordFields(snapshot),
            status: 'published',
            publishedAt: new Date(),
            publishedById: actor.id,
            updatedById: actor.id,
          },
          select: WORD_ADMIN_SELECT,
        });
        await audit(
          tx,
          actor.id,
          context,
          'word.published',
          published,
          revision,
        );
        return {
          success: true as const,
          data: { word: published, revision, idempotent: false },
        };
      }),
    );
  }

  async archiveWord(actor: CmsActor, wordId: number, context: MutationContext) {
    assertAdminActor(actor);
    return runCmsMutation(() =>
      this.prisma.$transaction(async (tx) => {
        const word = await this.lockWord(tx, actor.id, 'word.archive', wordId);
        if (word.deletedAt !== null || word.status === 'archived') {
          return { success: true as const, data: { word, idempotent: true } };
        }
        const archived = await tx.word.update({
          where: { id: wordId },
          data: {
            status: 'archived',
            deletedAt: new Date(),
            updatedById: actor.id,
          },
          select: WORD_ADMIN_SELECT,
        });
        await audit(
          tx,
          actor.id,
          context,
          'word.archived',
          archived,
          await latestRevision(tx, wordId),
        );
        return {
          success: true as const,
          data: { word: archived, idempotent: false },
        };
      }),
    );
  }

  /** A draft word with revision 1; the caller locks the Levels and audits. */
  async createDraftInTx(tx: Tx, actorId: number, snapshot: WordSnapshot) {
    const word = await tx.word.create({
      data: {
        ...wordFields(snapshot),
        status: 'draft',
        createdById: actorId,
        updatedById: actorId,
      },
      select: WORD_ADMIN_SELECT,
    });
    const revision = await createRevision(tx, actorId, word.id, 1, snapshot);
    return { word, revision };
  }

  /** The next revision of a locked word; the caller audits. */
  async addRevisionInTx(
    tx: Tx,
    actorId: number,
    word: WordRow,
    latest: RevisionRow | null,
    snapshot: WordSnapshot,
  ) {
    const revision = await createRevision(
      tx,
      actorId,
      word.id,
      (latest?.revision ?? 0) + 1,
      snapshot,
    );
    // A published word keeps serving its live row until the next publish.
    const current =
      word.status === 'draft'
        ? await tx.word.update({
            where: { id: word.id },
            data: { ...wordFields(snapshot), updatedById: actorId },
            select: WORD_ADMIN_SELECT,
          })
        : word;
    return { word: current, revision };
  }

  /** Actor → Level(s) FOR SHARE in id order → Word FOR UPDATE. */
  private async lockWord(
    tx: Tx,
    actorId: number,
    operation: CmsTransactionOperation,
    wordId: number,
    levelIds: number[] = [],
  ) {
    await lockActiveCmsActor(tx, actorId);
    const checkpoint = {
      operation,
      entityType: 'word' as const,
      entityId: wordId,
      transaction: tx,
    };
    await this.coordinator.checkpoint({ ...checkpoint, phase: 'before_lock' });
    await lockLevels(tx, levelIds);
    const rows = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "Word" WHERE "id" = ${wordId} FOR UPDATE
    `;
    if (rows.length === 0) throw new NotFoundException('Word not found.');
    await this.coordinator.checkpoint({ ...checkpoint, phase: 'after_lock' });
    return tx.word.findUniqueOrThrow({
      where: { id: wordId },
      select: WORD_ADMIN_SELECT,
    });
  }
}

function createRevision(
  tx: Tx,
  authorId: number,
  wordId: number,
  revision: number,
  snapshot: WordSnapshot,
) {
  return tx.contentRevision.create({
    data: {
      entityType: 'word',
      entityId: wordId,
      revision,
      snapshot,
      contentHash: sha256CanonicalJson(snapshot),
      authorId,
    },
    select: REVISION_SELECT,
  });
}

/**
 * Locks the Levels FOR SHARE; each must exist and not be archived (404).
 * `missingOk`: the import reports a missing Level as a row error instead.
 */
export async function lockLevels(
  tx: Tx,
  levelIds: readonly number[],
  { missingOk = false } = {},
) {
  if (levelIds.length === 0) return;
  const ids = [...new Set(levelIds)].sort((a, b) => a - b);
  const rows = await tx.$queryRaw<Array<{ id: number }>>`
    SELECT "id" FROM "Level"
    WHERE "id" IN (${Prisma.join(ids)}) AND "deletedAt" IS NULL
    ORDER BY "id" FOR SHARE
  `;
  if (rows.length !== ids.length && !missingOk) {
    throw new NotFoundException('Level not found.');
  }
}

function searchConditions(q: string): Prisma.WordWhereInput[] {
  // shortcut: LIKE '%q%' on hanzi/meanings may scan when the trigram indexes
  // (public-only partial) do not apply; q ≤ 64 and limit ≤ 50 keep it cheap
  // enough for the admin list — add admin trigram indexes if it gets slow.
  const pinyin = normalizePinyin(q);
  const meaning = normalizeMeaning(q);
  return [
    { hanzi: { contains: q } },
    ...(pinyin ? [{ pinyinNormalized: { startsWith: pinyin } }] : []),
    ...(meaning
      ? [
          {
            meanings: {
              some: {
                OR: [
                  { meaningViNormalized: { contains: meaning } },
                  { meaningEnNormalized: { contains: meaning } },
                ],
              },
            },
          },
        ]
      : []),
  ];
}

function wordFields(snapshot: WordSnapshot) {
  return {
    hanzi: snapshot.hanzi,
    traditional: snapshot.traditional,
    pinyin: snapshot.pinyin,
    pinyinNormalized: snapshot.pinyin,
    pinyinTone: snapshot.pinyinTone,
    hanViet: snapshot.hanViet,
    isPure: PURE_HAN.test(snapshot.hanzi),
  };
}

/**
 * The live word as a snapshot: its row, the admin-owned meanings and levels.
 * A level in `wantedLevelIds` that a source already gives counts as present:
 * publish cannot add an admin row next to it (`@@unique([wordId, levelId])`).
 */
export async function liveSnapshot(
  db: Tx,
  word: Pick<
    WordRow,
    'id' | 'hanzi' | 'traditional' | 'pinyin' | 'pinyinTone' | 'hanViet'
  >,
  wantedLevelIds: readonly number[],
): Promise<WordSnapshot> {
  const [meanings, levels] = await Promise.all([
    db.wordMeaning.findMany({
      where: { wordId: word.id, ...ADMIN_OWNED },
      orderBy: { meaningOrder: 'asc' },
      select: { meaningVi: true, meaningEn: true, partOfSpeech: true },
    }),
    db.wordLevel.findMany({
      where: {
        wordId: word.id,
        OR: [ADMIN_OWNED, { levelId: { in: [...wantedLevelIds] } }],
      },
      select: { levelId: true },
    }),
  ]);
  return wordSnapshot({
    ...word,
    levelIds: levels.map((row) => row.levelId),
    meanings,
  });
}

/**
 * Replaces the admin-owned meanings (after every source meaning, in snapshot
 * order) and sets the admin-owned levels. Rows with a DataSource stay as they
 * are; a level a source already gives the word is not duplicated.
 */
async function applyMeaningsAndLevels(
  tx: Tx,
  wordId: number,
  snapshot: WordSnapshot,
  lastSourceOrder: number,
) {
  await tx.wordMeaning.deleteMany({ where: { wordId, ...ADMIN_OWNED } });
  await tx.wordMeaning.createMany({
    data: snapshot.meanings.map((m, index) => ({
      wordId,
      meaningOrder: lastSourceOrder + index + 1,
      meaningVi: m.meaningVi,
      meaningEn: m.meaningEn,
      meaningViNormalized: m.meaningVi ? normalizeMeaning(m.meaningVi) : null,
      meaningEnNormalized: m.meaningEn ? normalizeMeaning(m.meaningEn) : null,
      partOfSpeech: m.partOfSpeech,
    })),
  });
  await tx.wordLevel.deleteMany({
    where: { wordId, ...ADMIN_OWNED, levelId: { notIn: snapshot.levelIds } },
  });
  await tx.wordLevel.createMany({
    data: snapshot.levelIds.map((levelId) => ({ wordId, levelId })),
    skipDuplicates: true,
  });
}

function assertMutable(word: { deletedAt: Date | null }) {
  if (word.deletedAt !== null) {
    throw new ConflictException({
      code: 'CONTENT_ARCHIVED',
      message: 'Archived Word cannot be changed.',
    });
  }
}

function latestRevision(tx: Tx, wordId: number) {
  return tx.contentRevision.findFirst({
    where: { entityType: 'word', entityId: wordId },
    orderBy: [{ revision: 'desc' }, { id: 'desc' }],
    select: REVISION_SELECT,
  });
}

async function requestedLatestRevision(
  tx: Tx,
  wordId: number,
  revisionId: number,
) {
  const latest = await latestRevision(tx, wordId);
  if (latest?.id === revisionId) return latest;
  const exists = await tx.contentRevision.count({
    where: { id: revisionId, entityType: 'word', entityId: wordId },
  });
  if (exists === 0) throw new NotFoundException('Content revision not found.');
  throw new ConflictException({
    code: 'REVISION_NOT_LATEST',
    message: 'Only the latest content revision can be used for this action.',
  });
}

function audit(
  tx: Tx,
  actorId: number,
  context: MutationContext,
  action: string,
  word: { id: number; status: string },
  revision: { revision: number; contentHash: string | null } | null,
  override: { status?: string } = {},
) {
  return tx.auditLog.create({
    data: {
      actorId,
      action,
      targetType: 'word',
      targetId: String(word.id),
      correlationId: context.correlationId,
      afterSummary: {
        entityType: 'word',
        entityId: word.id,
        revision: revision?.revision ?? null,
        status: override.status ?? word.status,
        contentHash: revision?.contentHash ?? null,
      },
    },
    select: { id: true },
  });
}

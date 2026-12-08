import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import {
  DEFAULT_USER_PROFILE,
  validateTimezone,
} from '../user/validation/user-profile.validator';
import { AiAccessService } from './ai-access.service';
import { AI_CHAT_CONFIG, type AiChatConfig } from './ai-chat-config';
import { deleteAiConversation, deleteAllAiConversations } from './ai-chat-data';
import { resolveCitations, storedCitations } from './ai-citations';
import {
  aiChatNotAvailable,
  aiConversationNotFound,
  aiMessageNotFound,
} from './ai-errors';
import { aiQuotaDay } from './ai-quota-day';
import { refundStaleTurns } from './ai-turn-ledger';
import type {
  AiConversationPageDto,
  AiCursorQueryDto,
  AiFeedbackSavedDto,
  AiMessageListQueryDto,
  AiMessagePageDto,
  AiSettingsDto,
  AiStatusDto,
  SaveAiFeedbackDto,
} from './dto/ai.dto';

/** One page of an id-ordered list read with `take: limit + 1`. */
export function toCursorPage<T extends { id: number }>(
  rows: T[],
  limit: number,
): { items: T[]; nextCursor: number | null } {
  const items = rows.slice(0, limit);
  return {
    items,
    nextCursor: rows.length > limit ? items[items.length - 1].id : null,
  };
}

/** At most `max` UTF-16 units, never ending in half a surrogate pair. */
export function cutUtf16(text: string, max: number): string {
  if (text.length <= max) return text;
  const last = text.charCodeAt(max - 1);
  return text.slice(0, last >= 0xd800 && last <= 0xdbff ? max - 1 : max);
}

// trimEnd: the cut may land right after a space.
const cutLine = (line: string | null | undefined, max: number) =>
  line == null ? null : cutUtf16(line, max).trimEnd();

const TITLE_MAX = 80;
const PREVIEW_MAX = 120;

/**
 * The first message of `role` of conversation `c`, on one line. `\s` alone
 * misses U+3000 and U+00A0 under a C locale. Cut here (in code points) so a
 * long text never leaves the database.
 */
const firstLine = (role: 'user' | 'model', max: number) => Prisma.sql`(
  SELECT left(btrim(regexp_replace(m."text", '[\\s\\u3000\\u00a0]+', ' ', 'g')), ${max}::int)
  FROM "AiMessage" m
  WHERE m."conversationId" = c.id AND m."role" = ${role}::"AiMessageRole"
  ORDER BY m."id" LIMIT 1)`;

/** M7.4c3: the learner's side of the AI chat, except sending a message. */
@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AiAccessService,
    @Inject(AI_CHAT_CONFIG) private readonly config: AiChatConfig,
  ) {}

  /**
   * chat-spec §1.2, §6. Without access, or with the kill switch off in the
   * database, the answer is `{ available: false }` and nothing else, plus
   * `hasHistory` while there is history left to delete.
   */
  async status(userId: number, now = new Date()): Promise<AiStatusDto> {
    const access = await this.access.findAccess(userId);
    const runtime =
      access === null
        ? null
        : await this.prisma.aiRuntimeState.findUnique({
            where: { id: 1 },
            select: { enabled: true, blockedUntil: true },
          });
    if (access === null || runtime?.enabled === false) {
      const history = await this.prisma.aiConversation.findFirst({
        where: { userId },
        select: { id: true },
      });
      return history === null
        ? { available: false }
        : { available: false, hasHistory: true };
    }

    // chat-spec §4: a reservation left behind is handed back at the next read.
    await refundStaleTurns(this.prisma, userId);
    const profile = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { timezone: true },
    });
    const zone = validateTimezone(profile?.timezone);
    const { day, resetsAt } = aiQuotaDay(
      now,
      zone.valid ? zone.normalized : DEFAULT_USER_PROFILE.timezone,
    );
    const usage = await this.prisma.aiUsageDay.findUnique({
      where: { userId_day: { userId, day: new Date(`${day}T00:00:00.000Z`) } },
      select: { used: true },
    });
    const used = usage?.used ?? 0;
    const limit = this.config.dailyTurns;
    const pausedUntil = runtime?.blockedUntil ?? null;
    return {
      available: true,
      tutorEnabled: access.tutorEnabled,
      used,
      limit,
      remaining: Math.max(0, limit - used),
      resetsAt,
      ...(pausedUntil !== null && pausedUntil > now ? { pausedUntil } : {}),
    };
  }

  /**
   * Newest first. `title` and `preview` are the first question and the first
   * answer (refused or cut short included) of each conversation.
   */
  async listConversations(
    userId: number,
    query: AiCursorQueryDto,
  ): Promise<AiConversationPageDto> {
    const rows = await this.prisma.aiConversation.findMany({
      where: {
        userId,
        ...(query.cursor === undefined ? {} : { id: { lt: query.cursor } }),
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
      select: { id: true, kind: true, createdAt: true },
    });
    const page = toCursorPage(rows, query.limit);
    if (page.items.length === 0) return { ...page, items: [] };
    // One statement for the whole page; each subquery walks the index
    // AiMessage(conversationId, id) from its start and stops at the first hit.
    const lines = await this.prisma.$queryRaw<
      { id: number; title: string | null; preview: string | null }[]
    >(Prisma.sql`
      SELECT c.id, ${firstLine('user', TITLE_MAX)} AS title,
        ${firstLine('model', PREVIEW_MAX)} AS preview
      FROM unnest(${page.items.map((row) => row.id)}::int[]) AS c(id)`);
    const byId = new Map(lines.map((line) => [line.id, line]));
    return {
      ...page,
      items: page.items.map((row) => {
        const line = byId.get(row.id);
        return {
          ...row,
          title: cutLine(line?.title, TITLE_MAX),
          preview: cutLine(line?.preview, PREVIEW_MAX),
        };
      }),
    };
  }

  /**
   * Oldest first, or newest first with `order=desc`. The cursor is the id of
   * the last item of the page before, so a message that arrives between two
   * pages comes last going up and never shows going down.
   * A foreign conversation answers like a missing one.
   */
  async listMessages(
    userId: number,
    conversationId: number,
    query: AiMessageListQueryDto,
  ): Promise<AiMessagePageDto> {
    const owned = await this.prisma.aiConversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });
    if (owned === null) throw aiConversationNotFound();

    const beyond = query.order === 'desc' ? 'lt' : 'gt';
    const rows = await this.prisma.aiMessage.findMany({
      where: {
        conversationId,
        ...(query.cursor === undefined
          ? {}
          : { id: { [beyond]: query.cursor } }),
      },
      orderBy: { id: query.order },
      take: query.limit + 1,
      select: {
        id: true,
        role: true,
        text: true,
        citations: true,
        incomplete: true,
        refused: true,
        outOfCurriculum: true,
        createdAt: true,
        feedback: { select: { rating: true } },
      },
    });
    // §3.1: one lookup for the whole page, not one per message.
    const citations = await resolveCitations(
      this.prisma,
      rows.map((row) => storedCitations(row.citations)),
    );
    return toCursorPage(
      rows.map(({ feedback, ...message }, index) => ({
        ...message,
        citations: citations[index],
        feedbackRating: feedback?.rating ?? null,
      })),
      query.limit,
    );
  }

  /** Q391. Idempotent: the caller never learns whether the id existed. */
  async deleteConversation(
    userId: number,
    conversationId: number,
  ): Promise<void> {
    await deleteAiConversation(this.prisma, userId, conversationId);
  }

  async deleteAllConversations(userId: number): Promise<void> {
    await deleteAllAiConversations(this.prisma, userId);
  }

  /**
   * Q392: one rating per model answer of the caller; sending again replaces
   * it. The question (the learner message right before the answer) and the
   * answer are copied for the admin report page.
   */
  async saveFeedback(
    userId: number,
    messageId: number,
    dto: SaveAiFeedbackDto,
  ): Promise<AiFeedbackSavedDto> {
    const answer = await this.prisma.aiMessage.findFirst({
      where: { id: messageId, role: 'model', conversation: { userId } },
      select: { text: true, conversationId: true },
    });
    if (answer === null) throw aiMessageNotFound();
    const question = await this.prisma.aiMessage.findFirst({
      where: {
        conversationId: answer.conversationId,
        role: 'user',
        id: { lt: messageId },
      },
      orderBy: { id: 'desc' },
      select: { text: true },
    });

    const data = {
      rating: dto.rating,
      reason: dto.reason ?? null,
      note: dto.note ?? null,
      questionText: question?.text ?? '',
      answerText: answer.text,
    };
    await this.prisma.aiFeedback.upsert({
      where: { messageId },
      create: { messageId, ...data },
      update: data,
    });
    return {
      messageId,
      rating: data.rating,
      reason: data.reason,
      note: data.note,
    };
  }

  /** Q391: the AI-tutor switch lives on the grant row. */
  async updateSettings(
    userId: number,
    dto: AiSettingsDto,
  ): Promise<AiSettingsDto> {
    const { count } = await this.prisma.aiChatAccess.updateMany({
      where: { userId, revokedAt: null },
      data: { tutorEnabled: dto.tutorEnabled },
    });
    // Revoked between the access guard and this statement.
    if (count !== 1) throw aiChatNotAvailable();
    return { tutorEnabled: dto.tutorEnabled };
  }
}

import { Inject, Injectable } from '@nestjs/common';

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

  /** Newest first. */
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
    return toCursorPage(rows, query.limit);
  }

  /** Oldest first. A foreign conversation answers like a missing one. */
  async listMessages(
    userId: number,
    conversationId: number,
    query: AiCursorQueryDto,
  ): Promise<AiMessagePageDto> {
    const owned = await this.prisma.aiConversation.findFirst({
      where: { id: conversationId, userId },
      select: { id: true },
    });
    if (owned === null) throw aiConversationNotFound();

    const rows = await this.prisma.aiMessage.findMany({
      where: {
        conversationId,
        ...(query.cursor === undefined ? {} : { id: { gt: query.cursor } }),
      },
      orderBy: { id: 'asc' },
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

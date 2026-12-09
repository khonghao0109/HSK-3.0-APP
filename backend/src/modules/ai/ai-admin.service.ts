import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../prisma/prisma.service';
import {
  type AdminUserActor,
  type AdminUserMutationContext,
  AdminUsersService,
  userNotFound,
} from '../admin-users/admin-users.service';
import { aiAccessUserNotActive } from './ai-errors';
import { toCursorPage } from './ai.service';
import type {
  AdminAiFeedbackPageDto,
  AiAccessDto,
  AiFeedbackQueryDto,
  AiRuntimeDto,
  SetAiAccessDto,
  SetAiRuntimeDto,
} from './dto/ai-admin.dto';

type AccessRow = {
  kind: string;
  grantedAt: Date;
  revokedAt: Date | null;
} | null;

const ACCESS_SELECT = {
  kind: true,
  grantedAt: true,
  revokedAt: true,
} satisfies Prisma.AiChatAccessSelect;

const RUNTIME_SELECT = {
  enabled: true,
  reason: true,
  blockedUntil: true,
  updatedAt: true,
} satisfies Prisma.AiRuntimeStateSelect;

const isGranted = (row: AccessRow): row is NonNullable<AccessRow> =>
  row !== null && row.revokedAt === null;

const projectAccess = (userId: number, row: AccessRow): AiAccessDto => ({
  userId,
  granted: isGranted(row),
  kind: row?.kind ?? null,
  grantedAt: row?.grantedAt ?? null,
  revokedAt: row?.revokedAt ?? null,
});

/** Audit summaries carry the grant state only, never who the account is. */
const accessSummary = (row: AccessRow) =>
  isGranted(row) ? { granted: true, kind: row.kind } : { granted: false };

/**
 * M7.4c3: the admin side of the AI chat (chat-spec §1.1, §5, Q392). Grants are
 * given one account at a time; every change writes its `AuditLog` row in the
 * same transaction.
 */
@Injectable()
export class AiAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly adminUsers: AdminUsersService,
  ) {}

  async getAccess(userId: number): Promise<AiAccessDto> {
    const target = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { status: true, aiChatAccess: { select: ACCESS_SELECT } },
    });
    if (target === null || target.status === 'anonymized') throw userNotFound();
    return projectAccess(userId, target.aiChatAccess);
  }

  /** Grant (create or un-revoke) or revoke. Repeating the current state changes nothing. */
  async setAccess(
    actor: AdminUserActor,
    userId: number,
    dto: SetAiAccessDto,
    context: AdminUserMutationContext,
  ): Promise<AiAccessDto> {
    return this.adminUsers.mutate(actor, async (tx) => {
      const targets = await tx.$queryRaw<
        Array<{ status: string; deletedAt: Date | null }>
      >(Prisma.sql`
        SELECT status::text AS status, "deletedAt"
        FROM "User" WHERE id = ${userId} FOR UPDATE
      `);
      const target = targets[0];
      if (target === undefined || target.status === 'anonymized')
        throw userNotFound();
      const current = await tx.aiChatAccess.findUnique({
        where: { userId },
        select: ACCESS_SELECT,
      });

      let next: AccessRow;
      if (dto.granted) {
        // Validation made `kind` required here; fail closed if it ever is not.
        if (dto.kind === undefined) throw new Error('kind is required.');
        if (target.status !== 'active' || target.deletedAt !== null)
          throw aiAccessUserNotActive();
        if (isGranted(current) && current.kind === dto.kind)
          return projectAccess(userId, current);
        // The learner's `tutorEnabled` survives a revoke and a new grant.
        next = await tx.aiChatAccess.upsert({
          where: { userId },
          create: { userId, kind: dto.kind, grantedById: actor.id },
          update: {
            kind: dto.kind,
            grantedById: actor.id,
            grantedAt: new Date(),
            revokedAt: null,
          },
          select: ACCESS_SELECT,
        });
      } else {
        if (!isGranted(current)) return projectAccess(userId, current);
        next = await tx.aiChatAccess.update({
          where: { userId },
          data: { revokedAt: new Date() },
          select: ACCESS_SELECT,
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: dto.granted ? 'ai.access_granted' : 'ai.access_revoked',
          targetType: 'user',
          targetId: String(userId),
          correlationId: context.correlationId,
          beforeSummary: accessSummary(current),
          afterSummary: accessSummary(next),
        },
      });
      return projectAccess(userId, next);
    });
  }

  /** The kill switch as it stands; no row means the chat was never switched. */
  async getRuntime(): Promise<AiRuntimeDto> {
    const state = await this.prisma.aiRuntimeState.findUnique({
      where: { id: 1 },
      select: RUNTIME_SELECT,
    });
    return (
      state ?? {
        enabled: true,
        reason: null,
        blockedUntil: null,
        updatedAt: null,
      }
    );
  }

  /**
   * The database kill switch: one row (`id = 1`), no row meaning "enabled".
   * A provider quota pause (`blockedUntil`) is not the admin's to end: it
   * lasts until the next Pacific midnight (ADR-010 §5).
   */
  async setRuntime(
    actor: AdminUserActor,
    dto: SetAiRuntimeDto,
    context: AdminUserMutationContext,
  ): Promise<AiRuntimeDto> {
    return this.adminUsers.mutate(actor, async (tx) => {
      const before = await tx.aiRuntimeState.findUnique({
        where: { id: 1 },
        select: { enabled: true },
      });
      const data = {
        enabled: dto.enabled,
        reason: dto.reason ?? null,
        updatedById: actor.id,
      };
      const state = await tx.aiRuntimeState.upsert({
        where: { id: 1 },
        create: { id: 1, ...data },
        update: data,
        select: RUNTIME_SELECT,
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: dto.enabled ? 'ai.runtime_enabled' : 'ai.runtime_disabled',
          targetType: 'ai_runtime',
          targetId: '1',
          correlationId: context.correlationId,
          beforeSummary: { enabled: before?.enabled ?? true },
          afterSummary: { enabled: state.enabled, reason: state.reason },
        },
      });
      return state;
    });
  }

  /** Q392: rated exchanges, newest first; no learner identity is selected. */
  async listFeedback(
    query: AiFeedbackQueryDto,
  ): Promise<AdminAiFeedbackPageDto> {
    const rows = await this.prisma.aiFeedback.findMany({
      where: {
        rating: query.rating,
        ...(query.cursor === undefined ? {} : { id: { lt: query.cursor } }),
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
      select: {
        id: true,
        rating: true,
        reason: true,
        note: true,
        questionText: true,
        answerText: true,
        createdAt: true,
      },
    });
    return toCursorPage(rows, query.limit);
  }
}

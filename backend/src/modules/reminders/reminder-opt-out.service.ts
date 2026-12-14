import { createHash } from 'node:crypto';

import { BadRequestException, Injectable } from '@nestjs/common';

import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { PrismaService } from '../../prisma/prisma.service';

/** Shorter than the 35-day retention of dispatch rows, so the hash outlives the token. */
export const REMINDER_OPT_OUT_TTL_DAYS = 30;

export const REMINDER_LINK_INVALID = {
  code: 'REMINDER_LINK_INVALID',
  message: 'This reminder link is invalid or has expired.',
};

/** Only this sha256 (hex) is stored; the raw token is only in the email. */
export function hashOptOutToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * M5.8 (Q480): the one-click "Tắt nhắc nhở" link of the study reminder email.
 * Turns `reminderEnabled` off on the active goal, as `updateReminder` does
 * (no audit there either), so the app reminder (M7.3) stops too.
 */
@Injectable()
export class ReminderOptOutService {
  constructor(private readonly prisma: PrismaService) {}

  optOut(
    token: string,
  ): Promise<ApiSuccessResponse<{ reminderEnabled: false }>> {
    const hash = hashOptOutToken(token);
    return this.prisma.$transaction(async (tx) => {
      // Unknown, expired and no-longer-active accounts get one answer.
      const rows = await tx.$queryRaw<Array<{ id: number }>>`
        SELECT u."id"
        FROM "StudyReminderDispatch" d
        JOIN "User" u ON u."id" = d."userId"
        WHERE d."optOutTokenHash" = ${hash}
          AND d."createdAt" > now() - make_interval(days => ${REMINDER_OPT_OUT_TTL_DAYS}::int)
          AND u."status" = 'active'
          AND u."deletedAt" IS NULL
        FOR UPDATE OF u
      `;
      if (rows.length !== 1) {
        throw new BadRequestException(REMINDER_LINK_INVALID);
      }
      const turnedOff = await tx.userGoal.updateMany({
        where: { userId: rows[0].id, isActive: true, reminderEnabled: true },
        data: { reminderEnabled: false, reminderTime: null },
      });
      // M5.5: counted on the admin dashboard, once per email.
      if (turnedOff.count > 0) {
        await tx.studyReminderDispatch.updateMany({
          where: { optOutTokenHash: hash, optedOutAt: null },
          data: { optedOutAt: new Date() },
        });
      }
      return {
        success: true as const,
        data: { reminderEnabled: false as const },
      };
    });
  }
}

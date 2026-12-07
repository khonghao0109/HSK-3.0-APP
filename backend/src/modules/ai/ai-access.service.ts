import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../../prisma/prisma.service';
import { AI_CHAT_CONFIG, type AiChatConfig } from './ai-chat-config';

/**
 * The one place that decides who may chat (chat-spec §1): the feature flag is
 * on, an admin granted the account and did not revoke it (Q393), and the
 * account is active. Suspended, deletion-pending and anonymized accounts have
 * no access even while their grant row is still there.
 */
@Injectable()
export class AiAccessService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_CHAT_CONFIG) private readonly config: AiChatConfig,
  ) {}

  /** The caller's effective grant, or `null` when chat is not available. */
  async findAccess(userId: number): Promise<{ tutorEnabled: boolean } | null> {
    if (!this.config.enabled) return null;
    return this.prisma.aiChatAccess.findFirst({
      where: {
        userId,
        revokedAt: null,
        user: { status: 'active', deletedAt: null },
      },
      select: { tutorEnabled: true },
    });
  }
}

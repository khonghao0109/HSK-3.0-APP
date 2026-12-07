import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common';

import { AiAccessService } from './ai-access.service';
import { AI_CHAT_CONFIG, type AiChatConfig } from './ai-chat-config';
import { aiChatNotAvailable } from './ai-errors';

/** chat-spec §1.2 row 1: runs before JWT, so a disabled chat is a 404 to everyone. */
@Injectable()
export class AiChatFeatureGuard implements CanActivate {
  constructor(@Inject(AI_CHAT_CONFIG) private readonly config: AiChatConfig) {}

  canActivate(): boolean {
    if (!this.config.enabled) throw aiChatNotAvailable();
    return true;
  }
}

/**
 * chat-spec §1.2 row 3: runs after JWT and before the body is validated, so an
 * account without access gets the same 404 whatever it sends.
 */
@Injectable()
export class AiChatAccessGuard implements CanActivate {
  constructor(private readonly access: AiAccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user: { id: number } }>();
    if ((await this.access.findAccess(user.id)) === null)
      throw aiChatNotAvailable();
    return true;
  }
}

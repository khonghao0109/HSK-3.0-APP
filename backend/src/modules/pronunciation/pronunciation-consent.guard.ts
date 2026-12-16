import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConsentService } from '../legal/consent.service';

/** Q386: without the separate consent the request stops here, before its recording is read. */
@Injectable()
export class PronunciationConsentGuard implements CanActivate {
  constructor(private readonly consents: ConsentService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { user } = context
      .switchToHttp()
      .getRequest<{ user: { id: number } }>();
    if (await this.consents.hasOptionalConsent(user.id, 'pronunciation'))
      return true;
    throw new ForbiddenException({
      code: 'PRONUNCIATION_CONSENT_REQUIRED',
      message: 'Agree to pronunciation scoring before sending a recording.',
    });
  }
}

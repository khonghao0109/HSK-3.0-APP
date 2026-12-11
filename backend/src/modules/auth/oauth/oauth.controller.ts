import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { ipTracker } from '../../../common/guards/custom-throttler.guard';
import { ApiEnvelope } from '../../../common/openapi/api-envelope.decorator';
import { AuthTokenResponseDto } from '../dto/auth-response.dto';
import { isOAuthProvider, type OAuthProviderName } from './oauth-providers';
import {
  OAuthAuthorizeDto,
  OAuthAuthorizeResponseDto,
  OAuthCallbackDto,
  OAuthCallbackResponseDto,
  OAuthExchangeDto,
  OAuthProvidersResponseDto,
} from './oauth.dto';
import { OAuthService } from './oauth.service';

const limit = (perMinute: number) => () =>
  process.env.NODE_ENV === 'test' ? 1_000 : perMinute;

function providerOf(value: string): OAuthProviderName {
  if (!isOAuthProvider(value)) {
    throw new NotFoundException({
      code: 'OAUTH_PROVIDER_DISABLED',
      message: 'This sign-in provider is not available.',
    });
  }
  return value;
}

/** M2.1e (Q448–Q452): Google/Facebook sign-in, docs/auth/social-sign-in.md. */
@Controller('auth/oauth')
export class OAuthController {
  constructor(private readonly oauth: OAuthService) {}

  @Get('providers')
  @Throttle({
    default: { limit: limit(60), ttl: 60_000, getTracker: ipTracker },
  })
  @ApiEnvelope(OAuthProvidersResponseDto)
  providers(): OAuthProvidersResponseDto {
    return this.oauth.enabledProviders();
  }

  @Post(':provider/authorize')
  @HttpCode(HttpStatus.OK)
  @Throttle({
    default: { limit: limit(20), ttl: 60_000, getTracker: ipTracker },
  })
  @ApiEnvelope(OAuthAuthorizeResponseDto)
  authorize(
    @Param('provider') provider: string,
    @Body() dto: OAuthAuthorizeDto,
  ): Promise<OAuthAuthorizeResponseDto> {
    return this.oauth.authorize(providerOf(provider), dto);
  }

  @Post(':provider/callback')
  @HttpCode(HttpStatus.OK)
  @Throttle({
    default: { limit: limit(20), ttl: 60_000, getTracker: ipTracker },
  })
  @ApiEnvelope(OAuthCallbackResponseDto)
  async callback(
    @Param('provider') provider: string,
    @Body() dto: OAuthCallbackDto,
  ): Promise<OAuthCallbackResponseDto> {
    const result = await this.oauth.callback(providerOf(provider), dto);
    if (result.kind === 'web') {
      const { kind, returnUrl, ...session } = result;
      return { kind, ...(returnUrl ? { returnUrl } : {}), session };
    }
    return result;
  }

  @Post('mobile/exchange')
  @Throttle({
    default: { limit: limit(10), ttl: 60_000, getTracker: ipTracker },
  })
  @ApiEnvelope(AuthTokenResponseDto)
  exchange(@Body() dto: OAuthExchangeDto): Promise<AuthTokenResponseDto> {
    return this.oauth.exchange(dto);
  }
}

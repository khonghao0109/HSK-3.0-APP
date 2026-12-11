import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

import { AuthTokenResponseDto } from '../dto/auth-response.dto';
import { AcceptedDocumentDto } from '../../legal/dto/consent.dto';
import { LEGAL_DOCUMENT_TYPES } from '../../legal/consent-state';

/** 32 random bytes, base64url (43 characters). */
const SECRET = /^[A-Za-z0-9_-]{43}$/u;

export class OAuthProvidersResponseDto {
  google!: boolean;
  facebook!: boolean;
}

export class OAuthAuthorizeDto {
  @ApiProperty({ enum: ['signin', 'signup'] })
  @IsIn(['signin', 'signup'])
  intent!: 'signin' | 'signup';

  @ApiProperty({ enum: ['web', 'mobile'] })
  @IsIn(['web', 'mobile'])
  client!: 'web' | 'mobile';

  /** Sign-up only (Q451): the legal documents the learner ticked, as for /auth/register. */
  @ApiPropertyOptional({ type: [AcceptedDocumentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(LEGAL_DOCUMENT_TYPES.length)
  @ValidateNested({ each: true })
  @Type(() => AcceptedDocumentDto)
  acceptedDocuments?: AcceptedDocumentDto[];

  /**
   * Mobile: `hanlo://auth/oauth` (Expo Go URL outside production). Web (R7):
   * optional, one of `/verify-email`, `/learn/profile`, `/learn/profile#nhac-hoc`
   * by exact match, where the browser lands after signing in.
   */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  returnUrl?: string;
}

export class OAuthAuthorizeResponseDto {
  authorizationUrl!: string;
  /** Keep it: the web BFF in a cookie, the app in memory; never in a URL. */
  binding!: string;
}

export class OAuthCallbackDto {
  @IsString()
  @Length(1, 2048)
  code!: string;

  @IsString()
  @Matches(SECRET)
  state!: string;

  /** Web only: the binding cookie set at authorize. */
  @IsOptional()
  @IsString()
  @Matches(SECRET)
  binding?: string;
}

export class OAuthCallbackResponseDto {
  @ApiProperty({ enum: ['web', 'mobile'] })
  kind!: 'web' | 'mobile';

  /** Web: the session, same shape as /auth/login. */
  session?: AuthTokenResponseDto;

  /**
   * Mobile: where the BFF sends the browser, with `?code=<handoffCode>`.
   * Web (R7): the allowlisted path given at authorize, if any.
   */
  returnUrl?: string;

  handoffCode?: string;

  /** Mobile: the account email, partly hidden, for the "back to the app" page. */
  maskedEmail?: string;
}

export class OAuthExchangeDto {
  @IsString()
  @Matches(SECRET)
  handoffCode!: string;

  @IsString()
  @Matches(SECRET)
  binding!: string;
}

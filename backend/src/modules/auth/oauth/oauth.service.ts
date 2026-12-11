import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type Role } from '@prisma/client';

import {
  JOB_NAMES,
  JobQueuePort,
} from '../../../infrastructure/jobs/job-queue.port';
import { PrismaService } from '../../../prisma/prisma.service';
import type { AcceptedDocumentDto } from '../../legal/dto/consent.dto';
import { ConsentService } from '../../legal/consent.service';
import { AuthService } from '../auth.service';
import { IdTokenError } from './google-id-token';
import {
  OAuthProviders,
  ProviderError,
  type OAuthProviderName,
  type ProviderIdentity,
} from './oauth-providers';

export const OAUTH_STATE_TTL_MS = 10 * 60_000;
export const OAUTH_HANDOFF_TTL_MS = 60_000;
/**
 * Q452: the app's deep link. Expo Go URLs are allowed only by exact match from
 * OAUTH_MOBILE_DEV_RETURN_URLS, which env validation forbids in production
 * (security review 5a: a prefix match let any Expo host collect the code).
 */
export const MOBILE_RETURN_URL = 'hanlo://auth/oauth';

type Intent = 'signin' | 'signup';
type Client = 'web' | 'mobile';

type StateRow = {
  id: number;
  provider: OAuthProviderName;
  intent: Intent;
  client: Client;
  bindingHash: string;
  codeVerifier: string;
  nonce: string;
  returnUrl: string | null;
  acceptedDocuments: Prisma.JsonValue;
};

type AccountRow = {
  id: number;
  email: string;
  role: Role;
  name: string | null;
  status: string;
  deletedAt: Date | null;
  lockUntil: Date | null;
  emailVerifiedAt: Date | null;
};

const ACCOUNT_SELECT = {
  id: true,
  email: true,
  role: true,
  name: true,
  status: true,
  deletedAt: true,
  lockUntil: true,
  emailVerifiedAt: true,
} as const;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function secret(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Constant-time comparison of a presented secret with a stored SHA-256 hex. */
function matchesHash(
  presented: string | undefined,
  storedHash: string,
): boolean {
  if (!presented) return false;
  const a = Buffer.from(sha256(presented), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** `an***@gmail.com`: enough for the learner to recognise the account (review 5a). */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  return `${email.slice(0, Math.min(2, at))}***${email.slice(at)}`;
}

function oauthError(code: string, message: string) {
  return { code, message };
}

/**
 * M2.1e (Q448–Q452, docs/auth/social-sign-in.md): Google/Facebook sign-in.
 * State, PKCE verifier and nonce live in `OAuthLoginState` for 10 minutes and
 * are consumed once; the web flow is bound to the browser by a cookie secret,
 * the mobile flow by a secret the app keeps in memory and presents with the
 * one-time handoff code.
 */
@Injectable()
export class OAuthService {
  private readonly logger = new Logger(OAuthService.name);
  private readonly providers: OAuthProviders;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly consent: ConsentService,
    @Inject(JobQueuePort) private readonly jobQueue: JobQueuePort,
    private readonly config: ConfigService,
  ) {
    const googleId = config.get<string>('GOOGLE_OAUTH_CLIENT_ID');
    const googleSecret = config.get<string>('GOOGLE_OAUTH_CLIENT_SECRET');
    const facebookId = config.get<string>('FACEBOOK_APP_ID');
    const facebookSecret = config.get<string>('FACEBOOK_APP_SECRET');
    this.providers = new OAuthProviders(
      {
        google:
          googleId && googleSecret
            ? { clientId: googleId, clientSecret: googleSecret }
            : undefined,
        facebook:
          facebookId && facebookSecret
            ? { appId: facebookId, appSecret: facebookSecret }
            : undefined,
      },
      config.get<string>('NODE_ENV') === 'test'
        ? config.get<string>('OAUTH_TEST_PROVIDER_BASE_URL')
        : undefined,
    );
  }

  enabledProviders(): Record<OAuthProviderName, boolean> {
    return {
      google: this.providers.enabled('google'),
      facebook: this.providers.enabled('facebook'),
    };
  }

  async authorize(
    provider: OAuthProviderName,
    input: {
      intent: Intent;
      client: Client;
      acceptedDocuments?: readonly AcceptedDocumentDto[];
      returnUrl?: string;
    },
    now = new Date(),
  ): Promise<{ authorizationUrl: string; binding: string }> {
    this.assertEnabled(provider);
    const returnUrl = this.checkReturnUrl(input.client, input.returnUrl);
    let documents: Prisma.InputJsonValue | undefined;
    if (input.intent === 'signup') {
      if (!input.acceptedDocuments) {
        throw new BadRequestException(
          oauthError(
            'OAUTH_CONSENT_REQUIRED',
            'Sign-up needs the accepted legal documents.',
          ),
        );
      }
      // Same rule as POST /auth/register; re-checked when the account is created.
      await this.consent.resolveSignupDocuments(input.acceptedDocuments, now);
      documents = input.acceptedDocuments.map((d) => ({
        type: d.type,
        version: d.version,
        sha256: d.sha256,
      }));
    }

    const state = secret();
    const binding = secret();
    const codeVerifier = secret();
    const nonce = secret(16);
    await this.prisma.$executeRaw`
      DELETE FROM "OAuthLoginState" WHERE id IN (
        SELECT id FROM "OAuthLoginState"
        WHERE "expiresAt" < ${new Date(now.getTime() - 24 * 3_600_000)}
        LIMIT 500
      )
    `;
    await this.prisma.oAuthLoginState.create({
      data: {
        stateHash: sha256(state),
        provider,
        intent: input.intent,
        client: input.client,
        bindingHash: sha256(binding),
        codeVerifier,
        nonce,
        returnUrl,
        acceptedDocuments: documents,
        expiresAt: new Date(now.getTime() + OAUTH_STATE_TTL_MS),
      },
    });
    return {
      authorizationUrl: this.providers.authorizationUrl(provider, {
        state,
        nonce,
        codeChallenge: createHash('sha256')
          .update(codeVerifier)
          .digest('base64url'),
        redirectUri: this.redirectUri(provider),
      }),
      binding,
    };
  }

  async callback(
    provider: OAuthProviderName,
    input: { code: string; state: string; binding?: string },
    now = new Date(),
  ) {
    this.assertEnabled(provider);
    const rows = await this.prisma.$queryRaw<StateRow[]>`
      UPDATE "OAuthLoginState" SET "consumedAt" = ${now}
      WHERE "stateHash" = ${sha256(input.state)}
        AND provider = ${provider}::"AuthProvider"
        AND "consumedAt" IS NULL AND "expiresAt" > ${now}
      RETURNING id, provider::text AS provider, intent, client, "bindingHash",
        "codeVerifier", nonce, "returnUrl", "acceptedDocuments"
    `;
    const state = rows[0];
    const bound =
      state &&
      (state.client === 'web'
        ? matchesHash(input.binding, state.bindingHash)
        : input.binding === undefined || input.binding === '');
    if (!state || !bound) {
      throw new BadRequestException(
        oauthError(
          'OAUTH_STATE_INVALID',
          'The sign-in attempt is invalid or has expired.',
        ),
      );
    }

    let identity: ProviderIdentity;
    try {
      identity = await this.providers.identify(provider, {
        code: input.code,
        codeVerifier: state.codeVerifier,
        redirectUri: this.redirectUri(provider),
        nonce: state.nonce,
        now,
      });
    } catch (error) {
      if (error instanceof ProviderError || error instanceof IdTokenError) {
        const detail =
          error instanceof IdTokenError ? error.reason : error.step;
        this.logger.warn(`OAuth ${provider} identity failed: ${detail}`);
        throw new BadGatewayException(
          oauthError(
            'OAUTH_PROVIDER_ERROR',
            'The sign-in provider did not confirm the account.',
          ),
        );
      }
      throw error;
    }

    const account = await this.resolveAccount(identity, state, now);
    if (state.client === 'web') {
      return {
        kind: 'web' as const,
        ...(await this.auth.issueSession(account)),
      };
    }
    const handoffCode = secret();
    await this.prisma.oAuthLoginState.update({
      where: { id: state.id },
      data: {
        handoffHash: sha256(handoffCode),
        handoffExpiresAt: new Date(now.getTime() + OAUTH_HANDOFF_TTL_MS),
        userId: account.id,
      },
    });
    return {
      kind: 'mobile' as const,
      returnUrl: state.returnUrl ?? MOBILE_RETURN_URL,
      handoffCode,
      maskedEmail: maskEmail(account.email),
    };
  }

  /** Q452: the app trades the one-time code plus its in-memory binding for a session. */
  async exchange(
    input: { handoffCode: string; binding: string },
    now = new Date(),
  ) {
    const rows = await this.prisma.$queryRaw<
      Array<{ userId: number | null; bindingHash: string }>
    >`
      UPDATE "OAuthLoginState" SET "handoffUsedAt" = ${now}
      WHERE "handoffHash" = ${sha256(input.handoffCode)}
        AND client = 'mobile' AND "handoffUsedAt" IS NULL
        AND "handoffExpiresAt" > ${now}
      RETURNING "userId", "bindingHash"
    `;
    const row = rows[0];
    if (
      !row ||
      row.userId === null ||
      !matchesHash(input.binding, row.bindingHash)
    ) {
      throw new BadRequestException(
        oauthError(
          'OAUTH_HANDOFF_INVALID',
          'The sign-in code is invalid or has expired.',
        ),
      );
    }
    const account = await this.prisma.user.findUnique({
      where: { id: row.userId },
      select: ACCOUNT_SELECT,
    });
    if (!account) {
      throw new BadRequestException(
        oauthError(
          'OAUTH_HANDOFF_INVALID',
          'The sign-in code is invalid or has expired.',
        ),
      );
    }
    this.assertUsable(account, now);
    return this.auth.issueSession(account);
  }

  /** Q449–Q451, docs/auth/social-sign-in.md §4. */
  private async resolveAccount(
    identity: ProviderIdentity,
    state: StateRow,
    now: Date,
  ): Promise<AccountRow> {
    const linked = await this.prisma.authIdentity.findUnique({
      where: {
        provider_subject: {
          provider: identity.provider,
          subject: identity.subject,
        },
      },
      select: { id: true, user: { select: ACCOUNT_SELECT } },
    });
    if (linked) {
      this.assertUsable(linked.user, now);
      await this.prisma.authIdentity.update({
        where: { id: linked.id },
        data: { lastUsedAt: now },
      });
      return linked.user;
    }

    if (identity.email) {
      const existing = await this.prisma.user.findUnique({
        where: { email: identity.email },
        select: ACCOUNT_SELECT,
      });
      if (existing) {
        if (!identity.emailTrustedForLinking) {
          throw new ConflictException(
            oauthError(
              'OAUTH_EMAIL_IN_USE',
              'An account with this email exists; sign in with its password.',
            ),
          );
        }
        this.assertUsable(existing, now);
        await this.prisma.$transaction(async (tx) => {
          if (existing.emailVerifiedAt === null) {
            await this.evictUnprovenOwner(tx, existing.id);
          }
          await this.link(existing.id, identity, now, true, tx);
        });
        return existing;
      }
    }

    if (state.intent === 'signin') {
      throw new NotFoundException(
        oauthError(
          'OAUTH_ACCOUNT_NOT_FOUND',
          'No account uses this sign-in yet.',
        ),
      );
    }
    if (!identity.email) {
      throw new UnprocessableEntityException(
        oauthError(
          'OAUTH_EMAIL_REQUIRED',
          'The provider did not share an email address.',
        ),
      );
    }
    return this.createAccount(identity, identity.email, state, now);
  }

  private async createAccount(
    identity: ProviderIdentity,
    email: string,
    state: StateRow,
    now: Date,
  ): Promise<AccountRow> {
    const accepted = (state.acceptedDocuments ??
      []) as unknown as AcceptedDocumentDto[];
    const documents = await this.consent.resolveSignupDocuments(accepted, now);
    // Nobody knows this password; "Quên mật khẩu" can set a real one later.
    const password = await this.auth.hashPassword(secret());
    return this.prisma
      .$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            password,
            emailVerifiedAt: identity.emailVerified ? now : null,
          },
          select: ACCOUNT_SELECT,
        });
        await this.consent.recordDocumentConsents(
          tx,
          user.id,
          documents,
          'signup',
        );
        if (!identity.emailVerified) {
          await this.jobQueue.send(
            JOB_NAMES.SEND_EMAIL_VERIFICATION,
            { userId: user.id },
            { singletonKey: `email-verification:${user.id}`, tx },
          );
        }
        await this.link(user.id, identity, now, false, tx);
        return user;
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException(
            oauthError(
              'OAUTH_EMAIL_IN_USE',
              'An account with this email exists; sign in with its password.',
            ),
          );
        }
        throw error;
      });
  }

  /**
   * Security review 5a: the account's email was never proven, so whoever set
   * its password may not own the mailbox Google just vouched for. Their
   * password stops working, their sessions end, and identities linked without
   * a provider-verified email go.
   */
  private async evictUnprovenOwner(
    tx: Prisma.TransactionClient,
    userId: number,
  ) {
    await tx.user.update({
      where: { id: userId },
      data: { password: await this.auth.hashPassword(secret()) },
    });
    await tx.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revocationReason: 'oauth_takeover' },
    });
    await tx.authIdentity.deleteMany({
      where: { userId, providerVerifiedEmail: false },
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: 'auth.unverified_owner_evicted',
        targetType: 'User',
        targetId: String(userId),
      },
    });
  }

  private async link(
    userId: number,
    identity: ProviderIdentity,
    now: Date,
    existingAccount: boolean,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    try {
      await tx.authIdentity.create({
        data: {
          userId,
          provider: identity.provider,
          subject: identity.subject,
          providerVerifiedEmail: identity.emailVerified,
          lastUsedAt: now,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Another identity of this provider is already on the account, or a
        // concurrent sign-in linked this one: never move or replace it.
        throw new ConflictException(
          oauthError(
            'OAUTH_EMAIL_IN_USE',
            'An account with this email exists; sign in with its password.',
          ),
        );
      }
      throw error;
    }
    if (existingAccount && identity.emailVerified) {
      await tx.user.updateMany({
        where: { id: userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
    }
    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: 'auth.identity_linked',
        targetType: 'User',
        targetId: String(userId),
        afterSummary: { provider: identity.provider, existingAccount },
      },
    });
  }

  /** Active learner accounts only; a temporary lock still applies. */
  private assertUsable(account: AccountRow, now: Date) {
    if (account.role !== 'user') {
      throw new ForbiddenException(
        oauthError(
          'OAUTH_ACCOUNT_NOT_ALLOWED',
          'This account cannot sign in this way.',
        ),
      );
    }
    if (account.status !== 'active' || account.deletedAt !== null) {
      throw new ForbiddenException(
        oauthError('ACCOUNT_INACTIVE', 'This account is not active.'),
      );
    }
    if (account.lockUntil && account.lockUntil > now) {
      throw new ForbiddenException(
        oauthError('ACCOUNT_LOCKED', 'This account is temporarily locked.'),
      );
    }
  }

  private assertEnabled(provider: OAuthProviderName) {
    if (!this.providers.enabled(provider)) {
      throw new NotFoundException(
        oauthError(
          'OAUTH_PROVIDER_DISABLED',
          'This sign-in provider is not available.',
        ),
      );
    }
  }

  private checkReturnUrl(
    client: Client,
    returnUrl: string | undefined,
  ): string | null {
    if (client === 'web') {
      if (returnUrl !== undefined) {
        throw new BadRequestException(
          oauthError(
            'OAUTH_RETURN_URL_INVALID',
            'The web flow has no return URL.',
          ),
        );
      }
      return null;
    }
    const value = returnUrl ?? MOBILE_RETURN_URL;
    const devAllowed = (
      this.config.get<string>('OAUTH_MOBILE_DEV_RETURN_URLS') ?? ''
    )
      .split(',')
      .map((url) => url.trim())
      .filter((url) => url.length > 0);
    if (value !== MOBILE_RETURN_URL && !devAllowed.includes(value)) {
      throw new BadRequestException(
        oauthError(
          'OAUTH_RETURN_URL_INVALID',
          'The return URL is not allowed.',
        ),
      );
    }
    return value;
  }

  private redirectUri(provider: OAuthProviderName): string {
    const base = this.config
      .getOrThrow<string>('APP_PUBLIC_URL')
      .replace(/\/+$/u, '');
    return `${base}/api/auth/oauth/${provider}/callback`;
  }
}

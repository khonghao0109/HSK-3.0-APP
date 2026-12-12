import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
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
import { AuthService, SESSION_CUT_REASONS } from '../auth.service';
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
/**
 * R7: where a web sign-in may land after the provider, by exact match only
 * (the pages the sign-in page itself accepts as `next`, plus the reminder
 * section anchor). Anything else is refused, so no open redirect.
 */
export const WEB_RETURN_PATHS: readonly string[] = [
  '/verify-email',
  '/learn/profile',
  '/learn/profile#nhac-hoc',
];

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

/** The documents saved at authorize (written by this service), read back typed. */
function storedDocuments(value: Prisma.JsonValue): AcceptedDocumentDto[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
    const { type, version, sha256 } = item;
    return (type === 'terms' || type === 'privacy') &&
      typeof version === 'string' &&
      typeof sha256 === 'string'
      ? [{ type, version, sha256 }]
      : [];
  });
}

/** F8: a provider sign-in counts as a login, like POST /auth/login. */
async function markLogin(
  db: Prisma.TransactionClient,
  userId: number,
  now: Date,
) {
  await db.user.update({
    where: { id: userId },
    data: { lastLoginAt: now, failedLoginAttempts: 0, lockUntil: null },
  });
}

/** Ends every open session of the account (squatter evicted, R1). */
async function revokeSessions(db: Prisma.TransactionClient, userId: number) {
  // DB clock, like rotation's "revokedAt": the refresh reuse check compares
  // the two (GĐ5-TAIL A3).
  await db.$executeRaw`
    UPDATE "UserSession"
    SET "revokedAt" = CURRENT_TIMESTAMP,
        "revocationReason" = ${SESSION_CUT_REASONS[0]}
    WHERE "userId" = ${userId} AND "revokedAt" IS NULL
  `;
}

/** F10: a callback error names the client of the consumed attempt. */
function withClient(error: unknown, client: Client): unknown {
  if (!(error instanceof HttpException)) return error;
  const response = error.getResponse();
  const body = typeof response === 'string' ? { message: response } : response;
  return new HttpException({ ...body, client }, error.getStatus());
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
    await this.purge(now);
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
        : // Mobile is bound at /mobile/exchange; a stale web cookie the
          // browser still sends proves nothing here (final review).
          true);
    if (!state || !bound) {
      const invalid = new BadRequestException(
        oauthError(
          'OAUTH_STATE_INVALID',
          'The sign-in attempt is invalid or has expired.',
        ),
      );
      // R11: a consumed state still says whose attempt it was.
      throw state ? withClient(invalid, state.client) : invalid;
    }

    try {
      const identity = await this.identify(provider, state, input.code, now);
      const accepted = storedDocuments(state.acceptedDocuments);
      if (state.client === 'web') {
        const account = await this.resolveAccount(
          identity,
          state.intent,
          accepted,
          now,
          true,
        );
        return {
          kind: 'web' as const,
          ...(state.returnUrl ? { returnUrl: state.returnUrl } : {}),
          ...(await this.auth.issueSession(account)),
        };
      }
      // F1: mobile only checks what would happen; every write waits for
      // /mobile/exchange, where the app proves it started this attempt.
      const account = await this.resolveAccount(
        identity,
        state.intent,
        accepted,
        now,
        false,
      );
      const handoffCode = secret();
      await this.prisma.oAuthLoginState.update({
        where: { id: state.id },
        data: {
          handoffHash: sha256(handoffCode),
          handoffExpiresAt: new Date(now.getTime() + OAUTH_HANDOFF_TTL_MS),
          userId: account?.id ?? null,
          identitySubject: identity.subject,
          identityEmail: identity.email,
          identityVerified: identity.emailVerified,
          identityTrusted: identity.emailTrustedForLinking,
        },
      });
      return {
        kind: 'mobile' as const,
        returnUrl: state.returnUrl ?? MOBILE_RETURN_URL,
        handoffCode,
        maskedEmail: maskEmail(account?.email ?? identity.email ?? ''),
      };
    } catch (error) {
      throw withClient(error, state.client);
    }
  }

  private async identify(
    provider: OAuthProviderName,
    state: StateRow,
    code: string,
    now: Date,
  ): Promise<ProviderIdentity> {
    try {
      return await this.providers.identify(provider, {
        code,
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
  }

  /**
   * Q452 + F1: the app trades the one-time code plus its in-memory binding.
   * The row is deleted on the way (single use, even with a wrong binding),
   * then the account is resolved again from scratch and every write runs in
   * one transaction.
   */
  async exchange(
    input: { handoffCode: string; binding: string },
    now = new Date(),
  ) {
    await this.purge(now);
    const rows = await this.prisma.$queryRaw<
      Array<{
        provider: OAuthProviderName;
        intent: Intent;
        bindingHash: string;
        acceptedDocuments: Prisma.JsonValue;
        identitySubject: string | null;
        identityEmail: string | null;
        identityVerified: boolean | null;
        identityTrusted: boolean | null;
      }>
    >`
      DELETE FROM "OAuthLoginState"
      WHERE "handoffHash" = ${sha256(input.handoffCode)}
        AND client = 'mobile' AND "handoffExpiresAt" > ${now}
      RETURNING provider::text AS provider, intent, "bindingHash", "acceptedDocuments",
        "identitySubject", "identityEmail", "identityVerified", "identityTrusted"
    `;
    const row = rows[0];
    if (
      !row ||
      row.identitySubject === null ||
      !matchesHash(input.binding, row.bindingHash)
    ) {
      throw new BadRequestException(
        oauthError(
          'OAUTH_HANDOFF_INVALID',
          'The sign-in code is invalid or has expired.',
        ),
      );
    }
    const identity: ProviderIdentity = {
      provider: row.provider,
      subject: row.identitySubject,
      email: row.identityEmail,
      emailVerified: row.identityVerified === true,
      emailTrustedForLinking: row.identityTrusted === true,
    };
    const account = await this.resolveAccount(
      identity,
      row.intent,
      storedDocuments(row.acceptedDocuments),
      now,
      true,
    );
    return this.auth.issueSession(account);
  }

  /**
   * Q449–Q451, docs/auth/social-sign-in.md §4. `write: false` only checks
   * (throws the same errors, returns the account or null for a new one);
   * `write: true` does every write in one transaction.
   */
  private async resolveAccount(
    identity: ProviderIdentity,
    intent: Intent,
    accepted: AcceptedDocumentDto[],
    now: Date,
    write: true,
  ): Promise<AccountRow>;
  private async resolveAccount(
    identity: ProviderIdentity,
    intent: Intent,
    accepted: AcceptedDocumentDto[],
    now: Date,
    write: false,
  ): Promise<AccountRow | null>;
  private async resolveAccount(
    identity: ProviderIdentity,
    intent: Intent,
    accepted: AcceptedDocumentDto[],
    now: Date,
    write: boolean,
  ): Promise<AccountRow | null> {
    // Nobody knows these; "Quên mật khẩu" can set a real password later.
    // R5: hashed only where a password is replaced or created.
    const freshPassword = () => this.auth.hashPassword(secret());
    const run = async (
      db: Prisma.TransactionClient,
    ): Promise<AccountRow | null> => {
      const linked = await db.authIdentity.findUnique({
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
        if (write) {
          await db.authIdentity.update({
            where: { id: linked.id },
            data: { lastUsedAt: now },
          });
          await markLogin(db, linked.user.id, now);
        }
        return linked.user;
      }

      if (identity.email) {
        const existing = await db.user.findUnique({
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
          if (write) {
            if (existing.emailVerifiedAt === null) {
              await this.evictUnprovenOwner(
                db,
                existing.id,
                await freshPassword(),
              );
            }
            // Google just proved the mailbox: identities linked without a
            // provider-verified email go, even on a verified account, and so
            // does every session they may have opened (R1, as a password reset).
            const dropped = await db.authIdentity.deleteMany({
              where: { userId: existing.id, providerVerifiedEmail: false },
            });
            if (dropped.count > 0) {
              await revokeSessions(db, existing.id);
            }
            await this.link(existing.id, identity, now, true, db);
            await markLogin(db, existing.id, now);
          }
          return existing;
        }
      }

      if (intent === 'signin') {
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
      const documents = await this.consent.resolveSignupDocuments(
        accepted,
        now,
      );
      if (!write) return null;
      const user = await db.user.create({
        data: {
          email: identity.email,
          password: await freshPassword(),
          emailVerifiedAt: identity.emailVerified ? now : null,
          lastLoginAt: now,
        },
        select: ACCOUNT_SELECT,
      });
      await this.consent.recordDocumentConsents(
        db,
        user.id,
        documents,
        'signup',
      );
      if (!identity.emailVerified) {
        await this.jobQueue.send(
          JOB_NAMES.SEND_EMAIL_VERIFICATION,
          { userId: user.id },
          { singletonKey: `email-verification:${user.id}`, tx: db },
        );
      }
      await this.link(user.id, identity, now, false, db);
      return user;
    };
    if (!write) return run(this.prisma);
    return this.prisma.$transaction(run).catch((error: unknown) => {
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
    password: string,
  ) {
    await tx.user.update({ where: { id: userId }, data: { password } });
    await revokeSessions(tx, userId);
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
    tx: Prisma.TransactionClient,
  ) {
    try {
      await tx.authIdentity.create({
        data: {
          userId,
          provider: identity.provider,
          subject: identity.subject,
          // F2: "proven" follows the Q449 trust rule, not raw email_verified.
          providerVerifiedEmail: identity.emailTrustedForLinking,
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

  /**
   * Every authorize and exchange: states expired for a day go (at most 500),
   * and so does every handoff past its 60 seconds, with the provider identity
   * it held (R4), instead of waiting for the day.
   */
  private async purge(now: Date) {
    await this.prisma.$executeRaw`
      DELETE FROM "OAuthLoginState" WHERE id IN (
        SELECT id FROM "OAuthLoginState"
        WHERE "expiresAt" < ${new Date(now.getTime() - 24 * 3_600_000)}
        LIMIT 500
      )
    `;
    await this.prisma.$executeRaw`
      DELETE FROM "OAuthLoginState" WHERE "handoffExpiresAt" <= ${now}
    `;
  }

  private checkReturnUrl(
    client: Client,
    returnUrl: string | undefined,
  ): string | null {
    if (client === 'web') {
      if (returnUrl === undefined) return null;
      if (!WEB_RETURN_PATHS.includes(returnUrl)) {
        throw new BadRequestException(
          oauthError(
            'OAUTH_RETURN_URL_INVALID',
            'The return URL is not allowed.',
          ),
        );
      }
      return returnUrl;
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

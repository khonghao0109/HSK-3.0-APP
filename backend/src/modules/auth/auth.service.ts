import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  type OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma, type Role } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';

import {
  JobQueuePort,
  JOB_NAMES,
} from '../../infrastructure/jobs/job-queue.port';
import { PostgresThrottlerStorage } from '../../infrastructure/rate-limit/postgres-throttler.storage';
import { PrismaService } from '../../prisma/prisma.service';
import { ConsentService } from '../legal/consent.service';

import { WEAK_PASSWORDS } from './constants/weak-passwords';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import {
  hashPasswordWithPepper,
  verifyPasswordWithPepper,
} from './utils/password-hasher';

const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
export const LOGIN_EMAIL_FAILURE_LIMIT = 5;
const LOGIN_EMAIL_WINDOW_MS = 15 * 60_000;
export const REFRESH_REUSE_GRACE_SECONDS = 10;
/**
 * GĐ5-TAIL A3: revocations that end every open session of an account at once
 * (OAuth takeover in oauth.service.ts, password reset below). A rotated token
 * replayed after one of them needs no reuse response.
 */
export const SESSION_CUT_REASONS = [
  'oauth_takeover',
  'password_reset',
] as const;
export const PASSWORD_RESET_EMAIL_LIMIT = 3;
export const PASSWORD_RESET_EMAIL_WINDOW_MS = 60 * 60_000;

@Injectable()
export class AuthService implements OnModuleInit {
  private dummyPasswordHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly rateLimitStorage: PostgresThrottlerStorage,
    @Inject(JobQueuePort) private readonly jobQueue: JobQueuePort,
    private readonly consentService: ConsentService,
  ) {}

  /** Hash the timing decoy at boot so the first failed login is not slower. */
  async onModuleInit(): Promise<void> {
    await this.getDummyPasswordHash();
  }

  async register(registerDto: RegisterDto) {
    const email = this.normalizeEmail(registerDto.email);
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('Email already exists');
    }

    this.assertPasswordNotBlacklisted(registerDto.password);
    // Required once a legal version is current (M1.7b2 phase B).
    const acceptedDocuments = await this.consentService.resolveSignupDocuments(
      registerDto.acceptedDocuments ?? [],
    );
    const passwordHash = await this.hashPassword(registerDto.password);

    const user = await this.prisma
      .$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            email,
            password: passwordHash,
            name: registerDto.name,
          },
          select: {
            id: true,
            email: true,
            role: true,
            name: true,
          },
        });

        await this.consentService.recordDocumentConsents(
          tx,
          createdUser.id,
          acceptedDocuments,
          'signup',
        );

        await this.jobQueue.send(
          JOB_NAMES.SEND_EMAIL_VERIFICATION,
          { userId: createdUser.id },
          {
            singletonKey: `email-verification:${createdUser.id}`,
            tx,
          },
        );

        return createdUser;
      })
      .catch((error: unknown) => {
        // A concurrent registration won the unique email index.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException('Email already exists');
        }
        throw error;
      });

    return this.createSessionAndSignToken(user);
  }

  async login(loginDto: LoginDto) {
    const email = this.normalizeEmail(loginDto.email);
    const emailThrottleKey = await this.consumeLoginEmailAttempt(email);
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        password: true,
        role: true,
        name: true,
        status: true,
        deletedAt: true,
      },
    });

    let isPendingDeletion = false;
    let pendingDeletionRequestId: number | null = null;

    if (user && user.status === 'deletion_pending') {
      const activeRequests = await this.prisma.$queryRaw<{ id: number }[]>(
        Prisma.sql`
        SELECT id
        FROM "AccountDeletionRequest"
        WHERE "userId" = ${user.id}
          AND status = 'requested'
          AND "initiatedBy" = 'user'
          AND "scheduledAt" > CURRENT_TIMESTAMP
        ORDER BY id DESC
        LIMIT 1
      `,
      );
      if (activeRequests.length > 0) {
        isPendingDeletion = true;
        pendingDeletionRequestId = activeRequests[0].id;
      }
    }

    // Unknown and inactive accounts get the same 401 as a wrong password, after
    // a full Argon2id verification against a decoy, so neither the status code
    // nor the response time reveals whether the email is registered.
    if (
      !user ||
      (!isPendingDeletion &&
        (user.status !== 'active' || user.deletedAt !== null))
    ) {
      await this.verifyPassword(
        loginDto.password,
        await this.getDummyPasswordHash(),
      );
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!(await this.reserveLoginAttempt(user.id))) {
      throw new ForbiddenException(
        'Account temporarily locked. Please try again later.',
      );
    }

    const isPasswordValid = await this.verifyPassword(
      loginDto.password,
      user.password,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (isPendingDeletion && pendingDeletionRequestId !== null) {
      await this.prisma.$transaction(async (tx) => {
        // M1.7d: lock the user row first, matching the anonymize worker and the
        // admin mutation so the three writers serialize instead of deadlocking.
        // The pre-read above runs outside this transaction (TOCTOU), so the
        // conditional UPDATE below re-checks the request it read.
        await tx.$queryRaw(Prisma.sql`
          SELECT id FROM "User"
          WHERE id = ${user.id}
          FOR UPDATE
        `);

        await tx.$queryRaw(Prisma.sql`
          SELECT id FROM "AccountDeletionRequest"
          WHERE id = ${pendingDeletionRequestId}
          FOR UPDATE
        `);

        const cancelResult = await tx.$executeRaw(Prisma.sql`
          UPDATE "AccountDeletionRequest"
          SET status = 'cancelled',
              "cancelledAt" = CURRENT_TIMESTAMP,
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE id = ${pendingDeletionRequestId}
            AND status = 'requested'
            AND "initiatedBy" = 'user'
            AND "scheduledAt" > CURRENT_TIMESTAMP
        `);

        if (cancelResult === 0) {
          throw new UnauthorizedException('Invalid credentials');
        }

        await tx.$executeRaw(Prisma.sql`
          UPDATE "User"
          SET status = 'active',
              "deletedAt" = NULL,
              "failedLoginAttempts" = 0,
              "lockUntil" = NULL,
              "lastLoginAt" = CURRENT_TIMESTAMP,
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE id = ${user.id} AND status = 'deletion_pending'
        `);

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: 'account.deletion_cancelled',
            targetType: 'User',
            targetId: String(user.id),
            afterSummary: { requestId: pendingDeletionRequestId },
          },
        });
      });
    } else {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockUntil: null,
          lastLoginAt: new Date(),
        },
      });
    }
    await this.rateLimitStorage.reset(emailThrottleKey);

    return this.createSessionAndSignToken({
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });
  }

  /**
   * Counts a login attempt against the normalized email before any user
   * lookup, so unknown and existing accounts share one budget and a botnet
   * rotating IPs still gets LOGIN_EMAIL_FAILURE_LIMIT tries per window. A
   * successful login resets the counter, so only failures accumulate. The
   * stored key is a SHA-256 of the tracker, never the email itself.
   */
  private async consumeLoginEmailAttempt(email: string): Promise<string> {
    const key = createHash('sha256')
      .update(`login:email:${email}`)
      .digest('hex');
    const { isBlocked } = await this.rateLimitStorage.increment(
      key,
      LOGIN_EMAIL_WINDOW_MS,
      LOGIN_EMAIL_FAILURE_LIMIT,
      LOGIN_EMAIL_WINDOW_MS,
    );
    if (isBlocked) throw new ThrottlerException();
    return key;
  }

  /**
   * Claims one password verification for the account in a single UPDATE, as a
   * failure until a success resets it. The row lock serializes concurrent
   * attempts: at most MAX_LOGIN_ATTEMPTS claims pass per lock window, the one
   * reaching the limit sets `lockUntil`, and a locked account gets no claim, so
   * no Argon2 verification runs. An expired lock starts a new count.
   * `lockUntil` is `timestamp(3)` in UTC, so the database clock is read in UTC
   * regardless of the session time zone.
   */
  private async reserveLoginAttempt(userId: number): Promise<boolean> {
    const claimed = await this.prisma.$queryRaw<{ id: number }[]>(Prisma.sql`
      UPDATE "User"
      SET
        "failedLoginAttempts" = CASE
          WHEN "lockUntil" IS NULL THEN "failedLoginAttempts" + 1
          ELSE 1
        END,
        "lockUntil" = CASE
          WHEN (CASE WHEN "lockUntil" IS NULL THEN "failedLoginAttempts" + 1 ELSE 1 END)
            >= ${MAX_LOGIN_ATTEMPTS}::integer
            THEN (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
              + ${LOCKOUT_MINUTES}::integer * INTERVAL '1 minute'
          ELSE NULL
        END,
        "updatedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
      WHERE "id" = ${userId}
        AND ("lockUntil" IS NULL OR "lockUntil" <= CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
      RETURNING "id"
    `);
    return claimed.length === 1;
  }

  /**
   * Argon2id hash of a random secret with the same parameters and pepper as
   * real passwords, so verifying against it costs the same. Nothing can match
   * it: the secret is never stored or returned.
   */
  private getDummyPasswordHash(): Promise<string> {
    this.dummyPasswordHash ??= this.hashPassword(
      randomBytes(32).toString('base64url'),
    );
    return this.dummyPasswordHash;
  }

  private assertPasswordNotBlacklisted(password: string) {
    if (WEAK_PASSWORDS.has(password.toLowerCase())) {
      throw new BadRequestException('Password is too weak.');
    }
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private getPepper(): string {
    return this.configService.get<string>('AUTH_PASSWORD_PEPPER') ?? '';
  }

  async hashPassword(password: string): Promise<string> {
    return hashPasswordWithPepper(password, this.getPepper());
  }

  /**
   * Accepts only Argon2id hashes. A stored value in any other form (plaintext,
   * another Argon2 variant, a foreign algorithm) never matches, is not
   * re-hashed, and the account needs a password reset.
   */
  async verifyPassword(password: string, hash: string): Promise<boolean> {
    return verifyPasswordWithPepper(password, hash, this.getPepper());
  }

  async refresh(refreshToken: string) {
    const tokenHash = createHash('sha256').update(refreshToken).digest('hex');

    type RefreshTxResult =
      | {
          kind: 'issued';
          user: {
            id: number;
            email: string;
            role: Role;
            name: string | null;
          };
          session: {
            id: number;
            expiresAt: Date;
          };
          rawRefreshToken: string;
        }
      | {
          kind: 'account_inactive';
        }
      | {
          kind: 'not_claimed';
        };

    const txResult = await this.prisma.$transaction(
      async (tx): Promise<RefreshTxResult> => {
        const claimed = await tx.$queryRaw<
          Array<{
            id: number;
            userId: number;
            tokenHash: string;
            expiresAt: Date;
            revokedAt: Date | null;
            revocationReason: string | null;
          }>
        >`
          UPDATE "UserSession"
          SET "revokedAt" = CURRENT_TIMESTAMP,
              "revocationReason" = 'rotated',
              "lastSeenAt" = CURRENT_TIMESTAMP
          WHERE "tokenHash" = ${tokenHash}
            AND "revokedAt" IS NULL
            AND "expiresAt" > CURRENT_TIMESTAMP
          RETURNING "id", "userId", "tokenHash", "expiresAt", "revokedAt", "revocationReason"
        `;

        if (claimed.length !== 1) {
          return { kind: 'not_claimed' };
        }

        const session = claimed[0];
        const user = await tx.user.findUnique({
          where: { id: session.userId },
          select: {
            id: true,
            email: true,
            role: true,
            name: true,
            status: true,
            deletedAt: true,
          },
        });

        if (!user || user.status !== 'active' || user.deletedAt !== null) {
          await tx.$executeRaw`
            UPDATE "UserSession"
            SET "revocationReason" = 'account_inactive',
                "lastSeenAt" = CURRENT_TIMESTAMP
            WHERE "id" = ${session.id}
          `;
          return { kind: 'account_inactive' };
        }

        const newSession = await this.insertSession(tx, user.id);

        return {
          kind: 'issued',
          user: {
            id: user.id,
            email: user.email,
            role: user.role,
            name: user.name,
          },
          session: {
            id: newSession.id,
            expiresAt: newSession.expiresAt,
          },
          rawRefreshToken: newSession.rawRefreshToken,
        };
      },
    );

    if (txResult.kind === 'issued') {
      const accessToken = await this.signToken(
        txResult.user.id,
        txResult.user.email,
        txResult.user.role,
        txResult.session.id,
      );

      return {
        user: txResult.user,
        accessToken,
        refreshToken: txResult.rawRefreshToken,
        refreshTokenExpiresAt: txResult.session.expiresAt.toISOString(),
      };
    }

    if (txResult.kind === 'account_inactive') {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const rotatedSessions = await this.prisma.$queryRaw<
      Array<{
        id: number;
        userId: number;
        isWithinGrace: boolean;
        chainCut: boolean;
      }>
    >`
      SELECT s."id",
             s."userId",
             (s."revokedAt" > CURRENT_TIMESTAMP - (${REFRESH_REUSE_GRACE_SECONDS} * INTERVAL '1 second')) AS "isWithinGrace",
             EXISTS (
               SELECT 1 FROM "UserSession" cut
               WHERE cut."userId" = s."userId"
                 AND cut."revocationReason" IN (${SESSION_CUT_REASONS[0]}, ${SESSION_CUT_REASONS[1]})
                 AND cut."revokedAt" >= s."revokedAt"
                 -- A session made from the rotation up to the cut and still
                 -- alive escaped it (a refresh racing the cut): not cut.
                 AND NOT EXISTS (
                   SELECT 1 FROM "UserSession" live
                   WHERE live."userId" = s."userId"
                     AND live."revokedAt" IS NULL
                     AND live."createdAt" >= s."revokedAt"
                     AND live."createdAt" <= cut."revokedAt"
                 )
             ) AS "chainCut"
      FROM "UserSession" s
      WHERE s."tokenHash" = ${tokenHash}
        AND s."revocationReason" = 'rotated'
    `;

    // GĐ5-TAIL A3: a takeover or password reset after this token was rotated
    // already ended every session descended from it, so a replay is only a
    // stale token: refuse it without signing the owner out of new sessions.
    if (
      rotatedSessions.length > 0 &&
      !rotatedSessions[0].isWithinGrace &&
      !rotatedSessions[0].chainCut
    ) {
      await this.prisma.$executeRaw`
        UPDATE "UserSession"
        SET "revokedAt" = CURRENT_TIMESTAMP,
            "revocationReason" = 'refresh_reuse',
            "lastSeenAt" = CURRENT_TIMESTAMP
        WHERE "userId" = ${rotatedSessions[0].userId}
          AND "revokedAt" IS NULL
      `;
    }

    throw new UnauthorizedException('Invalid refresh token');
  }

  async logout(sid: number): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE "UserSession"
      SET "revokedAt" = CURRENT_TIMESTAMP,
          "revocationReason" = 'logout',
          "lastSeenAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${sid}
        AND "revokedAt" IS NULL
    `;
  }

  private getRefreshTokenTtlDays(): number {
    const configured = this.configService.get<number>(
      'jwt.refreshTokenTtlDays',
    );
    return typeof configured === 'number' &&
      Number.isSafeInteger(configured) &&
      configured >= 1 &&
      configured <= 90
      ? configured
      : 30;
  }

  private async insertSession(
    client: PrismaService | Prisma.TransactionClient,
    userId: number,
  ): Promise<{
    id: number;
    expiresAt: Date;
    rawRefreshToken: string;
  }> {
    const rawRefreshToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256')
      .update(rawRefreshToken)
      .digest('hex');
    const ttlDays = this.getRefreshTokenTtlDays();

    const createdSessions = await client.$queryRaw<
      Array<{
        id: number;
        expiresAt: Date;
      }>
    >`
      INSERT INTO "UserSession" (
        "userId",
        "tokenHash",
        "expiresAt",
        "createdAt",
        "lastSeenAt"
      )
      VALUES (
        ${userId},
        ${tokenHash},
        CURRENT_TIMESTAMP + (${ttlDays} * INTERVAL '1 day'),
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
      )
      RETURNING "id", "expiresAt"
    `;

    return {
      id: createdSessions[0].id,
      expiresAt: createdSessions[0].expiresAt,
      rawRefreshToken,
    };
  }

  /**
   * M2.1e: a session for an account another flow has authenticated (Google or
   * Facebook sign-in), same tokens as login.
   */
  issueSession(user: {
    id: number;
    email: string;
    role: Role;
    name: string | null;
  }) {
    return this.createSessionAndSignToken(user);
  }

  private async createSessionAndSignToken(user: {
    id: number;
    email: string;
    role: Role;
    name: string | null;
  }) {
    const session = await this.insertSession(this.prisma, user.id);
    const accessToken = await this.signToken(
      user.id,
      user.email,
      user.role,
      session.id,
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
      },
      accessToken,
      refreshToken: session.rawRefreshToken,
      refreshTokenExpiresAt: session.expiresAt.toISOString(),
    };
  }

  private async signToken(
    id: number,
    email: string,
    role: string,
    sid: number,
  ) {
    const jwtSecrets =
      this.configService.get<Record<string, string>>('jwt.secrets') ?? {};
    const activeKid = this.configService.get<string>('jwt.activeKid') ?? 'v1';
    const secret = jwtSecrets[activeKid];

    if (!secret) {
      throw new UnauthorizedException('JWT secret configuration is invalid.');
    }

    return this.jwtService.signAsync(
      {
        sub: id,
        email,
        role,
        sid,
      },
      {
        secret,
        header: {
          kid: activeKid,
          alg: 'HS256',
        },
      },
    );
  }

  async requestEmailVerification(userId: number): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        emailVerifiedAt: true,
        status: true,
        deletedAt: true,
      },
    });

    if (
      !user ||
      user.deletedAt !== null ||
      user.status !== 'active' ||
      user.emailVerifiedAt !== null
    ) {
      return;
    }

    await this.jobQueue.send(
      JOB_NAMES.SEND_EMAIL_VERIFICATION,
      { userId: user.id },
      { singletonKey: `email-verification:${user.id}` },
    );
  }

  async confirmEmailVerification(token: string): Promise<void> {
    const tokenHash = createHash('sha256').update(token).digest('hex');

    await this.prisma.$transaction(async (tx) => {
      const claimRows = await tx.$queryRawUnsafe<{ userId: number }[]>(
        `UPDATE "EmailVerificationToken"
         SET "usedAt" = CURRENT_TIMESTAMP
         WHERE "tokenHash" = $1 AND "usedAt" IS NULL AND "expiresAt" > CURRENT_TIMESTAMP
         RETURNING "userId"`,
        tokenHash,
      );

      if (!claimRows || claimRows.length === 0) {
        throw new BadRequestException({
          code: 'INVALID_VERIFICATION_TOKEN',
          message: 'Verification token is invalid or expired.',
        });
      }

      const userId = claimRows[0].userId;

      const updateRows = await tx.$queryRawUnsafe<{ id: number }[]>(
        `UPDATE "User"
         SET "emailVerifiedAt" = COALESCE("emailVerifiedAt", CURRENT_TIMESTAMP)
         WHERE id = $1 AND "deletedAt" IS NULL AND status = 'active'
         RETURNING id`,
        userId,
      );

      if (!updateRows || updateRows.length === 0) {
        throw new BadRequestException({
          code: 'INVALID_VERIFICATION_TOKEN',
          message: 'Verification token is invalid or expired.',
        });
      }
    });
  }

  async requestPasswordReset(rawEmail: string): Promise<void> {
    const email = this.normalizeEmail(rawEmail);

    const throttleKey = createHash('sha256')
      .update(`password-reset:email:${email}`)
      .digest('hex');
    const { isBlocked, totalHits } = await this.rateLimitStorage.increment(
      throttleKey,
      PASSWORD_RESET_EMAIL_WINDOW_MS,
      PASSWORD_RESET_EMAIL_LIMIT,
      PASSWORD_RESET_EMAIL_WINDOW_MS,
    );

    if (isBlocked || totalHits > PASSWORD_RESET_EMAIL_LIMIT) {
      return;
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        status: true,
        deletedAt: true,
      },
    });

    if (!user || user.deletedAt !== null || user.status !== 'active') {
      return;
    }

    await this.jobQueue.send(
      JOB_NAMES.SEND_PASSWORD_RESET,
      { userId: user.id },
      { singletonKey: `password-reset:${user.id}` },
    );
  }

  async confirmPasswordReset(
    token: string,
    newPassword: string,
  ): Promise<void> {
    this.assertPasswordNotBlacklisted(newPassword);
    const passwordHash = await this.hashPassword(newPassword);
    const tokenHash = createHash('sha256').update(token).digest('hex');

    await this.prisma.$transaction(async (tx) => {
      // 1. claim token
      const claimRows = await tx.$queryRawUnsafe<{ userId: number }[]>(
        `UPDATE "PasswordResetToken"
         SET "usedAt" = CURRENT_TIMESTAMP
         WHERE "tokenHash" = $1 AND "usedAt" IS NULL AND "expiresAt" > CURRENT_TIMESTAMP
         RETURNING "userId"`,
        tokenHash,
      );

      if (!claimRows || claimRows.length === 0) {
        throw new BadRequestException({
          code: 'INVALID_RESET_TOKEN',
          message: 'Password reset token is invalid or expired.',
        });
      }

      const userId = claimRows[0].userId;

      // 2. update User password
      const updateRows = await tx.$queryRawUnsafe<{ id: number }[]>(
        `UPDATE "User"
         SET password = $1
         WHERE id = $2 AND "deletedAt" IS NULL AND status = 'active'
         RETURNING id`,
        passwordHash,
        userId,
      );

      if (!updateRows || updateRows.length === 0) {
        throw new BadRequestException({
          code: 'INVALID_RESET_TOKEN',
          message: 'Password reset token is invalid or expired.',
        });
      }

      // 3. revoke all active sessions; the reason marks the cut (GĐ5-TAIL A3)
      await tx.$executeRawUnsafe(
        `UPDATE "UserSession"
         SET "revokedAt" = CURRENT_TIMESTAMP,
             "revocationReason" = 'password_reset'
         WHERE "userId" = $1 AND "revokedAt" IS NULL`,
        userId,
      );

      // 4. delete remaining unused reset tokens for this user
      await tx.$executeRawUnsafe(
        `DELETE FROM "PasswordResetToken"
         WHERE "userId" = $1 AND "usedAt" IS NULL`,
        userId,
      );

      // 5. M2.1e: the mailbox owner just proved control; a Google/Facebook
      // identity linked without a provider-verified email may be a squatter's.
      await tx.$executeRawUnsafe(
        `DELETE FROM "AuthIdentity"
         WHERE "userId" = $1 AND NOT "providerVerifiedEmail"`,
        userId,
      );
    });
  }
}

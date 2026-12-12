/// <reference types="jest" />

import {
  createHash,
  createHmac,
  generateKeyPairSync,
  randomBytes,
  sign,
} from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { AuthService } from '../src/modules/auth/auth.service';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import {
  JOB_NAMES,
  JobQueuePort,
} from '../src/infrastructure/jobs/job-queue.port';
import { InMemoryJobQueue } from '../src/infrastructure/jobs/in-memory-job-queue.adapter';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M2.1e (Q448–Q452, docs/auth/social-sign-in.md): Google/Facebook sign-in
 * against fake providers on 127.0.0.1 (RSA keys made per run). Nothing calls
 * Google or Facebook; every id, secret and token here is a test value.
 */
type Claims = Record<string, unknown>;
type Pending = { challenge: string; nonce: string | null };

const GOOGLE_ID = 'gd5-test-google-client';
const FACEBOOK_ID = '1234567890';
const FACEBOOK_SECRET = 'test-facebook-secret';

class FakeProviders {
  readonly keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  readonly evil = generateKeyPairSync('rsa', { modulusLength: 2048 });
  /** authorization request seen by the "browser", by code */
  private readonly codes = new Map<
    string,
    Pending & { claims: Claims; tamper?: Claims; signWithEvil?: boolean }
  >();
  private readonly fbCodes = new Map<string, Pending & { me: Claims }>();
  private readonly fbTokens = new Map<string, Claims>();
  private server!: Server;
  base = '';
  seq = 0;

  async start() {
    this.server = createServer((req, res) => {
      void this.handle(req).then(
        ({ status, body, headers }) => {
          res.writeHead(status, {
            'content-type': 'application/json',
            ...headers,
          });
          res.end(JSON.stringify(body));
        },
        () => {
          res.writeHead(500);
          res.end('{}');
        },
      );
    });
    await new Promise<void>((resolve) =>
      this.server.listen(0, '127.0.0.1', resolve),
    );
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop() {
    return new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  /** The learner approves at Google: returns the code the callback gets. */
  approveGoogle(
    authorizationUrl: string,
    claims: Claims,
    options: { tamper?: Claims; signWithEvil?: boolean } = {},
  ) {
    const url = new URL(authorizationUrl);
    const code = `g-code-${++this.seq}`;
    this.codes.set(code, {
      challenge: url.searchParams.get('code_challenge') ?? '',
      nonce: url.searchParams.get('nonce'),
      claims,
      ...options,
    });
    return { code, state: url.searchParams.get('state') ?? '' };
  }

  approveFacebook(authorizationUrl: string, me: Claims) {
    const url = new URL(authorizationUrl);
    const code = `f-code-${++this.seq}`;
    this.fbCodes.set(code, {
      challenge: url.searchParams.get('code_challenge') ?? '',
      nonce: null,
      me,
    });
    return { code, state: url.searchParams.get('state') ?? '' };
  }

  private async handle(req: IncomingMessage): Promise<{
    status: number;
    body: unknown;
    headers?: Record<string, string>;
  }> {
    const url = new URL(req.url ?? '/', this.base);
    const form = new URLSearchParams(await readBody(req));
    if (url.pathname === '/google/jwks') {
      const jwk = {
        ...this.keys.publicKey.export({ format: 'jwk' }),
        kid: 'test-1',
        alg: 'RS256',
        use: 'sig',
      };
      return {
        status: 200,
        body: { keys: [jwk] },
        headers: { 'cache-control': 'public, max-age=300' },
      };
    }
    if (url.pathname === '/google/token') {
      const pending = this.codes.get(form.get('code') ?? '');
      this.codes.delete(form.get('code') ?? '');
      const verifier = form.get('code_verifier') ?? '';
      if (
        !pending ||
        form.get('client_id') !== GOOGLE_ID ||
        form.get('client_secret') !== 'test-google-secret' ||
        createHash('sha256').update(verifier).digest('base64url') !==
          pending.challenge
      ) {
        return { status: 400, body: { error: 'invalid_grant' } };
      }
      const now = Math.floor(Date.now() / 1000);
      const payload = {
        iss: 'https://accounts.google.com',
        aud: GOOGLE_ID,
        iat: now,
        exp: now + 600,
        nonce: pending.nonce,
        ...pending.claims,
        ...pending.tamper,
      };
      return {
        status: 200,
        body: {
          id_token: this.sign(payload, pending.signWithEvil),
          access_token: 'unused',
        },
      };
    }
    if (url.pathname === '/facebook/token') {
      const pending = this.fbCodes.get(form.get('code') ?? '');
      this.fbCodes.delete(form.get('code') ?? '');
      const verifier = form.get('code_verifier') ?? '';
      if (
        !pending ||
        form.get('client_id') !== FACEBOOK_ID ||
        form.get('client_secret') !== FACEBOOK_SECRET ||
        createHash('sha256').update(verifier).digest('base64url') !==
          pending.challenge
      ) {
        return { status: 400, body: { error: { message: 'bad code' } } };
      }
      const token = `fb-token-${++this.seq}`;
      this.fbTokens.set(token, pending.me);
      return {
        status: 200,
        body: { access_token: token, token_type: 'bearer' },
      };
    }
    if (url.pathname === '/facebook/me') {
      const token = (req.headers.authorization ?? '').replace(/^Bearer /u, '');
      const me = this.fbTokens.get(token);
      const proof = createHmacHex(FACEBOOK_SECRET, token);
      if (
        !me ||
        url.searchParams.get('appsecret_proof') !== proof ||
        url.searchParams.has('access_token')
      ) {
        return { status: 400, body: { error: { message: 'bad token' } } };
      }
      return { status: 200, body: me };
    }
    return { status: 404, body: {} };
  }

  private sign(payload: Claims, evil = false) {
    const enc = (value: unknown) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const body = `${enc({ alg: 'RS256', kid: 'test-1', typ: 'JWT' })}.${enc(payload)}`;
    const key = evil ? this.evil.privateKey : this.keys.privateKey;
    return `${body}.${sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
  }
}

/** Facebook's appsecret_proof. */
function createHmacHex(secret: string, value: string) {
  return createHmac('sha256', secret).update(value).digest('hex');
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk: Buffer) => (data += chunk.toString('utf8')));
    req.on('end', () => resolve(data));
  });
}

describe('Google/Facebook sign-in (M2.1e) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let queue: InMemoryJobQueue;
  const fake = new FakeProviders();
  const suffix = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  let sub = 0;
  const ENV_KEYS = [
    'GOOGLE_OAUTH_CLIENT_ID',
    'GOOGLE_OAUTH_CLIENT_SECRET',
    'FACEBOOK_APP_ID',
    'FACEBOOK_APP_SECRET',
    'OAUTH_TEST_PROVIDER_BASE_URL',
    'OAUTH_MOBILE_DEV_RETURN_URLS',
  ];

  beforeAll(async () => {
    assertDisposableTestDatabase();
    await fake.start();
    Object.assign(process.env, {
      GOOGLE_OAUTH_CLIENT_ID: GOOGLE_ID,
      GOOGLE_OAUTH_CLIENT_SECRET: 'test-google-secret',
      FACEBOOK_APP_ID: FACEBOOK_ID,
      FACEBOOK_APP_SECRET: FACEBOOK_SECRET,
      OAUTH_TEST_PROVIDER_BASE_URL: fake.base,
      OAUTH_MOBILE_DEV_RETURN_URLS: 'exp://127.0.0.1:8081/--/auth/oauth',
    });
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: createSafeValidationException,
      }),
    );
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    queue = app.get<InMemoryJobQueue>(JobQueuePort);
  });

  afterAll(async () => {
    for (const key of ENV_KEYS) delete process.env[key];
    await app?.close();
    await fake.stop();
  });

  const api = () => request(app.getHttpServer());
  const email = (label: string, domain = 'gmail.com') =>
    `oauth-${label}-${suffix}@${domain}`;
  const nextSub = () => `${suffix}${++sub}`;

  async function authorize(
    provider: 'google' | 'facebook',
    body: Record<string, unknown>,
  ) {
    const res = await api()
      .post(`/api/v1/auth/oauth/${provider}/authorize`)
      .send(body)
      .expect(200);
    return res.body.data as { authorizationUrl: string; binding: string };
  }

  async function googleWeb(
    intent: 'signin' | 'signup',
    claims: Claims,
    status: number,
    options: { tamper?: Claims; signWithEvil?: boolean } = {},
  ) {
    const start = await authorize('google', {
      intent,
      client: 'web',
      ...(intent === 'signup' ? { acceptedDocuments: [] } : {}),
    });
    const { code, state } = fake.approveGoogle(
      start.authorizationUrl,
      claims,
      options,
    );
    return api()
      .post('/api/v1/auth/oauth/google/callback')
      .send({ code, state, binding: start.binding })
      .expect(status);
  }

  async function passwordAccount(address: string, verified: boolean) {
    const res = await api()
      .post('/api/v1/auth/register')
      .send({ email: address, password: 'StrongPassword123!' })
      .expect(201);
    const userId = res.body.data.user.id as number;
    if (verified) {
      await prisma.user.update({
        where: { id: userId },
        data: { emailVerifiedAt: new Date() },
      });
    }
    return { userId, refreshToken: res.body.data.refreshToken as string };
  }

  it('[O1] lists the configured providers and builds a PKCE + nonce authorization URL', async () => {
    const providers = await api()
      .get('/api/v1/auth/oauth/providers')
      .expect(200);
    expect(providers.body.data).toEqual({ google: true, facebook: true });
    const { authorizationUrl, binding } = await authorize('google', {
      intent: 'signin',
      client: 'web',
    });
    const url = new URL(authorizationUrl);
    expect(url.origin + url.pathname).toBe(`${fake.base}/google/auth`);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: GOOGLE_ID,
      response_type: 'code',
      scope: 'openid email profile',
      code_challenge_method: 'S256',
      redirect_uri: 'http://localhost:3000/api/auth/oauth/google/callback',
    });
    expect(url.searchParams.get('nonce')).toMatch(/^[A-Za-z0-9_-]{22}$/u);
    expect(binding).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    const state = await prisma.oAuthLoginState.findUniqueOrThrow({
      where: {
        stateHash: createHash('sha256')
          .update(url.searchParams.get('state') ?? '')
          .digest('hex'),
      },
    });
    expect(state.bindingHash).toBe(
      createHash('sha256').update(binding).digest('hex'),
    );
    expect(state.bindingHash).not.toContain(binding);
  });

  it('[O2] signs up with Google, records consent and a verified email, then signs in by sub', async () => {
    const address = email('new');
    const subject = nextSub();
    const first = await googleWeb(
      'signup',
      {
        sub: subject,
        email: address,
        email_verified: true,
      },
      200,
    );
    expect(first.body.data.kind).toBe('web');
    const userId = first.body.data.session.user.id as number;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.email).toBe(address);
    expect(user.emailVerifiedAt).not.toBeNull();
    expect(
      await prisma.authIdentity.findUniqueOrThrow({
        where: { provider_subject: { provider: 'google', subject } },
      }),
    ).toMatchObject({ userId, providerVerifiedEmail: true });
    // The random password is unusable for anyone.
    await api()
      .post('/api/v1/auth/login')
      .send({ email: address, password: 'StrongPassword123!' })
      .expect(401);

    // Same sub, another email at Google: still the same account (identity is the sub, Q449).
    const again = await googleWeb(
      'signin',
      {
        sub: subject,
        email: email('renamed'),
        email_verified: true,
      },
      200,
    );
    expect(again.body.data.session.user.id).toBe(userId);
    expect(
      await prisma.user.count({ where: { email: email('renamed') } }),
    ).toBe(0);
  });

  it('[O3] sign-in with an unknown Google account creates nothing (Q451)', async () => {
    const address = email('unknown');
    const res = await googleWeb(
      'signin',
      {
        sub: nextSub(),
        email: address,
        email_verified: true,
      },
      404,
    );
    expect(res.body.error.code).toBe('OAUTH_ACCOUNT_NOT_FOUND');
    expect(await prisma.user.count({ where: { email: address } })).toBe(0);
  });

  it('[O4] state is single-use, bound to the browser and to its provider', async () => {
    const claims = {
      sub: nextSub(),
      email: email('state'),
      email_verified: true,
    };
    const start = await authorize('google', {
      intent: 'signup',
      client: 'web',
      acceptedDocuments: [],
    });
    const approval = fake.approveGoogle(start.authorizationUrl, claims);

    // Wrong binding (login CSRF): refused, and the state is burnt.
    const csrf = await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send({ ...approval, binding: 'A'.repeat(43) })
      .expect(400);
    expect(csrf.body.error.code).toBe('OAUTH_STATE_INVALID');
    await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send({ ...approval, binding: start.binding })
      .expect(400);

    // A Google state on the Facebook callback.
    const other = await authorize('google', {
      intent: 'signin',
      client: 'web',
    });
    const crossed = fake.approveGoogle(other.authorizationUrl, claims);
    await api()
      .post('/api/v1/auth/oauth/facebook/callback')
      .send({ ...crossed, binding: other.binding })
      .expect(400);

    // Expired.
    const late = await authorize('google', { intent: 'signin', client: 'web' });
    const lateApproval = fake.approveGoogle(late.authorizationUrl, claims);
    await prisma.oAuthLoginState.updateMany({
      where: {
        stateHash: createHash('sha256')
          .update(lateApproval.state)
          .digest('hex'),
      },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send({ ...lateApproval, binding: late.binding })
      .expect(400);
    expect(await prisma.user.count({ where: { email: claims.email } })).toBe(0);
  });

  it('[O5] rejects an id_token with a foreign signature, audience or nonce', async () => {
    const claims = {
      sub: nextSub(),
      email: email('forged'),
      email_verified: true,
    };
    for (const options of [
      { signWithEvil: true },
      { tamper: { aud: 'someone-else' } },
      { tamper: { nonce: 'replayed' } },
    ]) {
      const res = await googleWeb('signup', claims, 502, options);
      expect(res.body.error.code).toBe('OAUTH_PROVIDER_ERROR');
    }
    expect(await prisma.user.count({ where: { email: claims.email } })).toBe(0);
  });

  it('[O6] links a trusted Google email to a verified password account, refuses an untrusted one (Q449)', async () => {
    const gmail = email('trusted');
    const owner = await passwordAccount(gmail, true);
    const linked = await googleWeb(
      'signin',
      {
        sub: nextSub(),
        email: gmail.toUpperCase(),
        email_verified: true,
      },
      200,
    );
    expect(linked.body.data.session.user.id).toBe(owner.userId);
    // The owner keeps their password and sessions.
    await api()
      .post('/api/v1/auth/login')
      .send({ email: gmail, password: 'StrongPassword123!' })
      .expect(201);

    const company = email('company', 'example.com');
    await passwordAccount(company, true);
    const untrusted = await googleWeb(
      'signin',
      {
        sub: nextSub(),
        email: company,
        email_verified: true,
      },
      409,
    );
    expect(untrusted.body.error.code).toBe('OAUTH_EMAIL_IN_USE');
    const workspace = email('workspace', 'school.example');
    const ws = await passwordAccount(workspace, true);
    const viaHd = await googleWeb(
      'signin',
      {
        sub: nextSub(),
        email: workspace,
        email_verified: true,
        hd: 'school.example',
      },
      200,
    );
    expect(viaHd.body.data.session.user.id).toBe(ws.userId);
  });

  it('[O7] evicts the unproven owner of an unverified account when Google proves the email (review 5a)', async () => {
    const gmail = email('squatted');
    const squatter = await passwordAccount(gmail, false);
    const victim = await googleWeb(
      'signin',
      {
        sub: nextSub(),
        email: gmail,
        email_verified: true,
      },
      200,
    );
    expect(victim.body.data.session.user.id).toBe(squatter.userId);
    await api()
      .post('/api/v1/auth/login')
      .send({ email: gmail, password: 'StrongPassword123!' })
      .expect(401);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: squatter.refreshToken })
      .expect(401);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: squatter.userId } }))
        .emailVerifiedAt,
    ).not.toBeNull();
  });

  it('[O8] Facebook: no email is refused, an email signs up unverified, never links by email (Q449, Q450)', async () => {
    const noEmail = await authorize('facebook', {
      intent: 'signup',
      client: 'web',
      acceptedDocuments: [],
    });
    const a = fake.approveFacebook(noEmail.authorizationUrl, { id: nextSub() });
    const refused = await api()
      .post('/api/v1/auth/oauth/facebook/callback')
      .send({ ...a, binding: noEmail.binding })
      .expect(422);
    expect(refused.body.error.code).toBe('OAUTH_EMAIL_REQUIRED');

    queue.clear();
    const address = email('facebook', 'example.org');
    const fbId = nextSub();
    const start = await authorize('facebook', {
      intent: 'signup',
      client: 'web',
      acceptedDocuments: [],
    });
    const b = fake.approveFacebook(start.authorizationUrl, {
      id: fbId,
      email: address,
    });
    const created = await api()
      .post('/api/v1/auth/oauth/facebook/callback')
      .send({ ...b, binding: start.binding })
      .expect(200);
    const userId = created.body.data.session.user.id as number;
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: userId } }))
        .emailVerifiedAt,
    ).toBeNull();
    expect(
      queue
        .getJobsByName(JOB_NAMES.SEND_EMAIL_VERIFICATION)
        .map((job) => job.data),
    ).toContainEqual({ userId });

    const existing = email('fb-existing', 'example.org');
    await passwordAccount(existing, true);
    const again = await authorize('facebook', {
      intent: 'signin',
      client: 'web',
    });
    const c = fake.approveFacebook(again.authorizationUrl, {
      id: nextSub(),
      email: existing,
    });
    const conflict = await api()
      .post('/api/v1/auth/oauth/facebook/callback')
      .send({ ...c, binding: again.binding })
      .expect(409);
    expect(conflict.body.error.code).toBe('OAUTH_EMAIL_IN_USE');
  });

  it('[O9] a password reset drops a social identity whose email the provider never proved (review 5a)', async () => {
    const address = email('reset', 'example.org');
    const start = await authorize('facebook', {
      intent: 'signup',
      client: 'web',
      acceptedDocuments: [],
    });
    const approval = fake.approveFacebook(start.authorizationUrl, {
      id: nextSub(),
      email: address,
    });
    const created = await api()
      .post('/api/v1/auth/oauth/facebook/callback')
      .send({ ...approval, binding: start.binding })
      .expect(200);
    const userId = created.body.data.session.user.id as number;
    const token = randomBytes(32).toString('base64url');
    await prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    await api()
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token, newPassword: 'AnotherStrong456!' })
      .expect(204);
    expect(await prisma.authIdentity.count({ where: { userId } })).toBe(0);
  });

  it('[O10] mobile: exact return URL, one-time handoff code bound to the app secret (Q452)', async () => {
    for (const returnUrl of [
      'exp://evil.example:8081/--/auth/oauth',
      'hanlo://auth/oauth?x=1',
      'hanlo://auth/oauthX',
      'https://localhost:3000/auth/oauth',
    ]) {
      const bad = await api()
        .post('/api/v1/auth/oauth/google/authorize')
        .send({ intent: 'signin', client: 'mobile', returnUrl })
        .expect(400);
      expect(bad.body.error.code).toBe('OAUTH_RETURN_URL_INVALID');
    }
    await authorize('google', {
      intent: 'signin',
      client: 'mobile',
      returnUrl: 'exp://127.0.0.1:8081/--/auth/oauth',
    });

    const gmail = email('mobile');
    const mobileSub = nextSub();
    const owner = await passwordAccount(gmail, true);
    const start = await authorize('google', {
      intent: 'signin',
      client: 'mobile',
      returnUrl: 'hanlo://auth/oauth',
    });
    const approval = fake.approveGoogle(start.authorizationUrl, {
      sub: mobileSub,
      email: gmail,
      email_verified: true,
    });
    // A stale web binding cookie the browser still sends does not break the
    // mobile flow (final review): the app's binding is checked at exchange.
    const stale = await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send({ ...approval, binding: 'C'.repeat(43) })
      .expect(200);
    expect(stale.body.data.kind).toBe('mobile');
    await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({
        handoffCode: stale.body.data.handoffCode,
        binding: 'C'.repeat(43),
      })
      .expect(400);

    const start2 = await authorize('google', {
      intent: 'signin',
      client: 'mobile',
    });
    const approval2 = fake.approveGoogle(start2.authorizationUrl, {
      sub: mobileSub,
      email: gmail,
      email_verified: true,
    });
    const handoff = await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send(approval2)
      .expect(200);
    expect(handoff.body.data).toMatchObject({
      kind: 'mobile',
      returnUrl: 'hanlo://auth/oauth',
      maskedEmail: 'oa***@gmail.com',
    });
    expect(handoff.body.data.session).toBeUndefined();
    const code = handoff.body.data.handoffCode as string;

    // A scheme hijacker without the app's binding burns the code.
    const stolen = await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({ handoffCode: code, binding: 'B'.repeat(43) })
      .expect(400);
    expect(stolen.body.error.code).toBe('OAUTH_HANDOFF_INVALID');
    await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({ handoffCode: code, binding: start2.binding })
      .expect(400);

    const start3 = await authorize('google', {
      intent: 'signin',
      client: 'mobile',
    });
    const approval3 = fake.approveGoogle(start3.authorizationUrl, {
      sub: mobileSub,
      email: gmail,
      email_verified: true,
    });
    const code3 = (
      await api()
        .post('/api/v1/auth/oauth/google/callback')
        .send(approval3)
        .expect(200)
    ).body.data.handoffCode as string;
    const tokens = await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({ handoffCode: code3, binding: start3.binding })
      .expect(201);
    expect(tokens.body.data.user.id).toBe(owner.userId);
    await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({ handoffCode: code3, binding: start3.binding })
      .expect(400);
  });

  it('[O11] never signs an admin in through a provider, and sign-up needs the legal documents', async () => {
    const adminEmail = email('admin');
    const admin = await passwordAccount(adminEmail, true);
    await prisma.user.update({
      where: { id: admin.userId },
      data: { role: 'admin' },
    });
    const res = await googleWeb(
      'signin',
      {
        sub: nextSub(),
        email: adminEmail,
        email_verified: true,
      },
      403,
    );
    expect(res.body.error.code).toBe('OAUTH_ACCOUNT_NOT_ALLOWED');
    expect(
      await prisma.authIdentity.count({ where: { userId: admin.userId } }),
    ).toBe(0);

    const consent = await api()
      .post('/api/v1/auth/oauth/google/authorize')
      .send({ intent: 'signup', client: 'web' })
      .expect(400);
    expect(consent.body.error.code).toBe('OAUTH_CONSENT_REQUIRED');
  });

  it('[O12] a trusted Google link drops a squatter identity even after the email was verified (final review)', async () => {
    const gmail = email('verified-squat');
    const start = await authorize('facebook', {
      intent: 'signup',
      client: 'web',
      acceptedDocuments: [],
    });
    const approval = fake.approveFacebook(start.authorizationUrl, {
      id: nextSub(),
      email: gmail,
    });
    const squat = await api()
      .post('/api/v1/auth/oauth/facebook/callback')
      .send({ ...approval, binding: start.binding })
      .expect(200);
    const userId = squat.body.data.session.user.id as number;
    // The owner clicked the verification mail the squatter's sign-up sent.
    await prisma.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date() },
    });
    await googleWeb(
      'signin',
      { sub: nextSub(), email: gmail, email_verified: true },
      200,
    );
    expect(
      await prisma.authIdentity.findMany({
        where: { userId },
        select: { provider: true },
      }),
    ).toEqual([{ provider: 'google' }]);
  });

  async function mobileApproved(intent: 'signin' | 'signup', claims: Claims) {
    const start = await authorize('google', {
      intent,
      client: 'mobile',
      ...(intent === 'signup' ? { acceptedDocuments: [] } : {}),
    });
    const approval = fake.approveGoogle(start.authorizationUrl, claims);
    const res = await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send(approval)
      .expect(200);
    return {
      binding: start.binding,
      code: res.body.data.handoffCode as string,
    };
  }

  it('[O13] mobile sign-up writes nothing until the app trades the code with its binding (F1)', async () => {
    const address = email('mobile-new');
    const subject = nextSub();
    const counts = async () => ({
      users: await prisma.user.count({ where: { email: address } }),
      identities: await prisma.authIdentity.count({ where: { subject } }),
      consents: await prisma.consent.count({
        where: { user: { email: address } },
      }),
    });
    const { code } = await mobileApproved('signup', {
      sub: subject,
      email: address,
      email_verified: true,
    });
    expect(await counts()).toEqual({ users: 0, identities: 0, consents: 0 });
    await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({ handoffCode: code, binding: 'D'.repeat(43) })
      .expect(400);
    expect(await counts()).toEqual({ users: 0, identities: 0, consents: 0 });

    const again = await mobileApproved('signup', {
      sub: subject,
      email: address,
      email_verified: true,
    });
    expect(await counts()).toEqual({ users: 0, identities: 0, consents: 0 });
    const tokens = await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({ handoffCode: again.code, binding: again.binding })
      .expect(201);
    expect(tokens.body.data.user.email).toBe(address);
    expect((await counts()).users).toBe(1);
    expect((await counts()).identities).toBe(1);
    // The one-time row is gone once traded.
    expect(
      await prisma.oAuthLoginState.count({
        where: {
          handoffHash: createHash('sha256').update(again.code).digest('hex'),
        },
      }),
    ).toBe(0);
  });

  it('[O14] mobile: an unverified owner keeps password and sessions until the binding matches (F1)', async () => {
    const gmail = email('mobile-evict');
    const owner = await passwordAccount(gmail, false);
    const sub = nextSub();
    const { code } = await mobileApproved('signin', {
      sub,
      email: gmail,
      email_verified: true,
    });
    await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({ handoffCode: code, binding: 'E'.repeat(43) })
      .expect(400);
    // Nothing happened to the account: password works, refresh still valid.
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email: gmail, password: 'StrongPassword123!' })
      .expect(201);
    expect(
      await prisma.authIdentity.count({ where: { userId: owner.userId } }),
    ).toBe(0);

    const ok = await mobileApproved('signin', {
      sub,
      email: gmail,
      email_verified: true,
    });
    await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({ handoffCode: ok.code, binding: ok.binding })
      .expect(201);
    await api()
      .post('/api/v1/auth/login')
      .send({ email: gmail, password: 'StrongPassword123!' })
      .expect(401);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.body.data.refreshToken })
      .expect(401);
  });

  it('[O15] an untrusted Google email is not proven either: a password reset drops it (F2)', async () => {
    const address = email('google-untrusted', 'example.net');
    const created = await googleWeb(
      'signup',
      { sub: nextSub(), email: address, email_verified: true },
      200,
    );
    const userId = created.body.data.session.user.id as number;
    const token = randomBytes(32).toString('base64url');
    await prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    await api()
      .post('/api/v1/auth/password-reset/confirm')
      .send({ token, newPassword: 'AnotherStrong456!' })
      .expect(204);
    expect(await prisma.authIdentity.count({ where: { userId } })).toBe(0);
  });

  it('[O16] a provider sign-in clears failed attempts and records lastLoginAt like a password login (F8)', async () => {
    const gmail = email('reset-counters');
    const owner = await passwordAccount(gmail, true);
    await prisma.user.update({
      where: { id: owner.userId },
      data: {
        failedLoginAttempts: 3,
        lockUntil: new Date(Date.now() - 60_000),
        lastLoginAt: null,
      },
    });
    await googleWeb(
      'signin',
      { sub: nextSub(), email: gmail, email_verified: true },
      200,
    );
    expect(
      await prisma.user.findUniqueOrThrow({
        where: { id: owner.userId },
        select: {
          failedLoginAttempts: true,
          lockUntil: true,
          lastLoginAt: true,
        },
      }),
    ).toEqual({
      failedLoginAttempts: 0,
      lockUntil: null,
      lastLoginAt: expect.any(Date),
    });
  });

  it('[O17] a callback error says which client the attempt belonged to (F10)', async () => {
    const mobile = await authorize('google', {
      intent: 'signin',
      client: 'mobile',
    });
    const m = fake.approveGoogle(mobile.authorizationUrl, {
      sub: nextSub(),
      email: email('nobody-m'),
      email_verified: true,
    });
    const mobileErr = await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send(m)
      .expect(404);
    expect(mobileErr.body.error).toMatchObject({
      code: 'OAUTH_ACCOUNT_NOT_FOUND',
      details: { client: 'mobile' },
    });
    const web = await authorize('google', { intent: 'signin', client: 'web' });
    const w = fake.approveGoogle(web.authorizationUrl, {
      sub: nextSub(),
      email: email('nobody-w'),
      email_verified: true,
    });
    const webErr = await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send({ ...w, binding: web.binding })
      .expect(404);
    expect(webErr.body.error).toMatchObject({
      code: 'OAUTH_ACCOUNT_NOT_FOUND',
      details: { client: 'web' },
    });
  });

  it('[O18] the account writes are one transaction: a failed link leaves the unverified owner untouched (F1)', async () => {
    const gmail = email('atomic');
    const owner = await passwordAccount(gmail, false);
    // The account already has a Google identity whose email Google vouched for.
    await prisma.authIdentity.create({
      data: {
        userId: owner.userId,
        provider: 'google',
        subject: nextSub(),
        providerVerifiedEmail: true,
      },
    });
    const res = await googleWeb(
      'signin',
      { sub: nextSub(), email: gmail, email_verified: true },
      409,
    );
    expect(res.body.error.code).toBe('OAUTH_EMAIL_IN_USE');
    // Rolled back: the password still works and the old session still refreshes.
    await api()
      .post('/api/v1/auth/login')
      .send({ email: gmail, password: 'StrongPassword123!' })
      .expect(201);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: owner.refreshToken })
      .expect(200);
  });

  it('[O19] dropping an unproven identity ends every session of the account (R1)', async () => {
    // Path A: a squatter signs up through Facebook; the owner then clicks the
    // verification mail the squatter's sign-up sent.
    const gmail = email('r1-facebook');
    const fbStart = await authorize('facebook', {
      intent: 'signup',
      client: 'web',
      acceptedDocuments: [],
    });
    const fbApproval = fake.approveFacebook(fbStart.authorizationUrl, {
      id: nextSub(),
      email: gmail,
    });
    const fbSquat = await api()
      .post('/api/v1/auth/oauth/facebook/callback')
      .send({ ...fbApproval, binding: fbStart.binding })
      .expect(200);
    const fbUserId = fbSquat.body.data.session.user.id as number;
    await prisma.user.update({
      where: { id: fbUserId },
      data: { emailVerifiedAt: new Date() },
    });
    const fbOwner = await googleWeb(
      'signin',
      { sub: nextSub(), email: gmail, email_verified: true },
      200,
    );
    expect(fbOwner.body.data.session.user.id).toBe(fbUserId);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: fbSquat.body.data.session.refreshToken })
      .expect(401);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: fbOwner.body.data.session.refreshToken })
      .expect(200);

    // Path B: a squatter signs up with an untrusted Google email (no hd).
    const workspace = email('r1-google', 'r1.example');
    const gSquat = await googleWeb(
      'signup',
      { sub: nextSub(), email: workspace, email_verified: true },
      200,
    );
    const gUserId = gSquat.body.data.session.user.id as number;
    const gOwner = await googleWeb(
      'signin',
      {
        sub: nextSub(),
        email: workspace,
        email_verified: true,
        hd: 'r1.example',
      },
      200,
    );
    expect(gOwner.body.data.session.user.id).toBe(gUserId);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: gSquat.body.data.session.refreshToken })
      .expect(401);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: gOwner.body.data.session.refreshToken })
      .expect(200);
  });

  it('[O20] sign-up with no current legal version works with an explicit empty list (R3)', async () => {
    // The test database registers no legal version, like a fresh install.
    const created = await googleWeb(
      'signup',
      { sub: nextSub(), email: email('r3-none'), email_verified: true },
      200,
    );
    expect(created.body.data.session.user.id).toEqual(expect.any(Number));
    // Leaving the list out is not the same thing: the backend asks for it.
    const missing = await api()
      .post('/api/v1/auth/oauth/google/authorize')
      .send({ intent: 'signup', client: 'web' })
      .expect(400);
    expect(missing.body.error.code).toBe('OAUTH_CONSENT_REQUIRED');
  });

  it('[O21] the provider identity of an expired handoff is deleted by the next authorize or exchange (R4)', async () => {
    const sha = (value: string) =>
      createHash('sha256').update(value).digest('hex');
    const expire = async (code: string) => {
      const row = await prisma.oAuthLoginState.findUniqueOrThrow({
        where: { handoffHash: sha(code) },
        select: { identityEmail: true, identitySubject: true },
      });
      expect(row.identityEmail).toBe(email('r4-handoff'));
      expect(row.identitySubject).not.toBeNull();
      await prisma.oAuthLoginState.update({
        where: { handoffHash: sha(code) },
        data: { handoffExpiresAt: new Date(Date.now() - 1_000) },
      });
    };
    const first = await mobileApproved('signup', {
      sub: nextSub(),
      email: email('r4-handoff'),
      email_verified: true,
    });
    await expire(first.code);
    await authorize('google', { intent: 'signin', client: 'web' });
    expect(
      await prisma.oAuthLoginState.count({
        where: { handoffHash: sha(first.code) },
      }),
    ).toBe(0);

    const second = await mobileApproved('signup', {
      sub: nextSub(),
      email: email('r4-handoff'),
      email_verified: true,
    });
    await expire(second.code);
    await api()
      .post('/api/v1/auth/oauth/mobile/exchange')
      .send({
        handoffCode: randomBytes(32).toString('base64url'),
        binding: randomBytes(32).toString('base64url'),
      })
      .expect(400);
    expect(
      await prisma.oAuthLoginState.count({
        where: { handoffHash: sha(second.code) },
      }),
    ).toBe(0);
  });

  it('[O22] hashes a random password only when it replaces or creates one (R5)', async () => {
    const hash = jest.spyOn(app.get(AuthService), 'hashPassword');
    try {
      const subject = nextSub();
      const gmail = email('r5');
      await googleWeb(
        'signup',
        { sub: subject, email: gmail, email_verified: true },
        200,
      );
      expect(hash).toHaveBeenCalledTimes(1);
      hash.mockClear();
      // Linked identity: no password work at all.
      await googleWeb(
        'signin',
        { sub: subject, email: gmail, email_verified: true },
        200,
      );
      expect(hash).not.toHaveBeenCalled();
      // Trusted link to a verified password account: the password stays.
      const verified = email('r5-verified');
      await passwordAccount(verified, true);
      hash.mockClear();
      await googleWeb(
        'signin',
        { sub: nextSub(), email: verified, email_verified: true },
        200,
      );
      expect(hash).not.toHaveBeenCalled();
      // Unverified owner evicted: the password is replaced.
      const unverified = email('r5-unverified');
      await passwordAccount(unverified, false);
      hash.mockClear();
      await googleWeb(
        'signin',
        { sub: nextSub(), email: unverified, email_verified: true },
        200,
      );
      expect(hash).toHaveBeenCalledTimes(1);
    } finally {
      hash.mockRestore();
    }
  });

  it('[O23] a web state presented without its browser binding says it was a web attempt (R11)', async () => {
    const start = await authorize('google', {
      intent: 'signin',
      client: 'web',
    });
    const approval = fake.approveGoogle(start.authorizationUrl, {
      sub: nextSub(),
      email: email('r11'),
      email_verified: true,
    });
    const res = await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send({ ...approval, binding: randomBytes(32).toString('base64url') })
      .expect(400);
    expect(res.body.error).toMatchObject({
      code: 'OAUTH_STATE_INVALID',
      details: { client: 'web' },
    });
  });

  it('[O24] web keeps an allowlisted return path through the state, refuses any other (R7)', async () => {
    const gmail = email('r7');
    const subject = nextSub();
    await passwordAccount(gmail, true);
    for (const returnUrl of [
      '//evil.example',
      'https://evil.example/learn/profile',
      '/learn/profile#evil',
      '/%2F%2Fevil.example',
      '/\\evil.example',
      '/learn/profile/../../evil',
    ]) {
      const refused = await api()
        .post('/api/v1/auth/oauth/google/authorize')
        .send({ intent: 'signin', client: 'web', returnUrl })
        .expect(400);
      expect(refused.body.error.code).toBe('OAUTH_RETURN_URL_INVALID');
    }
    const start = await authorize('google', {
      intent: 'signin',
      client: 'web',
      returnUrl: '/learn/profile#nhac-hoc',
    });
    const approval = fake.approveGoogle(start.authorizationUrl, {
      sub: subject,
      email: gmail,
      email_verified: true,
    });
    const res = await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send({ ...approval, binding: start.binding })
      .expect(200);
    expect(res.body.data).toMatchObject({
      kind: 'web',
      returnUrl: '/learn/profile#nhac-hoc',
    });
    const plain = await googleWeb(
      'signin',
      { sub: subject, email: gmail, email_verified: true },
      200,
    );
    expect(plain.body.data.returnUrl).toBeUndefined();
  });

  it('[O25] a rotated refresh token replayed after a takeover gets 401 and leaves the owner signed in (GĐ5-TAIL A3)', async () => {
    const workspace = email('a3-replay', 'a3.example');
    const squat = await googleWeb(
      'signup',
      { sub: nextSub(), email: workspace, email_verified: true },
      200,
    );
    const userId = squat.body.data.session.user.id as number;
    const stale = squat.body.data.session.refreshToken as string;
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: stale })
      .expect(200);
    const staleHash = createHash('sha256').update(stale).digest('hex');
    await prisma.$executeRaw`
      UPDATE "UserSession"
      SET "createdAt" = CURRENT_TIMESTAMP - INTERVAL '1 hour',
          "revokedAt" = CURRENT_TIMESTAMP - INTERVAL '11 seconds'
      WHERE "tokenHash" = ${staleHash}
    `;
    // The mailbox owner signs in with a trusted Google: the squatter's
    // identity and sessions go (R1).
    const owner = await googleWeb(
      'signin',
      {
        sub: nextSub(),
        email: workspace,
        email_verified: true,
        hd: 'a3.example',
      },
      200,
    );
    expect(owner.body.data.session.user.id).toBe(userId);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: stale })
      .expect(401);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: owner.body.data.session.refreshToken })
      .expect(200);
    expect(
      await prisma.userSession.count({
        where: { userId, revocationReason: 'refresh_reuse' },
      }),
    ).toBe(0);
  });
});

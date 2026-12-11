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
const FACEBOOK_SECRET = 'gd5-test-facebook-secret';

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
        form.get('client_secret') !== 'gd5-test-google-secret' ||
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
      GOOGLE_OAUTH_CLIENT_SECRET: 'gd5-test-google-secret',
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
    // The mobile state carries no browser binding.
    await api()
      .post('/api/v1/auth/oauth/google/callback')
      .send({ ...approval, binding: start.binding })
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
});

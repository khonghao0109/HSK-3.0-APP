/// <reference types="jest" />

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

const run = promisify(execFile);
const BACKEND = join(__dirname, '..');
const DAY = 24 * 60 * 60 * 1000;
const TYPES = ['terms', 'privacy'] as const;
type Document = { type: string; version: string; sha256: string };

/**
 * GĐ4-CLOSE M1.7b2: rehearsal of the real release of terms and privacy 1.0,
 * with the real CLI and the real files (runbook §55). Web (BFF) and mobile
 * call the same routes used here.
 */
describe('legal 1.0 release rehearsal E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
  const password = 'StrongPassword123!';
  const http = () => request(app.getHttpServer());
  const home = (token: string) =>
    http().get('/api/v1/learning/home').auth(token, { type: 'bearer' });
  const fileSha = (type: string) =>
    createHash('sha256')
      .update(readFileSync(join(BACKEND, `../docs/legal/${type}-v1.0.md`)))
      .digest('hex');
  const cleanup = () =>
    prisma.legalDocumentVersion.deleteMany({ where: { version: '1.0' } });

  const register = (type: string, effectiveAt: Date) =>
    run(
      'npx',
      [
        'ts-node',
        'scripts/legal/register-legal-version.ts',
        ...['--type', type, '--version', '1.0'],
        ...['--file', `../docs/legal/${type}-v1.0.md`],
        ...['--effective-at', effectiveAt.toISOString()],
      ],
      {
        cwd: BACKEND,
        // Only ever the disposable database, whatever the shell exports.
        env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
      },
    );

  const signUp = async (label: string, acceptedDocuments?: Document[]) => {
    const response = await http()
      .post('/api/v1/auth/register')
      .send({
        email: `legal-${label}-${stamp}@example.com`,
        password,
        ...(acceptedDocuments ? { acceptedDocuments } : {}),
      })
      .expect(201);
    return response.body.data.accessToken as string;
  };

  beforeAll(async () => {
    assertDisposableTestDatabase();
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
    await cleanup();
  });

  afterAll(async () => {
    if (prisma) await cleanup();
    await app?.close();
  });

  it('announces, then blocks an existing learner until they accept the registered text', async () => {
    const learner = await signUp('old');
    await home(learner).expect(200);

    // Registered 14 days ahead or less: "Để sau" still works.
    for (const type of TYPES) {
      const { stdout } = await register(type, new Date(Date.now() + 7 * DAY));
      expect(stdout).toContain('"status":"created"');
      expect(stdout).toContain(fileSha(type));
    }
    await home(learner).expect(200);
    const pending = await http()
      .get('/api/v1/users/me/consents')
      .auth(learner, { type: 'bearer' })
      .expect(200);
    expect(
      (pending.body.data.documents as { status: string }[]).map(
        (document) => document.status,
      ),
    ).toEqual(['pending', 'pending']);

    // The effective date passes (the table is append-only: only a test moves it).
    await prisma.legalDocumentVersion.updateMany({
      where: { version: '1.0' },
      data: { effectiveAt: new Date(Date.now() - 1000) },
    });
    const blocked = await home(learner).expect(403);
    expect(blocked.body.error.code).toBe('CONSENT_REQUIRED');

    // Anyone can read which text is in force; its hash is the published file's.
    const current = await http()
      .get('/api/v1/legal/documents/current')
      .expect(200);
    const documents = (current.body.data as Document[]).map(
      ({ type, version, sha256 }) => ({ type, version, sha256 }),
    );
    expect(documents).toEqual(
      TYPES.map((type) => ({ type, version: '1.0', sha256: fileSha(type) })),
    );

    // Accepting another text does not count.
    await http()
      .post('/api/v1/users/me/consents/accept')
      .auth(learner, { type: 'bearer' })
      .send({
        documents: documents.map((document) => ({
          ...document,
          sha256: '0'.repeat(64),
        })),
      })
      .expect(400);
    await home(learner).expect(403);

    await http()
      .post('/api/v1/users/me/consents/accept')
      .auth(learner, { type: 'bearer' })
      .send({ documents })
      .expect(200);
    await home(learner).expect(200);

    // A new account accepts at sign-up and is never blocked.
    await home(await signUp('new', documents)).expect(200);
  });

  it('refuses to change the text of a registered version', async () => {
    await cleanup();
    await register('terms', new Date(Date.now() - DAY));
    await expect(
      register('terms', new Date(Date.now() - 2 * DAY)),
    ).rejects.toMatchObject({ code: 1 });
  });
});

import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';

import { buildAnyLessonReadyWhere } from '../../common/policies/lesson-readiness.policy';
import type { ObjectStoragePort } from '../../infrastructure/storage/object-storage.port';
import { ObjectStorageError } from '../../infrastructure/storage/object-storage.port';
import type { PrismaService } from '../../prisma/prisma.service';
import { PUBLIC_WORD_WHERE } from '../dictionary/public-word.policy';
import { PUBLIC_LESSON_EXERCISE_WHERE } from '../learning/public-exercise.policy';
import {
  createMediaAccessSignature,
  verifyMediaAccessSignature,
} from './media-access-signature';
import {
  LEARNER_MEDIA_ACCESS_TTL_SECONDS,
  MediaAccessService,
} from './media-access.service';

describe('MediaAccessService storage-provider affinity', () => {
  const signingSecret = 's'.repeat(48);
  const canonicalRequestTarget = {
    method: 'GET',
    path: '/api/v1/media/41/content',
  };
  const canonicalSignatureTarget = {
    method: canonicalRequestTarget.method,
    resource: canonicalRequestTarget.path,
  };

  afterEach(() => jest.restoreAllMocks());

  it('starts signed-content accounting before the database boundary and settles unavailable once', async () => {
    const { config, prisma, storage } = createFixture('s3', 's3');
    const complete = jest.fn();
    const metrics = {
      beginSignedContentRequest: jest.fn(() => ({ complete })),
      recordSignedAccess: jest.fn(),
    };
    prisma.media.findUnique.mockRejectedValueOnce(
      new Error('synthetic database outage'),
    );
    const service = new MediaAccessService(
      prisma,
      config,
      storage,
      metrics as never,
    );

    await expect(
      service.readSignedObject(
        41,
        1,
        'synthetic-signature',
        canonicalRequestTarget,
      ),
    ).rejects.toThrow('synthetic database outage');

    expect(metrics.beginSignedContentRequest).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith('unavailable');
  });

  it('issues a grant bound to the canonical GET content resource', async () => {
    const { service } = createFixture('s3', 's3');
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

    const result = await service.createAccess({ id: 7, role: 'admin' }, 41);
    const url = new URL(result.data.url, 'https://app.example.test');
    const expiresAt = Number(url.searchParams.get('expires'));
    const signature = url.searchParams.get('signature') ?? '';

    expect(url.pathname).toBe(canonicalRequestTarget.path);
    expect(expiresAt).toBe(1_700_000_300);
    expect(
      verifyMediaAccessSignature(
        {
          mediaId: 41,
          expiresAt,
          checksum: 'a'.repeat(64),
          signature,
          secret: signingSecret,
          ...canonicalSignatureTarget,
        },
        1_700_000_000,
      ),
    ).toBe(true);
  });

  it('issues learner grants for 300 seconds regardless of the admin TTL', async () => {
    const { service } = createFixture('s3', 's3', {
      lessonExercises: [{ id: 5 }],
    });
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

    const result = await service.createAccess({ id: 8, role: 'learner' }, 41);
    const url = new URL(result.data.url, 'https://app.example.test');

    expect(Number(url.searchParams.get('expires'))).toBe(
      1_700_000_000 + LEARNER_MEDIA_ACCESS_TTL_SECONDS,
    );
    expect(LEARNER_MEDIA_ACCESS_TTL_SECONDS).toBe(300);
    expect(result.data.expiresAt).toBe(
      new Date((1_700_000_000 + 300) * 1000).toISOString(),
    );
  });

  it('gates learner grants with the public attempt-route exercise predicate', async () => {
    const { prisma, service } = createFixture('s3', 's3', {
      lessonExercises: [{ id: 5 }],
    });

    await service.createAccess({ id: 8, role: 'learner' }, 41);

    const [args] = prisma.media.findUnique.mock.calls[0] as [
      { select: { lessonExercises: { where: unknown } } },
    ];
    expect(args.select.lessonExercises.where).toEqual({
      AND: [
        PUBLIC_LESSON_EXERCISE_WHERE,
        { lesson: { is: buildAnyLessonReadyWhere() } },
      ],
    });
  });

  it('refuses a learner grant when no public exercise uses the media', async () => {
    const { service } = createFixture('s3', 's3', { lessonExercises: [] });

    await expect(
      service.createAccess({ id: 8, role: 'learner' }, 41),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('grants learners the cover image of a ready lesson and images of its public words (Q350)', async () => {
    for (const overrides of [
      { lessonCoverImage: [{ id: 3 }] },
      { wordImage: [{ id: 9 }] },
    ]) {
      const { prisma, service } = createFixture('s3', 's3', overrides);
      await expect(
        service.createAccess({ id: 8, role: 'learner' }, 41),
      ).resolves.toMatchObject({ success: true });
      const [args] = prisma.media.findUnique.mock.calls[0] as [
        {
          select: {
            lessonCoverImage: { where: unknown };
            wordImage: { where: unknown };
          };
        },
      ];
      expect(args.select.lessonCoverImage.where).toEqual(
        buildAnyLessonReadyWhere(),
      );
      expect(args.select.wordImage.where).toEqual({
        status: 'published',
        deletedAt: null,
        lessonWords: { some: { lesson: { is: buildAnyLessonReadyWhere() } } },
      });
    }
  });

  it('grants learners the audio of a public Word, never an image through it (M2.13c2)', async () => {
    const audio = createFixture('s3', 's3', {
      type: 'audio',
      mimeType: 'audio/mpeg',
      wordAudio: [{ id: 5 }],
    });
    await expect(
      audio.service.createAccess({ id: 8, role: 'learner' }, 41),
    ).resolves.toMatchObject({ success: true });
    const [args] = audio.prisma.media.findUnique.mock.calls[0] as [
      { select: { wordAudio: { where: unknown } } },
    ];
    expect(args.select.wordAudio.where).toEqual({
      OR: [
        PUBLIC_WORD_WHERE,
        {
          status: 'published',
          deletedAt: null,
          lessonWords: { some: { lesson: { is: buildAnyLessonReadyWhere() } } },
        },
      ],
    });
    const image = createFixture('s3', 's3', { wordAudio: [{ id: 5 }] });
    await expect(
      image.service.createAccess({ id: 8, role: 'learner' }, 41),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  describe('key-text dialogue audio (M2.13d)', () => {
    const keyTextWhere = {
      status: 'published',
      deletedAt: null,
      NOT: {
        type: 'key_text',
        lesson: {
          is: {
            courseUnit: {
              is: { course: { is: { keyTextVisible: false } } },
            },
          },
        },
      },
      lesson: { is: buildAnyLessonReadyWhere() },
      // M2.13g (Q366): also the first text block of a paragraph in key_text.
      OR: [
        {
          content: { array_contains: [{ type: 'dialogue', audioMediaId: 41 }] },
        },
        {
          type: 'key_text',
          content: { array_contains: [{ type: 'text', audioMediaId: 41 }] },
        },
      ],
    };
    const audioFixture = () =>
      createFixture('s3', 's3', { type: 'audio', mimeType: 'audio/mpeg' });

    it('grants learners audio of a dialogue in a published topic of a ready lesson', async () => {
      const { prisma, service } = audioFixture();
      prisma.topic.findFirst.mockResolvedValueOnce({ id: 9 });
      await expect(
        service.createAccess({ id: 8, role: 'learner' }, 41),
      ).resolves.toMatchObject({ success: true });
      expect(prisma.topic.findFirst).toHaveBeenCalledWith({
        where: keyTextWhere,
        select: { id: true },
      });
    });

    it('grants learners audio of a paragraph text block only in a key_text topic (M2.13g)', async () => {
      const { prisma, service } = audioFixture();
      prisma.topic.findFirst.mockResolvedValueOnce({ id: 9 });
      await expect(
        service.createAccess({ id: 8, role: 'learner' }, 41),
      ).resolves.toMatchObject({ success: true });
      const [args] = prisma.topic.findFirst.mock.calls[0] as [
        { where: { OR: unknown[] } },
      ];
      expect(args.where.OR).toContainEqual({
        type: 'key_text',
        content: { array_contains: [{ type: 'text', audioMediaId: 41 }] },
      });
    });

    it('refuses when no published topic carries the audio (draft topic)', async () => {
      const { prisma, service } = audioFixture();
      await expect(
        service.createAccess({ id: 8, role: 'learner' }, 41),
      ).rejects.toBeInstanceOf(ForbiddenException);
      const [args] = prisma.topic.findFirst.mock.calls[0] as [
        { where: Record<string, unknown> },
      ];
      expect(args.where).toMatchObject({
        status: 'published',
        deletedAt: null,
      });
    });

    it('refuses when the topic lesson is not ready', async () => {
      const { prisma, service } = audioFixture();
      await expect(
        service.createAccess({ id: 8, role: 'learner' }, 41),
      ).rejects.toBeInstanceOf(ForbiddenException);
      const [args] = prisma.topic.findFirst.mock.calls[0] as [
        { where: Record<string, unknown> },
      ];
      expect(args.where.lesson).toEqual({ is: buildAnyLessonReadyWhere() });
    });

    it('never queries topics for an image, nor when another link already grants', async () => {
      const image = createFixture('s3', 's3');
      image.prisma.topic.findFirst.mockResolvedValue({ id: 9 });
      await expect(
        image.service.createAccess({ id: 8, role: 'learner' }, 41),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(image.prisma.topic.findFirst).not.toHaveBeenCalled();
      const word = createFixture('s3', 's3', {
        type: 'audio',
        mimeType: 'audio/mpeg',
        wordAudio: [{ id: 5 }],
      });
      await word.service.createAccess({ id: 8, role: 'learner' }, 41);
      expect(word.prisma.topic.findFirst).not.toHaveBeenCalled();
    });
  });

  it('does not let a lesson cover link grant non-image media to learners', async () => {
    const { service } = createFixture('s3', 's3', {
      type: 'audio',
      mimeType: 'audio/mpeg',
      lessonCoverImage: [{ id: 3 }],
    });
    await expect(
      service.createAccess({ id: 8, role: 'learner' }, 41),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('signs new grants with the current secret even when a previous secret is configured', async () => {
    const previousSecret = 'p'.repeat(48);
    const { service } = createFixture('s3', 's3', {}, previousSecret);
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

    const result = await service.createAccess({ id: 7, role: 'admin' }, 41);
    const url = new URL(result.data.url, 'https://app.example.test');
    const grant = {
      mediaId: 41,
      expiresAt: Number(url.searchParams.get('expires')),
      checksum: 'a'.repeat(64),
      signature: url.searchParams.get('signature') ?? '',
      ...canonicalSignatureTarget,
    };

    expect(
      verifyMediaAccessSignature(
        { ...grant, secret: signingSecret },
        1_700_000_000,
      ),
    ).toBe(true);
    expect(
      verifyMediaAccessSignature(
        { ...grant, secret: previousSecret },
        1_700_000_000,
      ),
    ).toBe(false);
  });

  it.each([
    ['serves', 'p'.repeat(48)],
    ['rejects', undefined],
  ])(
    '%s a grant signed with the previous secret when previous=%s',
    async (outcome, previousSigningSecret) => {
      const body = Buffer.from('png-body');
      const checksum = createHash('sha256').update(body).digest('hex');
      const { prisma, config, storage } = createFixture(
        's3',
        's3',
        { checksum, mimeType: 'image/png', size: body.length },
        previousSigningSecret,
      );
      storage.getPrivateObject.mockResolvedValueOnce({
        body,
        checksum,
        contentType: 'image/png',
        size: body.length,
      });
      const service = new MediaAccessService(prisma, config, storage);
      const expiresAt = Math.floor(Date.now() / 1000) + 60;
      const signature = createMediaAccessSignature({
        mediaId: 41,
        expiresAt,
        checksum,
        secret: 'p'.repeat(48),
        ...canonicalSignatureTarget,
      });

      const read = service.readSignedObject(
        41,
        expiresAt,
        signature,
        canonicalRequestTarget,
      );

      if (outcome === 'serves') {
        await expect(read).resolves.toEqual(expect.objectContaining({ body }));
      } else {
        await expect(read).rejects.toBeInstanceOf(ForbiddenException);
        expect(storage.getPrivateObject).not.toHaveBeenCalled();
      }
    },
  );

  it.each([
    ['memory-test', 's3'],
    ['s3', 'memory-test'],
    ['s3', 'unknown-provider'],
  ])(
    'rejects createAccess before issuing a grant when adapter=%s and row=%s',
    async (adapterProvider, rowProvider) => {
      const { prisma, service, storage } = createFixture(
        adapterProvider,
        rowProvider,
      );

      await expect(
        service.createAccess({ id: 7, role: 'admin' }, 41),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.media.findUnique).toHaveBeenCalledTimes(1);
      expect(storage.getPrivateObject).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['HEAD method', { method: 'HEAD', path: '/api/v1/media/41/content' }],
    ['trailing slash', { method: 'GET', path: '/api/v1/media/41/content/' }],
    ['mixed case', { method: 'GET', path: '/API/v1/media/41/content' }],
    ['duplicate slash', { method: 'GET', path: '/api/v1/media//41/content' }],
    [
      'path parameter',
      { method: 'GET', path: '/api/v1/media/41/content;download' },
    ],
    [
      'encoded separator',
      { method: 'GET', path: '/api/v1/media%2F41/content' },
    ],
  ])(
    'rejects a canonical GET signature reused with %s before object I/O',
    async (_, requestTarget) => {
      const { service, storage } = createFixture('s3', 's3');
      const expiresAt = Math.floor(Date.now() / 1000) + 60;
      const signature = createMediaAccessSignature({
        mediaId: 41,
        expiresAt,
        checksum: 'a'.repeat(64),
        secret: signingSecret,
        ...canonicalSignatureTarget,
      });

      await expect(
        service.readSignedObject(41, expiresAt, signature, requestTarget),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(storage.getPrivateObject).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['not_found', 'not_found'],
    ['malformed_response', 'malformed_response'],
    ['integrity_violation', 'integrity_error'],
  ] as const)(
    'records %s reads as integrity failure instead of provider outage',
    async (kind, storageOutcome) => {
      const { config, prisma, storage } = createFixture('s3', 's3');
      const metrics = createMetrics();
      storage.getPrivateObject.mockRejectedValueOnce(
        new ObjectStorageError(kind),
      );
      const service = new MediaAccessService(
        prisma,
        config,
        storage,
        metrics as never,
      );
      const expiresAt = Math.floor(Date.now() / 1000) + 60;
      const signature = createMediaAccessSignature({
        mediaId: 41,
        expiresAt,
        checksum: 'a'.repeat(64),
        secret: signingSecret,
        ...canonicalSignatureTarget,
      });

      await expect(
        service.readSignedObject(
          41,
          expiresAt,
          signature,
          canonicalRequestTarget,
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(metrics.recordStorage).toHaveBeenCalledWith(
        'get',
        storageOutcome,
        expect.any(Number),
      );
      expect(metrics.recordSignedAccess).toHaveBeenCalledWith(
        'integrity_error',
      );
      expect(metrics.recordReconciliation).toHaveBeenCalledWith('violation');
      expect(metrics.recordSignedAccess).not.toHaveBeenCalledWith(
        'unavailable',
      );
    },
  );

  it('keeps a real provider outage classified as unavailable', async () => {
    const { config, prisma, storage } = createFixture('s3', 's3');
    const metrics = createMetrics();
    storage.getPrivateObject.mockRejectedValueOnce(
      new ObjectStorageError('unavailable'),
    );
    const service = new MediaAccessService(
      prisma,
      config,
      storage,
      metrics as never,
    );
    const expiresAt = Math.floor(Date.now() / 1000) + 60;
    const signature = createMediaAccessSignature({
      mediaId: 41,
      expiresAt,
      checksum: 'a'.repeat(64),
      secret: signingSecret,
      ...canonicalSignatureTarget,
    });

    await expect(
      service.readSignedObject(
        41,
        expiresAt,
        signature,
        canonicalRequestTarget,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(metrics.recordStorage).toHaveBeenCalledWith(
      'get',
      'error',
      expect.any(Number),
    );
    expect(metrics.recordSignedAccess).toHaveBeenCalledWith('unavailable');
    expect(metrics.recordReconciliation).not.toHaveBeenCalled();
  });

  it('keeps an adapter-reported provider mismatch distinct from corruption', async () => {
    const { config, prisma, storage } = createFixture('s3', 's3');
    const metrics = createMetrics();
    storage.getPrivateObject.mockRejectedValueOnce(
      new ObjectStorageError('provider_mismatch'),
    );
    const service = new MediaAccessService(
      prisma,
      config,
      storage,
      metrics as never,
    );
    const expiresAt = Math.floor(Date.now() / 1000) + 60;
    const signature = createMediaAccessSignature({
      mediaId: 41,
      expiresAt,
      checksum: 'a'.repeat(64),
      secret: signingSecret,
      ...canonicalSignatureTarget,
    });

    await expect(
      service.readSignedObject(
        41,
        expiresAt,
        signature,
        canonicalRequestTarget,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(metrics.recordStorage).toHaveBeenCalledWith(
      'get',
      'provider_mismatch',
      expect.any(Number),
    );
    expect(metrics.recordSignedAccess).toHaveBeenCalledWith(
      'provider_mismatch',
    );
    expect(metrics.recordReconciliation).toHaveBeenCalledWith('violation');
  });

  it('classifies database/object MIME and size mismatch as integrity failure', async () => {
    const body = Buffer.from('different');
    const checksum = createHash('sha256').update(body).digest('hex');
    const { config, prisma, storage } = createFixture('s3', 's3', {
      checksum,
      mimeType: 'image/png',
      size: body.length - 1,
    });
    const metrics = createMetrics();
    storage.getPrivateObject.mockResolvedValueOnce({
      body,
      checksum,
      contentType: 'audio/mpeg',
      size: body.length,
    });
    const service = new MediaAccessService(
      prisma,
      config,
      storage,
      metrics as never,
    );
    const expiresAt = Math.floor(Date.now() / 1000) + 60;
    const signature = createMediaAccessSignature({
      mediaId: 41,
      expiresAt,
      checksum,
      secret: signingSecret,
      ...canonicalSignatureTarget,
    });

    await expect(
      service.readSignedObject(
        41,
        expiresAt,
        signature,
        canonicalRequestTarget,
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(metrics.recordSignedAccess).toHaveBeenCalledWith('integrity_error');
    expect(metrics.recordReconciliation).toHaveBeenCalledWith('violation');
  });

  it('does not misclassify a missing media row as a provider mismatch', async () => {
    const { config, prisma, storage } = createFixture('s3', 's3');
    prisma.media.findUnique.mockResolvedValueOnce(null);
    const metrics = {
      recordSignedAccess: jest.fn(),
      recordStorage: jest.fn(),
    };
    const service = new MediaAccessService(
      prisma,
      config,
      storage,
      metrics as never,
    );

    await expect(
      service.createAccess({ id: 7, role: 'admin' }, 404),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(metrics.recordSignedAccess).not.toHaveBeenCalledWith(
      'provider_mismatch',
    );
    expect(metrics.recordStorage).not.toHaveBeenCalledWith(
      'get',
      'provider_mismatch',
      0,
    );
  });

  it.each([
    ['memory-test', 's3'],
    ['s3', 'memory-test'],
    ['s3', 'unknown-provider'],
  ])(
    'rejects signed reads before storage I/O when adapter=%s and row=%s',
    async (adapterProvider, rowProvider) => {
      const { service, storage } = createFixture(adapterProvider, rowProvider);
      const expiresAt = Math.floor(Date.now() / 1000) + 60;
      const signature = createMediaAccessSignature({
        mediaId: 41,
        expiresAt,
        checksum: 'a'.repeat(64),
        secret: signingSecret,
        ...canonicalSignatureTarget,
      });

      await expect(
        service.readSignedObject(
          41,
          expiresAt,
          signature,
          canonicalRequestTarget,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(storage.getPrivateObject).not.toHaveBeenCalled();
    },
  );

  function createFixture(
    adapterProvider: string,
    rowProvider: string,
    rowOverrides: Partial<{
      checksum: string;
      mimeType: string;
      size: number;
      lessonExercises: { id: number }[];
      lessonCoverImage: { id: number }[];
      wordImage: { id: number }[];
      wordAudio: { id: number }[];
      type: string;
    }> = {},
    previousSigningSecret?: string,
  ) {
    const findUnique = jest.fn().mockResolvedValue({
      id: 41,
      checksum: 'a'.repeat(64),
      mimeType: 'image/png',
      size: 8,
      storageProvider: rowProvider,
      storageKey: 'media/2026/08/018f43cb-9e6c-7f4e-8d23-8e8a0f8d5a9b.png',
      type: 'image',
      processingStatus: 'ready',
      deletedAt: null,
      lessonExercises: [],
      lessonCoverImage: [],
      wordImage: [],
      wordAudio: [],
      ...rowOverrides,
    });
    const findFirst = jest.fn().mockResolvedValue(null);
    const prisma = {
      media: { findUnique },
      topic: { findFirst },
    } as unknown as PrismaService & {
      media: { findUnique: jest.Mock };
      topic: { findFirst: jest.Mock };
    };
    const config = {
      getOrThrow: jest.fn((key: string) => {
        if (key === 'media.signingSecret') return signingSecret;
        if (key === 'media.accessTtlSeconds') return 300;
        throw new Error(`Unexpected configuration key: ${key}`);
      }),
      get: jest.fn((key: string) => {
        if (key === 'media.signingSecretPrevious') return previousSigningSecret;
        throw new Error(`Unexpected configuration key: ${key}`);
      }),
    } as unknown as ConfigService;
    const storage = {
      provider: adapterProvider,
      putPrivateObject: jest.fn(),
      privateObjectExists: jest.fn(),
      getPrivateObject: jest.fn(),
      deletePrivateObject: jest.fn(),
    } as unknown as ObjectStoragePort & {
      getPrivateObject: jest.Mock;
    };
    return {
      config,
      prisma,
      service: new MediaAccessService(prisma, config, storage),
      storage,
    };
  }

  function createMetrics() {
    const complete = jest.fn();
    return {
      beginSignedContentRequest: jest.fn(() => ({ complete })),
      recordSignedAccess: jest.fn(),
      recordStorage: jest.fn(),
      recordReconciliation: jest.fn(),
      complete,
    };
  }
});

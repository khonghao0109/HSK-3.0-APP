/// <reference types="jest" />

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import sharp from 'sharp';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { createSafeValidationException } from '../src/common/validation/safe-validation-exception.factory';
import { MediaFileProcessor } from '../src/modules/cms/media-ingestion/media-file.processor';
import {
  convertHsk30Paper,
  renderExamAudio,
  renderExamImage,
  type Hsk30Paper,
} from '../src/modules/content-hsk1/hsk30-exam';
import {
  importExam,
  readLedger,
  type ExamFile,
} from '../src/modules/content-hsk1/import-exam';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDisposableTestDatabase } from './utils/assert-disposable-database';

/**
 * M4.6b/M4.6c — một đề HSK 3.0 tự viết (không đọc seeddata) đi qua converter → importer →
 * publish qua CMS → thi thử learner (A.9d) → chấm. Tranh webp do test tạo bằng sharp,
 * mp3 phần Nghe là bốn khung im lặng (Q387).
 */
describe('HSK 3.0 sample exam import (M4.6b, Q369/Q370) E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let apiBaseUrl: string;
  let adminToken: string;
  let root: string;
  let file: ExamFile;
  let testId: number;
  let audioId: number;
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const code = `N1${suffix.replace(/\D/gu, '').slice(-8)}`;
  const dataSourceCode = `M46B_E2E_${suffix.replace(/\D/gu, '')}`;
  const password = 'StrongPassword123!';

  /** MPEG-1 Layer III tự tạo; đuôi `suffix` giữ checksum khác nhau giữa các lần chạy. */
  const mp3 = Buffer.concat(
    Array.from({ length: 4 }, () => {
      const frame = Buffer.alloc(417);
      frame.set([0xff, 0xfb, 0x90, 0x64]);
      frame.write(suffix, 40);
      return frame;
    }),
  );

  const server = () => app.getHttpServer() as Parameters<typeof request>[0];
  const api = (method: 'get' | 'post' | 'put', path: string, token: string) =>
    request(server())
      [method](`/api/v1${path}`)
      .set('authorization', `Bearer ${token}`);

  const register = async (label: string) =>
    (
      await request(server())
        .post('/api/v1/auth/register')
        .send({
          email: `m46b-${label}-${suffix}@example.com`,
          password,
          name: `M46b ${label}`,
        })
        .expect(201)
    ).body.data as { user: { id: number }; accessToken: string };

  const choices = ['甲', '乙', '丙'].map((zh, i) => ({
    label: 'ABC'[i] ?? 'A',
    content: { zh, pinyin: 'x' },
  }));

  const paper = (): Hsk30Paper => ({
    title: 'HSK 3.0 Level 1 · Official sample test',
    paper_code: code,
    listening_audio: 'https://assets.example.test/hsk-exams/au/heard.mp3',
    groups: [
      {
        _id: 'g-listen',
        section: 'listening',
        part_number: 1,
        group_kind: 'standalone',
        context: { paragraphs: [], dialogues: [], pool: [] },
      },
      {
        _id: 'g-ask',
        section: 'listening',
        part_number: 2,
        group_kind: 'standalone',
        context: {
          paragraphs: [],
          dialogues: [{ zh: '男：听到的内容。', pinyin: 'nán' }],
          pool: [],
        },
      },
      {
        _id: 'g-pool',
        section: 'reading',
        part_number: 2,
        group_kind: 'pool_match_set',
        context: {
          paragraphs: [],
          dialogues: [],
          pool: ['A', 'B', 'C'].map((label, i) => ({
            label,
            image_url: `https://assets.example.test/hsk-exams/p${i}/img.webp`,
          })),
          pool_kind: 'image',
        },
      },
      {
        _id: 'g-blank',
        section: 'writing',
        part_number: 3,
        group_kind: 'standalone',
        context: { paragraphs: [], dialogues: [], pool: [] },
      },
    ],
    questions: [
      {
        group_id: 'g-listen',
        question_number: 1,
        section: 'listening',
        part_number: 1,
        archetype: 'single_choice',
        hsk_type: 'SC-01',
        stem: { zh: `男：看图${suffix}。`, pinyin: 'kàn tú' },
        options: ['A', 'B', 'C'].map((label, i) => ({
          label,
          image_url: `https://assets.example.test/hsk-exams/s${i}/img.webp`,
        })),
        expected_answer: 'B',
        answer_kind: 'letter',
        explanation: { vi: 'Tranh B.' },
      },
      {
        group_id: 'g-ask',
        question_number: 2,
        section: 'listening',
        part_number: 2,
        archetype: 'single_choice',
        hsk_type: 'SC-13',
        stem: { zh: '他听到什么？', pinyin: 'tā' },
        options: choices,
        expected_answer: 'C',
        answer_kind: 'letter',
        explanation: { vi: 'Chọn C.' },
      },
      // Bể 3 tranh cho 3 câu: không có phương án thừa (Q370).
      ...['猫', '狗', '鱼'].map((zh, i) => ({
        group_id: 'g-pool',
        question_number: 3 + i,
        section: 'reading',
        part_number: 2,
        archetype: 'pool_match',
        hsk_type: 'PM-02',
        stem: { zh: `这是${zh}${suffix}。`, pinyin: 'zhè shì' },
        options: [],
        expected_answer: 'ABC'[i] ?? 'A',
        answer_kind: 'letter',
        explanation: { vi: `Tranh ${'ABC'[i] ?? 'A'}.` },
      })),
      {
        group_id: 'g-blank',
        question_number: 6,
        section: 'writing',
        part_number: 3,
        archetype: 'text_exact',
        hsk_type: 'TE-02',
        stem: { zh: `我（）车坏了${suffix}。`, pinyin: 'wǒ （ ） chē' },
        target_pinyin: 'de',
        options: [],
        expected_answer: '的',
        answer_kind: 'text',
        explanation: { vi: 'Trợ từ sở hữu.' },
      },
    ],
  });

  const runImport = () =>
    importExam(
      { apiBaseUrl, adminToken, sleep: () => Promise.resolve() },
      {
        file,
        imagesDir: join(root, 'png'),
        ledgerPath: join(root, 'ledger.json'),
        dataSourceCode,
        levelCode: 'HSK1',
        dryRun: false,
      },
    );

  type CmsSection = {
    skill: string;
    title: string;
    audioId: number | null;
    groups: {
      title: string | null;
      instruction: string | null;
      audioId: number | null;
      imageId: number | null;
      questions: { questionId: number }[];
    }[];
  };
  const readTest = async (id: number) => {
    const response = await api(
      'get',
      `/admin/cms/tests/${String(id)}`,
      adminToken,
    ).expect(200);
    return (response.body.data.test ?? response.body.data) as {
      title: string;
      status: string;
      updatedAt: string;
      sections: CmsSection[];
    };
  };
  /** PUT cấu trúc từ cây hiện tại; `sectionAudio` trả `undefined` = bỏ khoá `audioId`. */
  const putStructure = async (
    sectionAudio: (section: CmsSection) => number | null | undefined,
  ) => {
    const current = await readTest(testId);
    return api(
      'put',
      `/admin/cms/tests/${String(testId)}/structure`,
      adminToken,
    ).send({
      expectedUpdatedAt: current.updatedAt,
      sections: current.sections.map((section) => {
        const audio = sectionAudio(section);
        return {
          skill: section.skill,
          title: section.title,
          ...(audio === undefined ? {} : { audioId: audio }),
          groups: section.groups.map((group) => ({
            title: group.title,
            instruction: group.instruction,
            audioId: group.audioId,
            imageId: group.imageId,
            questionIds: group.questions.map((q) => q.questionId),
          })),
        };
      }),
    });
  };
  const publish = async () =>
    api('post', `/admin/cms/tests/${String(testId)}/publish`, adminToken).send({
      expectedUpdatedAt: (await readTest(testId)).updatedAt,
    });
  const listeningAudio = async () =>
    (await readTest(testId)).sections[0]?.audioId;

  beforeAll(async () => {
    assertDisposableTestDatabase();
    // Jest không nạp được `music-metadata` (ESM) mà processor import, nên chỉ thay
    // bước parse mp3 như `textbook-audio-import.e2e-spec.ts`; parse thật được kiểm
    // bằng lượt chạy importer trên đề mẫu (M4.6c).
    const real = new MediaFileProcessor();
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(MediaFileProcessor)
      .useValue({
        process: async (input: {
          buffer: Buffer;
          declaredMimeType: string;
          filename: string;
        }) =>
          input.declaredMimeType === 'audio/mpeg' && input.buffer.equals(mp3)
            ? {
                buffer: input.buffer,
                mediaType: 'audio' as const,
                mimeType: 'audio/mpeg' as const,
                extension: 'mp3' as const,
                checksum: createHash('sha256')
                  .update(input.buffer)
                  .digest('hex'),
                duration: 1,
                width: null,
                height: null,
                metadata: {},
              }
            : real.process(input),
      })
      .compile();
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
    await app.init();
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address() as { port: number };
    apiBaseUrl = `http://127.0.0.1:${String(address.port)}/api/v1`;
    prisma = app.get(PrismaService);

    const admin = await register('admin');
    await prisma.user.update({
      where: { id: admin.user.id },
      data: { role: 'admin' },
    });
    adminToken = (
      await request(server())
        .post('/api/v1/auth/login')
        .send({ email: `m46b-admin-${suffix}@example.com`, password })
        .expect(201)
    ).body.data.accessToken as string;
    await prisma.mediaUploadRateLimit.deleteMany({
      where: { actorId: admin.user.id },
    });
    await prisma.level.upsert({
      where: { code: 'HSK1' },
      update: {},
      create: {
        name: 'HSK 1',
        code: 'HSK1',
        orderIndex: 1,
        minBand: 1,
        maxBand: 1,
        curriculumVersion: 'HSK_3_0',
        status: 'published',
      },
    });
    await prisma.dataSource.create({
      data: {
        code: dataSourceCode,
        name: `M4.6b e2e ${suffix}`,
        version: '1.0.0',
        license: 'test only',
        receivedAt: new Date(),
        importedAt: new Date(),
      },
    });

    root = mkdtempSync(join(tmpdir(), 'hsk-m46b-e2e-'));
    mkdirSync(join(root, 'assets', 'De01'), { recursive: true });
    mkdirSync(join(root, 'png'));
    for (const [i, r] of [30, 120, 220, 40, 130, 230].entries()) {
      const webp = await sharp({
        create: {
          width: 64,
          height: 48,
          channels: 3,
          background: { r, g: 90, b: 40 },
        },
      })
        .webp()
        .toBuffer();
      const name = i < 3 ? `p${i}` : `s${i - 3}`;
      writeFileSync(join(root, 'assets', 'De01', `${name}_img.webp`), webp);
    }
    writeFileSync(join(root, 'assets', 'De01', 'au_heard.mp3'), mp3);
    const converted = convertHsk30Paper(paper(), {
      level: 1,
      paperDir: 'De01',
    });
    expect(converted.skipped).toEqual([]);
    const images = [];
    for (const job of converted.images)
      images.push(await renderExamImage(job, root, join(root, 'png')));
    const audios = converted.audios.map((job) =>
      renderExamAudio(job, root, join(root, 'png')),
    );
    file = { ...converted.file, images, audios };
  });

  /**
   * E2E dùng chung một database; `question-authoring` đọc mọi câu HSK1, đếm câu
   * chưa archive của mọi cấp và so thứ tự mọi tag. Câu của suite này không xoá được
   * (đã có lượt thi), nên archive, chuyển sang HSK7_9 và gỡ tag để kết quả không
   * phụ thuộc suite nào chạy trước.
   */
  const leaveSharedScope = async () => {
    const ids = Object.values(
      readLedger(join(root, 'ledger.json')).questions,
    ).map((question) => question.id);
    const parking = await prisma.level.upsert({
      where: { code: 'HSK7_9' },
      update: {},
      create: {
        code: 'HSK7_9',
        name: `HSK 7-9 ${suffix}`,
        orderIndex: 7,
        minBand: 7,
        maxBand: 9,
        curriculumVersion: 'HSK_3_0',
        status: 'published',
        publishedAt: new Date(),
      },
    });
    await prisma.question.updateMany({
      where: { id: { in: ids } },
      data: {
        levelId: parking.id,
        status: 'archived',
        deletedAt: new Date(),
      },
    });
    const links = await prisma.questionTag.findMany({
      where: { questionId: { in: ids } },
      select: { tagId: true },
    });
    await prisma.questionTag.deleteMany({ where: { questionId: { in: ids } } });
    await prisma.tag.deleteMany({
      where: {
        id: { in: links.map((link) => link.tagId) },
        questions: { none: {} },
      },
    });
  };

  afterAll(async () => {
    try {
      await leaveSharedScope();
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('imports all three parts as drafts with the mp3 on listening, then re-imports without duplicates', async () => {
    const first = await runImport();
    expect(first.created).toEqual({ media: 3, questions: 6, tests: 1 });
    audioId = first.media[file.audios?.[0]?.key ?? ''] ?? 0;
    await expect(
      prisma.media.findUniqueOrThrow({
        where: { id: audioId },
        select: {
          type: true,
          mimeType: true,
          processingStatus: true,
          dataSource: { select: { code: true } },
        },
      }),
    ).resolves.toEqual({
      type: 'audio',
      mimeType: 'audio/mpeg',
      processingStatus: 'ready',
      dataSource: { code: dataSourceCode },
    });
    const keys = Object.keys(first.questions);
    const rows = await prisma.question.findMany({
      where: { id: { in: Object.values(first.questions) } },
      select: { status: true, type: true, skill: true },
    });
    expect(rows.map((r) => r.status)).toEqual(
      Array.from({ length: 6 }, () => 'draft'),
    );
    expect(rows.map((r) => `${r.skill}:${r.type}`).sort()).toEqual([
      'listening:mcq',
      'listening:mcq',
      'reading:mcq',
      'reading:mcq',
      'reading:mcq',
      'writing:fill_blank',
    ]);

    const second = await runImport();
    expect(second.created).toEqual({ media: 0, questions: 0, tests: 0 });
    expect(Object.keys(second.questions)).toEqual(keys);
    testId = readLedger(join(root, 'ledger.json')).tests[
      file.demoTests[0]?.sourceKey ?? ''
    ]?.id;
    const detail = await readTest(testId);
    expect(detail.title).toBe('HSK 3.0 · Đề mẫu 01');
    expect(detail.status).toBe('draft');
    expect(detail.sections.map((s) => [s.skill, s.audioId])).toEqual([
      ['listening', audioId],
      ['reading', null],
      ['writing', null],
    ]);
  });

  it('keeps the section audio when a PUT omits it and rejects a wrong one (Q387)', async () => {
    await putStructure(() => undefined).then((r) => expect(r.status).toBe(200));
    expect(await listeningAudio()).toBe(audioId);

    const image = Object.values(readLedger(join(root, 'ledger.json')).media)
      .map((m) => m.id)
      .find((id) => id !== audioId);
    const wrongType = await putStructure((s) =>
      s.skill === 'listening' ? image : undefined,
    );
    expect(wrongType.status).toBe(409);
    expect(wrongType.body.error).toMatchObject({
      code: 'MEDIA_NOT_USABLE',
      details: { field: 'sections[0].audioId', reason: 'wrong_type' },
    });

    const onReading = await putStructure((s) =>
      s.skill === 'reading' ? audioId : undefined,
    );
    expect(onReading.status).toBe(422);
    expect(onReading.body.error).toMatchObject({
      code: 'TEST_STRUCTURE_INVALID',
      details: { path: 'sections[1].audioId' },
    });

    const copy = await api(
      'post',
      `/admin/cms/tests/${String(testId)}/duplicate`,
      adminToken,
    ).expect(201);
    const copied = (copy.body.data.test ?? copy.body.data) as { id: number };
    expect((await readTest(copied.id)).sections[0]?.audioId).toBe(audioId);

    // Audio đã gắn bị archive: PUT không đụng audio vẫn lưu được, cổng xuất bản chặn.
    const archive = (deletedAt: Date | null) =>
      prisma.media.update({ where: { id: audioId }, data: { deletedAt } });
    await archive(new Date());
    expect((await putStructure(() => undefined)).status).toBe(200);
    expect((await publish()).body.error.details.reasons).toContainEqual({
      code: 'section_audio_not_ready',
      field: 'sections[0].audioId',
    });
    await archive(null);

    // onDelete: Restrict — media đang được đề dùng không xoá cứng được.
    await expect(
      prisma.media.delete({ where: { id: audioId } }),
    ).rejects.toThrow(/Foreign key constraint/u);
  });

  it('refuses to publish a listening test without its audio, then publishes with it', async () => {
    const ledger = readLedger(join(root, 'ledger.json'));
    for (const { id } of Object.values(ledger.questions)) {
      const detail = await api(
        'get',
        `/admin/cms/questions/${String(id)}`,
        adminToken,
      ).expect(200);
      const revisionId = (
        detail.body.data.revisions as { id: number }[] | undefined
      )?.[0]?.id;
      await api(
        'post',
        `/admin/cms/questions/${String(id)}/revisions/${String(revisionId)}/reviews`,
        adminToken,
      )
        .send({ decision: 'approved' })
        .expect(201);
      await api(
        'post',
        `/admin/cms/questions/${String(id)}/revisions/${String(revisionId)}/publish`,
        adminToken,
      ).expect(201);
    }
    await putStructure((s) =>
      s.skill === 'listening' ? null : undefined,
    ).then((r) => expect(r.status).toBe(200));
    const refused = await publish();
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({
      code: 'TEST_NOT_PUBLISHABLE',
      details: {
        reasons: [
          { code: 'section_audio_required', field: 'sections[0].audioId' },
        ],
      },
    });

    await putStructure((s) =>
      s.skill === 'listening' ? audioId : undefined,
    ).then((r) => expect(r.status).toBe(200));
    expect((await publish()).status).toBe(201);
  });

  it('serves the listening audio only through attempt grants and never restarts it on reload', async () => {
    const owner = await register('listener');
    const stranger = await register('stranger');
    const start = async () =>
      (
        await api(
          'post',
          `/exam/tests/${String(testId)}/attempts`,
          owner.accessToken,
        ).send({ idempotencyKey: randomUUID() })
      ).body.data as {
        id: number;
        startedAt: string;
        serverNow: string;
        sections: { skill: string; audio?: Record<string, unknown> }[];
      };
    const first = await start();
    expect(first.sections.map((s) => [s.skill, s.audio?.mediaId])).toEqual([
      ['listening', audioId],
      ['reading', undefined],
      ['writing', undefined],
    ]);
    expect(first.sections[0]?.audio).toEqual({
      mediaId: audioId,
      kind: 'audio',
      mimeType: 'audio/mpeg',
      durationMs: expect.any(Number),
    });
    const body = JSON.stringify(first);
    expect(body).not.toMatch(/看图|听到|storageKey|media\/\d{4}|signature/u);

    const grantsPath = `/exam/attempts/${String(first.id)}/media-grants`;
    const grants = (await api('get', grantsPath, owner.accessToken).expect(200))
      .body.data.grants as { mediaId: number; kind: string; url: string }[];
    const grant = grants.find((g) => g.mediaId === audioId);
    expect(grant?.kind).toBe('audio');
    const url = grant?.url ?? '';
    expect(url).toMatch(
      new RegExp(
        `^/api/v1/media/${String(audioId)}/content\\?expires=\\d+&signature=`,
        'u',
      ),
    );
    const content = await request(server())
      .get(url)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(content.headers['content-type']).toBe('audio/mpeg');
    expect(content.body).toEqual(mp3);
    await request(server())
      .get(`/api/v1/media/${String(audioId)}/content`)
      .expect(400);

    // Không có lượt thi của mình thì không lấy được audio bằng đường nào.
    await api('get', grantsPath, stranger.accessToken).expect(404);
    await request(server()).get(`/api/v1${grantsPath}`).expect(401);
    await api(
      'get',
      `/media/${String(audioId)}/access`,
      stranger.accessToken,
    ).expect(403);

    // Tải lại: cùng lượt, cùng mốc bắt đầu, đồng hồ server đã đi tiếp.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const reread = (
      await api(
        'get',
        `/exam/attempts/${String(first.id)}`,
        owner.accessToken,
      ).expect(200)
    ).body.data as typeof first;
    const restarted = await start();
    for (const again of [reread, restarted]) {
      expect(again.id).toBe(first.id);
      expect(again.startedAt).toBe(first.startedAt);
      expect(Date.parse(again.serverNow)).toBeGreaterThan(
        Date.parse(first.serverNow),
      );
      expect(again.sections[0]?.audio?.mediaId).toBe(audioId);
    }

    await api(
      'post',
      `/exam/attempts/${String(first.id)}/submit`,
      owner.accessToken,
    )
      .send({ idempotencyKey: randomUUID() })
      .expect(200);
    const review = (
      await api(
        'get',
        `/exam/attempts/${String(first.id)}/review`,
        owner.accessToken,
      ).expect(200)
    ).body.data.questions as { explanation: string }[];
    expect(review[1]?.explanation).toBe(
      'Lời thoại:\n男：听到的内容。 (nán)\n问：他听到什么？ (tā)\n\nChọn C.',
    );
  });

  it('scores all three parts out of 300', async () => {
    const learner = await register('learner');
    const answers = new Map(
      file.sections
        .flatMap((s) => s.parts.flatMap((p) => p.questions))
        .map((q) => [q.prompt, q]),
    );
    const take = async (wrong: number) => {
      const attempt = (
        await api(
          'post',
          `/exam/tests/${String(testId)}/attempts`,
          learner.accessToken,
        )
          .send({ idempotencyKey: randomUUID() })
          .expect(201)
      ).body.data as {
        id: number;
        sections: {
          skill: string;
          groups: {
            image: unknown;
            questions: {
              key: string;
              content: string;
              answers: { options?: { id: string }[] };
            }[];
          }[];
        }[];
      };
      expect(attempt.sections.map((s) => s.skill)).toEqual([
        'listening',
        'reading',
        'writing',
      ]);
      expect(attempt.sections[1]?.groups[0]?.image).not.toBeNull();
      const items = attempt.sections
        .flatMap((s) => s.groups.flatMap((g) => g.questions))
        .map((sq, index) => {
          const source = answers.get(sq.content);
          if (!source) throw new Error(`không khớp ${sq.key}`);
          const right = source.answer.optionId;
          const other = sq.answers.options?.find((o) => o.id !== right)?.id;
          return {
            questionKey: sq.key,
            isFlagged: false,
            expectedVersion: null,
            idempotencyKey: randomUUID(),
            answer:
              source.type === 'fill_blank'
                ? { text: index < wrong ? '错' : ' 的 ' }
                : { choice: index < wrong ? other : right },
          };
        });
      await api(
        'put',
        `/exam/attempts/${String(attempt.id)}/answers`,
        learner.accessToken,
      )
        .send({ items })
        .expect(200);
      await api(
        'post',
        `/exam/attempts/${String(attempt.id)}/submit`,
        learner.accessToken,
      )
        .send({ idempotencyKey: randomUUID() })
        .expect(200);
      return (
        await api(
          'get',
          `/exam/attempts/${String(attempt.id)}/result`,
          learner.accessToken,
        ).expect(200)
      ).body.data as {
        score: number;
        maxScore: number;
        passScore: number;
        passed: boolean;
        counts: { correctCount: number; incorrectCount: number };
      };
    };

    const perfect = await take(0);
    expect(perfect).toMatchObject({
      score: 300,
      maxScore: 300,
      passScore: 180,
      passed: true,
      counts: { correctCount: 6, incorrectCount: 0 },
    });
    const oneWrong = await take(1);
    expect(oneWrong.counts).toMatchObject({
      correctCount: 5,
      incorrectCount: 1,
    });
    expect(oneWrong.score).toBeLessThan(300);
  });
});

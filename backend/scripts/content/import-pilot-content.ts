import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  ApiClient,
  importPilotLesson,
  PilotImportError,
} from '../../src/modules/content-pilot/import-pilot-content';
import { publishLesson } from '../../src/modules/content-pilot/import-textbook-grade';

/**
 * CLI nạp nội dung pilot HSK1 — `docs/process/content-pipeline.md` §3.
 *
 *   npm run content:import:pilot -- --file backend/content/pilot/hsk1/lesson-01.json [--dry-run | --publish | --publish-parts]
 *
 * Biến môi trường (lấy từ environment của tiến trình, **không** đọc `.env`):
 * - `API_BASE_URL`: ví dụ `http://127.0.0.1:3000/api/v1`.
 * - `ADMIN_TOKEN`: bearer token của tài khoản admin (§3).
 * - `DATABASE_URL`: Prisma cần để ghi `LessonWord` (Q179).
 *
 * Mặc định mọi bản ghi ở `draft` (Q177). Nội dung đã được PO duyệt (Q185, Q358, Q359) thì thêm `--publish`: duyệt và
 * xuất bản chủ đề, bài tập rồi bài; `--publish-parts` để bài giữ nháp. Với hai cờ này, bài đã bắt đầu xuất bản thì không
 * nạp lại (TL-217), chỉ xuất bản nốt. Không archive, không chạm Story. `--dry-run` chỉ đọc (validate + preflight + preview nếu lesson đã tồn tại).
 */

interface CliOptions {
  readonly filePath: string;
  readonly dryRun: boolean;
  readonly publish: 'none' | 'parts' | 'all';
}

function usage(): never {
  console.error(
    [
      'Cách dùng: npm run content:import:pilot -- --file <lesson-NN.json> [--dry-run | --publish | --publish-parts]',
      '',
      'Bắt buộc có API_BASE_URL, ADMIN_TOKEN và DATABASE_URL trong environment.',
    ].join('\n'),
  );
  process.exit(2);
}

function parseArgs(argv: readonly string[]): CliOptions {
  let filePath: string | null = null;
  let dryRun = false;
  let publish: CliOptions['publish'] = 'none';
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (argument === '--publish' || argument === '--publish-parts') {
      publish = argument === '--publish' ? 'all' : 'parts';
      continue;
    }
    if (argument === '--file') {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith('--')) usage();
      filePath = value;
      index += 1;
      continue;
    }
    usage();
  }
  if (filePath === null || (dryRun && publish !== 'none')) usage();
  return { filePath: resolve(process.cwd(), filePath), dryRun, publish };
}

function databaseTargetLabel(databaseUrl: string): string {
  try {
    const parsed = new URL(databaseUrl);
    const database = parsed.pathname.replace(/^\//u, '');
    return `${parsed.host}/${database}`;
  } catch {
    return '<DATABASE_URL không parse được>';
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const apiBaseUrl = process.env.API_BASE_URL;
  const adminToken = process.env.ADMIN_TOKEN;
  const databaseUrl = process.env.DATABASE_URL;
  if (!apiBaseUrl || !adminToken || !databaseUrl) {
    console.error(
      'Thiếu API_BASE_URL / ADMIN_TOKEN / DATABASE_URL trong environment (không đọc .env).',
    );
    usage();
  }

  console.log(`api=${apiBaseUrl}`);
  console.log(`database=${databaseTargetLabel(databaseUrl)}`);
  console.log(`file=${options.filePath}`);
  console.log(`dry-run=${options.dryRun ? 'yes' : 'no'}`);

  const prisma = new PrismaClient();
  try {
    const deps = {
      apiBaseUrl,
      adminToken,
      prisma,
      logger: (line: string) => console.log(line),
    };
    const { slug } = (
      JSON.parse(readFileSync(options.filePath, 'utf8')) as {
        lesson: { slug: string };
      }
    ).lesson;
    const started =
      options.publish === 'none'
        ? null
        : await prisma.lesson.findFirst({
            where: {
              slug,
              OR: [
                { status: { not: 'draft' } },
                { topics: { some: { status: { not: 'draft' } } } },
              ],
            },
            select: { id: true, status: true, deletedAt: true },
          });
    if (
      started &&
      (started.status === 'archived' || started.deletedAt !== null)
    )
      throw new PilotImportError(
        'lesson_not_publishable',
        `${slug} đã lưu trữ hoặc đã xoá; không tự mở lại`,
      );
    if (started?.status === 'published') {
      console.log(
        JSON.stringify({ lessonId: started.id, skippedPublished: 1 }),
      );
      return;
    }
    const result = started
      ? { lessonId: started.id }
      : await importPilotLesson(deps, {
          filePath: options.filePath,
          backendRoot: resolve(__dirname, '..', '..'),
          dryRun: options.dryRun,
        });
    if (options.publish === 'none' || result.lessonId === null) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    const published = await publishLesson(
      deps,
      new ApiClient(deps, deps.logger),
      result.lessonId,
      options.publish === 'all',
    );
    console.log(
      JSON.stringify(
        {
          lessonId: result.lessonId,
          status: published.status,
          publish: options.publish,
          blockedDraftWords: published.status === 'blocked_draft_words' ? 1 : 0,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  if (error instanceof PilotImportError) {
    console.error(`FAIL ${error.code}: ${error.message}`);
    if (error.details !== undefined) {
      console.error(JSON.stringify(error.details, null, 2));
    }
    process.exitCode = 1;
    return;
  }
  console.error(error);
  process.exitCode = 1;
});

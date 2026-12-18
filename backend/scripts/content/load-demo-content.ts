import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';

import { PrismaClient } from '@prisma/client';

import {
  buildLoadSteps,
  DemoLoadError,
  type LoadStep,
  runLoadSteps,
  skippedParts,
  stepFingerprint,
} from '../../src/modules/content-load/demo-load';
import { countDemoContent } from '../../src/modules/content-load/demo-counts';

/**
 * CONTENT-CLOSE: nạp toàn bộ dữ liệu demo bằng một lệnh, chạy lại được.
 *
 *   DATABASE_URL=... API_BASE_URL=... ADMIN_TOKEN=... npm run content:load:demo -- \
 *     --seeddata-root <seeddata> --work-dir <dir ngoài repo> [--only textbook,meanings] [--images-root <demo/images>] [--kokoro-root <thư mục mp3 Kokoro>] [--no-sample-exams] [--counts]
 *
 * Thứ tự: giáo trình HSK 2.0 cấp 1–6 (mỗi cấp: bài, audio từ vựng, audio bài khoá) → nghĩa HSK1–3 → khoá chủ đề HSK1
 * (25 bài, bài 25 giữ nháp; ảnh Bài 1; đề mock-01) → đề HSK 3.0 cấp 1–3 kèm phần Nghe → ngân hàng Đọc HSK1 → ngữ pháp
 * HSK1 → âm Hán Việt, lượng từ. Sổ `<work-dir>/load-ledger.json` giữ bước đã xong; bước lỗi dừng lệnh, bước còn thiếu
 * thì báo ở cuối (exit 1); chạy lại thì đi tiếp. `--counts` chỉ đếm.
 *
 * `--images-root`: thư mục có ảnh ghép của đề và `raw/` (ảnh bài). Thiếu thì bỏ qua ảnh Bài 1 và đề mock-01, báo ở cuối.
 *
 * `--kokoro-root`: thư mục có `kokoro-hsk1-words/` và `kokoro-mock-01-listening/` do `content:tts` sinh (Q536). Thiếu thì
 * từ HSK1 không có bản thu vẫn câm, 20 câu Nghe của mock-01 giữ nháp và không có đề 40 câu; báo ở cuối.
 *
 * `--no-sample-exams`: KHÔNG nạp 18 đề mẫu HSK 3.0 cấp 1–3 lấy từ seeddata; ngân hàng Đọc HSK1 tự soạn vẫn nạp. Dùng khi
 * dev muốn bỏ qua đề mẫu. Bản demo nạp cả đề mẫu (Q536, PO 17/12/2026), bản phát hành thật thì không: chưa có giấy phép.
 *
 * DB đích phải đã migrate và seed từ điển (`npm run seed:dictionary`). Audio và ảnh đi qua
 * media ingestion, giới hạn 5 file/phút/admin: `--only` cho phép nạp audio sau cùng. Token admin
 * phải sống đủ lâu (đặt `JWT_EXPIRES_IN` của backend đích); hết hạn thì lấy token mới và chạy lại.
 */
const backendRoot = resolve(__dirname, '../..');
const args = process.argv.slice(2);
const arg = (flag: string) => {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
};

const listed = (dir: string, pattern: RegExp) =>
  existsSync(join(backendRoot, dir))
    ? readdirSync(join(backendRoot, dir))
        .filter((name) => pattern.test(name))
        .sort()
        .map((name) => `${dir}/${name}`)
    : [];

/** Runs one script, keeps its log, returns the JSON object it printed last. */
function execute(step: LoadStep, logDir: string) {
  return new Promise<{ code: number; summary: unknown }>((done) => {
    const log = createWriteStream(
      join(logDir, `${step.key.replace(/[^\w.-]+/gu, '_')}.log`),
      { flags: 'a' },
    );
    const child = spawn(
      process.execPath,
      [
        '-r',
        'ts-node/register',
        `scripts/content/${step.script}`,
        ...step.args,
      ],
      { cwd: backendRoot, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let tail = '';
    child.stdout.on('data', (chunk: Buffer) => {
      log.write(chunk);
      tail = (tail + chunk.toString('utf8')).slice(-200_000);
    });
    child.stderr.on('data', (chunk: Buffer) => log.write(chunk));
    child.on('close', (code) => {
      log.end();
      let summary: unknown = null;
      const start = tail.lastIndexOf('\n{');
      try {
        summary = JSON.parse(tail.slice(start === -1 ? 0 : start)) as unknown;
      } catch {
        // Not every step prints JSON; the log has the rest.
      }
      done({ code: code ?? 1, summary });
    });
  });
}

async function main(): Promise<void> {
  const seeddataRoot = arg('--seeddata-root');
  const workDir = arg('--work-dir');
  const { DATABASE_URL, API_BASE_URL, ADMIN_TOKEN } = process.env;
  const countsOnly = args.includes('--counts');
  if (
    !DATABASE_URL ||
    (!countsOnly &&
      (!seeddataRoot || !workDir || !API_BASE_URL || !ADMIN_TOKEN))
  )
    throw new DemoLoadError(
      'usage',
      'Cần --seeddata-root, --work-dir và DATABASE_URL, API_BASE_URL, ADMIN_TOKEN (không đọc .env)',
    );
  const prisma = new PrismaClient();
  try {
    if (!countsOnly) {
      const out = resolve(workDir as string);
      const inside = relative(resolve(backendRoot, '..'), out);
      if (!inside.startsWith('..') && !isAbsolute(inside))
        throw new DemoLoadError('work_dir', '--work-dir phải nằm ngoài repo');
      if ((await prisma.wordLevel.count()) === 0)
        throw new DemoLoadError(
          'dictionary_missing',
          'DB chưa seed từ điển (npm run seed:dictionary)',
        );
      mkdirSync(join(out, 'logs'), { recursive: true });
      const database = new URL(DATABASE_URL);
      // oid đổi khi DB bị xoá và tạo lại cùng tên: sổ cũ giữ id của DB cũ nên phải bị từ chối.
      const [{ oid }] = await prisma.$queryRaw<{ oid: string }[]>`
        SELECT oid::text AS oid FROM pg_database WHERE datname = current_database()`;
      const imagesRoot = arg('--images-root');
      const kokoroRoot = arg('--kokoro-root');
      const options = {
        seeddataRoot: resolve(seeddataRoot as string),
        workDir: out,
        hasFile: existsSync,
        meaningBatches: [1, 2, 3].flatMap((level) =>
          listed(`content/hsk${level}/meanings`, /^batch-\d{2}\.json$/u),
        ),
        examBanks: listed('content/hsk1/exam', /^bank-[a-z]+-\d{2}\.json$/u),
        only: arg('--only')?.split(','),
        sampleExams: !args.includes('--no-sample-exams'),
        pilotLessons: listed('content/pilot/hsk1', /^lesson-\d{2}\.json$/u),
        imagesRoot: imagesRoot === undefined ? undefined : resolve(imagesRoot),
        kokoroRoot: kokoroRoot === undefined ? undefined : resolve(kokoroRoot),
      };
      const { failed, incomplete } = await runLoadSteps(
        buildLoadSteps(options),
        {
          ledgerPath: join(out, 'load-ledger.json'),
          environment: `${API_BASE_URL}|${database.host}${database.pathname}#${oid}`,
          fingerprint: (step) => stepFingerprint(step, backendRoot),
          execute: (step) => execute(step, join(out, 'logs')),
          log: (line) => console.log(line),
        },
      );
      for (const line of incomplete) console.log(`CÒN THIẾU ${line}`);
      for (const line of skippedParts(options)) console.log(`BỎ QUA ${line}`);
      if (failed !== null || incomplete.length > 0) process.exitCode = 1;
    }
    console.log(JSON.stringify(await countDemoContent(prisma), null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof DemoLoadError
      ? `FAIL ${error.code}: ${error.message}`
      : error,
  );
  process.exitCode = 1;
});

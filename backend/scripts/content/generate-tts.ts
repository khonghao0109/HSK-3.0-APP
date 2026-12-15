import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';

import {
  kokoroProvider,
  loadKokoro,
  PROVIDER_NAME,
  runTts,
  TtsError,
  type TtsManifest,
  type TtsProvider,
} from '../../src/modules/content-tts/tts-manifest';

/**
 * Sinh audio offline từ manifest bằng Kokoro v1.1-zh (Q508). Không gọi mạng; cần `ffmpeg`.
 *
 *   npm run content:tts -- --manifest content/hsk1/audio/kokoro-slice-01.json
 *     [--model-dir ~/hsk-models/kokoro-multi-lang-v1_1] [--dry-run | --draft]
 *     [--out ~/hsk-media/kokoro/<tên manifest>] [--checksums <file>]
 *
 * `--draft` sinh bản nghe thử từ manifest chưa duyệt. Hai lượt sinh không giống nhau từng byte (nhiễu
 * trong model), nên `checksums.json` nằm cạnh audio: chạy lại sau khi duyệt sẽ giữ đúng file đã nghe.
 */
function arg(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

async function main() {
  const args = process.argv.slice(2);
  const manifestPath = arg(args, '--manifest');
  if (manifestPath === undefined) {
    throw new TtsError('Thiếu --manifest <file>');
  }
  const dryRun = args.includes('--dry-run');
  const manifest = JSON.parse(
    readFileSync(manifestPath, 'utf8'),
  ) as TtsManifest;
  const draft = args.includes('--draft');
  const name = basename(manifestPath, '.json');
  const outputDir = resolve(
    arg(args, '--out') ?? join(homedir(), 'hsk-media/kokoro', name),
  );
  const checksumsPath = resolve(
    arg(args, '--checksums') ?? join(outputDir, 'checksums.json'),
  );
  // Chỉ nạp model (vài giây) khi thật sự có file phải sinh.
  let kokoro: Promise<TtsProvider> | undefined;
  const provider: TtsProvider = {
    name: PROVIDER_NAME,
    async synthesize(item) {
      kokoro ??= loadKokoro(
        arg(args, '--model-dir') ??
          join(homedir(), 'hsk-models/kokoro-multi-lang-v1_1'),
      ).then((engine) => kokoroProvider(engine));
      return (await kokoro).synthesize(item);
    },
  };
  console.log(
    `manifest=${manifestPath} out=${outputDir} dry-run=${dryRun ? 'yes' : 'no'} draft=${draft ? 'yes' : 'no'}`,
  );
  const result = await runTts(manifest, provider, {
    outputDir,
    checksumsPath,
    dryRun,
    draft,
    now: () => new Date(),
    log: (line) => console.log(line),
  });
  for (const reason of result.approvalErrors)
    console.log(`chưa duyệt: ${reason}`);
  console.log(
    `generated=${result.generated.length} skipped=${result.skipped.length} planned=${result.planned.length}`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? `FAIL: ${error.message}` : error);
  process.exitCode = 1;
});

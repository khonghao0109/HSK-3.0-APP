import type { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  Api,
  type AudioFiles,
  type ExamImportDeps,
} from '../content-hsk1/import-exam';
import { resolveWordIds } from '../content-pilot/import-pilot-content';
import {
  attach,
  ingestAudio,
  mediaSourceId,
  readLedger,
  shouldAttachAudio,
} from '../content-pilot/textbook-audio';
import {
  approvalErrors,
  type Checksums,
  itemInputSha256,
  type TtsManifest,
  TtsError,
  validateManifest,
} from './tts-manifest';

/**
 * Q536: file mp3 của một manifest Kokoro đã duyệt. Kokoro sinh mỗi lượt một bản khác byte, nên sổ
 * `<manifest>.checksums.json` trong repo giữ sha256 của đúng các file đã chấm; file khác hoặc sinh từ cách đọc cũ
 * thì từ chối trước khi nạp.
 */
export function readKokoroAudio(manifestPath: string, dir: string): AudioFiles {
  const read = (path: string): unknown =>
    JSON.parse(readFileSync(path, 'utf8'));
  const manifest = read(manifestPath) as TtsManifest;
  const errors = [...validateManifest(manifest), ...approvalErrors(manifest)];
  if (errors.length > 0) throw new TtsError(errors.join('; '));
  const checksums = read(
    manifestPath.replace(/\.json$/u, '.checksums.json'),
  ) as Checksums;
  const files: Record<string, { file: string; sha256: string }> = {};
  for (const item of manifest.items) {
    const known = checksums[item.sourceKey];
    if (known?.inputSha256 !== itemInputSha256(item))
      throw new TtsError(`${item.sourceKey}: sổ sha256 không khớp manifest`);
    const path = join(dir, known.file);
    if (!existsSync(path))
      throw new TtsError(`${item.sourceKey}: thiếu ${path}`);
    const digest = createHash('sha256')
      .update(readFileSync(path))
      .digest('hex');
    if (digest !== known.sha256)
      throw new TtsError(`${item.sourceKey}: ${known.file} khác sha256 đã ghi`);
    files[item.sourceKey] = { file: known.file, sha256: known.sha256 };
  }
  return { dir, dataSourceCode: manifest.dataSource.code, files };
}

/** Gắn audio cho `Word` chưa có audio; không bao giờ thay bản thu đã có. */
export async function importWordAudio(
  deps: ExamImportDeps & { readonly prisma: PrismaClient },
  options: {
    readonly audio: AudioFiles;
    /** `sourceKey` → từ của bài. */
    readonly words: ReadonlyMap<string, { hanzi: string; pinyin: string }>;
    readonly ledgerPath: string;
    readonly actorId: number;
  },
) {
  const { audio, ledgerPath } = options;
  const entries = Object.entries(audio.files).map(([sourceKey, file]) => {
    const word = options.words.get(sourceKey);
    if (word === undefined)
      throw new TtsError(`${sourceKey}: không có trong bài nào`);
    return { file, word };
  });
  const ids = await resolveWordIds(
    deps.prisma,
    entries.map(({ word }) => word),
  );
  const api = new Api(deps);
  const ledger = readLedger(ledgerPath, deps.apiBaseUrl);
  const sourceId = await mediaSourceId(api, audio.dataSourceCode);
  const summary = {
    words: entries.length,
    ingested: 0,
    attached: 0,
    skippedHasAudio: 0,
  };
  for (const [index, { file }] of entries.entries()) {
    const { wordId } = ids[index];
    const word = await deps.prisma.word.findUnique({
      where: { id: wordId },
      select: { audioId: true, deletedAt: true },
    });
    if (word === null || !shouldAttachAudio(word)) {
      summary.skippedHasAudio += 1;
      continue;
    }
    const { mediaId, uploaded } = await ingestAudio(
      api,
      sourceId,
      ledger,
      ledgerPath,
      readFileSync(join(audio.dir, file.file)),
      file.sha256,
      'hsk1-kokoro-audio',
    );
    if (uploaded) summary.ingested += 1;
    const attached = await attach(
      deps.prisma,
      wordId,
      mediaId,
      options.actorId,
      audio.dataSourceCode,
    );
    if (attached) summary.attached += 1;
    else summary.skippedHasAudio += 1;
  }
  return summary;
}

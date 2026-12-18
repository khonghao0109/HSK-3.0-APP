import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { importWordAudio, readKokoroAudio } from './kokoro-audio';
import {
  itemInputSha256,
  manifestContentSha256,
  type TtsItem,
  type TtsManifest,
} from './tts-manifest';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const items: TtsItem[] = [
  { sourceKey: 'hsk1:l01:w01', voice: 55, text: '楼', pinyinTone: 'lou2' },
  { sourceKey: 'hsk1:l01:w02', voice: 55, text: '山', pinyinTone: 'shan1' },
];
const manifest = (status: 'approved' | 'pending' = 'approved') => {
  const value: TtsManifest = {
    schemaVersion: 1,
    manifestId: 'words',
    provider: 'kokoro',
    language: 'zh-CN',
    dataSource: {
      code: 'KOKORO',
      name: 'n',
      version: '1',
      license: 'l',
      attribution: 'a',
    },
    review: {
      status,
      reviewer: 'PO',
      reviewedAt: '2026-12-17',
      contentSha256: null,
    },
    items,
  };
  value.review.contentSha256 = manifestContentSha256(value);
  return value;
};

let dir: string;
let path: string;
const write = (value: TtsManifest, patch: Record<string, object> = {}) => {
  writeFileSync(path, JSON.stringify(value));
  writeFileSync(
    path.replace('.json', '.checksums.json'),
    JSON.stringify(
      Object.fromEntries(
        items.map((item) => [
          item.sourceKey,
          {
            file: `${item.sourceKey.replace(/:/gu, '_')}.mp3`,
            sha256: sha(`ID3 ${item.text}`),
            inputSha256: itemInputSha256(item),
            ...patch[item.sourceKey],
          },
        ]),
      ),
    ),
  );
};
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'hsk-kokoro-'));
  path = join(dir, 'words.json');
  for (const item of items)
    writeFileSync(
      join(dir, `${item.sourceKey.replace(/:/gu, '_')}.mp3`),
      `ID3 ${item.text}`,
    );
  write(manifest());
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('readKokoroAudio (Q536)', () => {
  it('gives the file and sha256 of every item', () => {
    expect(readKokoroAudio(path, dir)).toEqual({
      dir,
      dataSourceCode: 'KOKORO',
      files: {
        'hsk1:l01:w01': { file: 'hsk1_l01_w01.mp3', sha256: sha('ID3 楼') },
        'hsk1:l01:w02': { file: 'hsk1_l01_w02.mp3', sha256: sha('ID3 山') },
      },
    });
  });

  it('refuses an unapproved manifest, a changed file, a file of an older reading and a missing file', () => {
    write(manifest('pending'));
    expect(() => readKokoroAudio(path, dir)).toThrow('chưa approved');
    write(manifest(), { 'hsk1:l01:w02': { inputSha256: 'cũ' } });
    expect(() => readKokoroAudio(path, dir)).toThrow('hsk1:l01:w02');
    write(manifest());
    writeFileSync(join(dir, 'hsk1_l01_w01.mp3'), 'ID3 sửa');
    expect(() => readKokoroAudio(path, dir)).toThrow('hsk1:l01:w01');
    rmSync(join(dir, 'hsk1_l01_w01.mp3'));
    expect(() => readKokoroAudio(path, dir)).toThrow('hsk1:l01:w01');
  });
});

describe('importWordAudio (Q536)', () => {
  /** Word rows of the database: 楼 has a recording already. */
  const run = async (words: Record<number, number | null>) => {
    const uploads: string[] = [];
    const audits: unknown[] = [];
    const tx = {
      $queryRaw: (_: unknown, id: number) =>
        Promise.resolve([{ audioId: words[id], deletedAt: null }]),
      word: {
        update: ({
          where,
          data,
        }: {
          where: { id: number };
          data: { audioId: number };
        }) => {
          words[where.id] = data.audioId;
          return Promise.resolve({});
        },
      },
      auditLog: {
        create: ({ data }: { data: { afterSummary: unknown } }) => {
          audits.push(data.afterSummary);
          return Promise.resolve({});
        },
      },
    };
    const prisma = {
      $transaction: (work: (client: typeof tx) => unknown) => work(tx),
      word: {
        findMany: () =>
          Promise.resolve([
            { id: 1, hanzi: '楼', pinyin: 'lou', pinyinTone: 'lou2' },
            { id: 2, hanzi: '山', pinyin: 'shan', pinyinTone: 'shan1' },
          ]),
        findUnique: ({ where }: { where: { id: number } }) =>
          Promise.resolve({ audioId: words[where.id], deletedAt: null }),
      },
    };
    const fetchImpl = (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') uploads.push(url);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data: url.includes('data-sources')
              ? [{ id: 8, code: 'KOKORO' }]
              : { media: { id: 70 } },
          }),
        ),
      );
    };
    const summary = await importWordAudio(
      {
        apiBaseUrl: 'http://api.test',
        adminToken: 't',
        fetchImpl: fetchImpl as typeof fetch,
        prisma: prisma as never,
      },
      {
        audio: readKokoroAudio(path, dir),
        words: new Map([
          ['hsk1:l01:w01', { hanzi: '楼', pinyin: 'lóu' }],
          ['hsk1:l01:w02', { hanzi: '山', pinyin: 'shān' }],
        ]),
        ledgerPath: join(dir, 'ledger.json'),
        actorId: 3,
      },
    );
    return { summary, uploads, audits };
  };

  it('attaches only to words without a recording, and does nothing on a second run', async () => {
    const words = { 1: 5, 2: null };
    const first = await run(words);
    expect(first.summary).toEqual({
      words: 2,
      ingested: 1,
      attached: 1,
      skippedHasAudio: 1,
    });
    expect(words).toEqual({ 1: 5, 2: 70 });
    expect(first.uploads).toEqual([
      'http://api.test/admin/cms/media/ingestions?dataSourceId=8',
    ]);
    expect(first.audits).toEqual([
      { wordId: 2, audioId: 70, dataSource: 'KOKORO' },
    ]);
    const second = await run(words);
    expect(second.uploads).toEqual([]);
    expect(second.summary).toMatchObject({ attached: 0, skippedHasAudio: 2 });
  });
});

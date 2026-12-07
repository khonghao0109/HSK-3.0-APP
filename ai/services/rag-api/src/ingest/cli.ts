import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Client } from 'pg';

import {
  type AppConfig,
  ConfigError,
  embeddingModelName,
  loadConfig,
} from '../config/env';
import { errorCode } from '../database/migrate';
import type { ChatProvider } from '../provider/chat-provider';
import { createProvider } from '../provider/create-provider';
import { IngestError } from './export-row';
import { ingestExport } from './ingest';

/** EX_TEMPFAIL: a rate limit or the daily quota; the same command continues later. */
export const EXIT_PROVIDER_LIMIT = 75;
export const EXIT_PROVIDER_ERROR = 76;

const USAGE =
  'Usage: npm run ingest -- --file <export.jsonl> [--confirm-shrink] [--embeds-per-minute N] [--max-chunk-chars N]';

function readArguments(argv: readonly string[]) {
  let values;
  try {
    ({ values } = parseArgs({
      args: [...argv],
      strict: true,
      allowPositionals: false,
      options: {
        file: { type: 'string' },
        'confirm-shrink': { type: 'boolean' },
        'embeds-per-minute': { type: 'string' },
        'max-chunk-chars': { type: 'string' },
      },
    }));
  } catch {
    throw new IngestError(USAGE);
  }
  const count = (text: string | undefined): number | undefined => {
    if (text === undefined) return undefined;
    if (!/^\d{1,9}$/.test(text)) throw new IngestError(USAGE);
    return Number(text);
  };
  if (!values.file) throw new IngestError(USAGE);
  return {
    file: values.file,
    confirmShrink: values['confirm-shrink'] ?? false,
    embedsPerMinute: count(values['embeds-per-minute']),
    maxChunkChars: count(values['max-chunk-chars']),
  };
}

function readExport(path: string): string {
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch {
    throw new IngestError('Cannot read the export file');
  }
  try {
    // readFileSync(path, 'utf8') would replace bad bytes silently.
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new IngestError('The export file is not valid UTF-8');
  }
}

/**
 * `npm run ingest`: loads the backend export into rag_document and embeds it.
 * Prints counts only (sources, then chunks), never a row, the connection
 * string or a key. Returns the exit code.
 */
export async function runIngestCli(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  io: {
    out?: (line: string) => void;
    err?: (line: string) => void;
    sleep?: (ms: number) => Promise<unknown>;
    createProvider?: (config: AppConfig) => ChatProvider;
  } = {},
): Promise<number> {
  const out = io.out ?? console.log;
  const err = io.err ?? console.error;
  try {
    const args = readArguments(argv);
    const config = loadConfig(env);
    const content = readExport(args.file);
    const client = new Client({ connectionString: config.databaseUrl });
    // A connection that drops while idle must not crash with a raw stack: the
    // next query fails and is reported by the catch below.
    client.on('error', () => undefined);
    await client.connect();
    let result;
    try {
      result = await ingestExport(
        client,
        (io.createProvider ?? createProvider)(config),
        content,
        {
          embeddingModel: embeddingModelName(config),
          confirmShrink: args.confirmShrink,
          embedsPerMinute: args.embedsPerMinute,
          maxChunkChars: args.maxChunkChars,
          sleep: io.sleep,
        },
      );
    } finally {
      await client.end();
    }
    const { stoppedBy, ...counts } = result;
    out(
      Object.entries(counts)
        .map(([name, value]) => `${name}=${value}`)
        .join(' '),
    );
    if (stoppedBy === null) return 0;
    err(
      `Stopped by the provider (${stoppedBy}); run the same command again to continue`,
    );
    return stoppedBy === 'rate_limited' || stoppedBy === 'quota_exhausted'
      ? EXIT_PROVIDER_LIMIT
      : EXIT_PROVIDER_ERROR;
  } catch (error) {
    // Other errors (connection failures) can quote the connection string.
    err(
      error instanceof IngestError || error instanceof ConfigError
        ? error.message
        : `Ingest failed (${errorCode(error)})`,
    );
    return 1;
  }
}

import type { ClientBase } from 'pg';

import {
  type ChatProvider,
  ProviderError,
  type ProviderErrorCode,
} from '../provider/chat-provider';
import { chunkText } from './chunk';
import {
  type ExportRow,
  IngestError,
  parseExportFile,
  rowSha256,
} from './export-row';

/** Arbitrary constant: one ingest at a time per database. */
export const INGEST_LOCK = 7_400_002;
export const DEFAULT_MAX_CHUNK_CHARS = 2000;
export const DEFAULT_EMBEDS_PER_MINUTE = 60;

export type IngestOptions = {
  /** Stored in `embedding_model`; a chunk under another name is embedded again. */
  embeddingModel: string;
  maxChunkChars?: number;
  embedsPerMinute?: number;
  /** Accept a file with fewer than half of the stored sources. */
  confirmShrink?: boolean;
  sleep?: (ms: number) => Promise<unknown>;
};

/** Sources for the first four counts, chunks for `embedded` and `remaining`. */
export type IngestResult = {
  inserted: number;
  updated: number;
  unchanged: number;
  deleted: number;
  embedded: number;
  remaining: number;
  /** The provider error that ended the embedding early; `remaining` > 0 then. */
  stoppedBy: ProviderErrorCode | null;
};

const isPositiveInteger = (value: number): boolean =>
  Number.isInteger(value) && value > 0;

/**
 * Makes `rag_document` hold exactly the sources of `content` (the JSONL export
 * of the backend), then embeds every chunk that has no vector of the
 * configured model. The file is validated completely before anything is
 * written. Refusals and bad lines throw an IngestError and write nothing; a
 * provider error stops the embedding and is reported in the result, and the
 * next run continues from there.
 */
export async function ingestExport(
  client: ClientBase,
  provider: ChatProvider,
  content: string,
  options: IngestOptions,
): Promise<IngestResult> {
  const limit = options.maxChunkChars ?? DEFAULT_MAX_CHUNK_CHARS;
  const perMinute = options.embedsPerMinute ?? DEFAULT_EMBEDS_PER_MINUTE;
  if (!isPositiveInteger(limit) || limit < 2)
    throw new IngestError('The chunk limit must be an integer of at least 2');
  if (!isPositiveInteger(perMinute))
    throw new IngestError('Embeds per minute must be a positive integer');
  const rows = parseExportFile(content);
  if (rows.length === 0) throw new IngestError('The export has no rows');
  const sources = rows.map((row) => ({
    row,
    sha256: rowSha256(row),
    chunks: chunkText(row.text, limit),
  }));

  const lock = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_lock($1) AS locked',
    [INGEST_LOCK],
  );
  if (!lock.rows[0].locked) throw new IngestError('Another ingest is running');
  try {
    const counts = await replaceSources(client, sources, options);
    const embedding = await embedPending(client, provider, {
      model: options.embeddingModel,
      waitMs: 60_000 / perMinute,
      sleep:
        options.sleep ??
        ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    });
    return { ...counts, ...embedding };
  } finally {
    // Must not replace the error above when the connection is gone.
    await client
      .query('SELECT pg_advisory_unlock($1)', [INGEST_LOCK])
      .catch(() => undefined);
  }
}

type Source = { row: ExportRow; sha256: string; chunks: string[] };

/** One transaction: the table matches the file or nothing changed. */
async function replaceSources(
  client: ClientBase,
  sources: Source[],
  options: IngestOptions,
): Promise<
  Pick<IngestResult, 'inserted' | 'updated' | 'unchanged' | 'deleted'>
> {
  await client.query('BEGIN');
  try {
    const stored = new Map(
      (
        await client.query<{
          source_key: string;
          sha256: string;
          chunks: string[];
        }>(
          `SELECT source_key, min(content_sha256) AS sha256,
                  array_agg(content ORDER BY chunk_index) AS chunks
           FROM rag_document GROUP BY source_key`,
        )
      ).rows.map((row) => [row.source_key, row]),
    );
    if (
      stored.size > 0 &&
      sources.length < stored.size / 2 &&
      !options.confirmShrink
    )
      throw new IngestError(
        `The export has fewer than half of the ${stored.size} stored sources; pass --confirm-shrink to accept`,
      );

    const inFile = new Set(sources.map((source) => source.row.key));
    const removed = [...stored.keys()].filter((key) => !inFile.has(key));
    // New, changed, or chunked differently because the limit changed.
    const rewritten = sources.filter(({ row, sha256, chunks }) => {
      const old = stored.get(row.key);
      return (
        old?.sha256 !== sha256 ||
        old.chunks.length !== chunks.length ||
        old.chunks.some((chunk, index) => chunk !== chunks[index])
      );
    });
    const updated = rewritten.filter(({ row }) => stored.has(row.key)).length;

    await client.query(
      'DELETE FROM rag_document WHERE source_key = ANY($1::text[])',
      [[...removed, ...rewritten.map(({ row }) => row.key)]],
    );
    for (const { row, sha256, chunks } of rewritten)
      await client.query(
        `INSERT INTO rag_document
           (source_key, chunk_index, content, source_type, level, title,
            content_sha256, citation, app_path)
         SELECT $1, position - 1, chunk, $3, $4, $5, $6, $7::jsonb, $8
         FROM unnest($2::text[]) WITH ORDINALITY AS chunks(chunk, position)`,
        [
          row.key,
          chunks,
          row.type,
          row.level,
          row.title,
          sha256,
          JSON.stringify(row.citation),
          row.path,
        ],
      );
    await client.query('COMMIT');
    return {
      inserted: rewritten.length - updated,
      updated,
      unchanged: sources.length - rewritten.length,
      deleted: removed.length,
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

/**
 * One provider call and one statement per chunk, committed on its own: a stop
 * of the provider never discards a vector it already returned.
 */
async function embedPending(
  client: ClientBase,
  provider: ChatProvider,
  options: {
    model: string;
    waitMs: number;
    sleep: (ms: number) => Promise<unknown>;
  },
): Promise<Pick<IngestResult, 'embedded' | 'remaining' | 'stoppedBy'>> {
  const signal = new AbortController().signal;
  // A NULL model is a chunk without a vector (CHECK in migration 0001).
  const { rows } = await client.query<{
    id: string;
    title: string;
    content: string;
  }>(
    `SELECT id, title, content FROM rag_document
     WHERE embedding_model IS DISTINCT FROM $1 ORDER BY id`,
    [options.model],
  );
  let embedded = 0;
  let stoppedBy: ProviderErrorCode | null = null;
  for (const row of rows) {
    // Between calls only: the full interval, whatever the last call took, so
    // the real rate stays under the limit.
    if (embedded > 0) await options.sleep(options.waitMs);
    let vectors: number[][];
    try {
      vectors = await provider.embed(
        [{ title: row.title, text: row.content }],
        'document',
        signal,
      );
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      stoppedBy = error.code;
      break;
    }
    if (vectors.length !== 1)
      throw new Error(
        'The provider answered with a different number of vectors',
      );
    await client.query(
      `UPDATE rag_document
       SET embedding = $2::vector, embedding_model = $3, updated_at = now()
       WHERE id = $1`,
      [row.id, `[${vectors[0].join(',')}]`, options.model],
    );
    embedded += 1;
  }
  // The advisory lock keeps other ingests out, so nothing else became pending.
  return { embedded, remaining: rows.length - embedded, stoppedBy };
}

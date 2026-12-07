import type { Pool } from 'pg';

import type { ChatProvider } from '../provider/chat-provider';
import type { RetrieveRequest } from './retrieve-request';

export type RetrievalResult = {
  sourceKey: string;
  title: string;
  content: string;
  citation: unknown;
  appPath: string | null;
  /** 1 - cosine distance to the query: 1 is the same direction. */
  score: number;
};

/** A pool, or one client. */
export type Queryable = Pick<Pool, 'query'>;

/**
 * Embeds the query and returns the closest sources, best first. A source that
 * was split into chunks appears once, with its closest chunk. Rows below
 * `minScore` are dropped, so the list can be empty. Rows are compared only
 * when their vector comes from `embeddingModel`: a vector of another model
 * lives in another space (and a row without a vector has no model).
 *
 * No vector index, on purpose. Measured on 2026-12-07 with PostgreSQL 16.12 +
 * pgvector 0.8.1 (Docker on the development Mac), random 768-dimension unit
 * vectors, this query without filters, 20 runs after one warm-up:
 *    5,000 rows (25 MB):  median 26.7 ms, max 27.3 ms, sequential scan
 *   20,000 rows (100 MB): median 77.9 ms, max 128.4 ms, parallel sequential scan
 * With a level and a type filter: 6.7 ms and 27.2 ms. The limit agreed for an
 * index is a median over about 100 ms at 20,000 rows.
 * These numbers come from synthetic random vectors, not from real content, and
 * the row count of the real export has NOT been measured: no real content
 * database was available in M7.4b3. Whether the real corpus stays under
 * 20,000 chunks is therefore unknown; count the rows after the first real
 * ingest and measure again if there are more.
 * A third to a half of the time is the DISTINCT ON sort, which carries whole
 * rows and spills to disk; if this gets slow, sort ids and distances only and
 * fetch the rows afterwards, and only then consider an HNSW index (it cannot
 * serve the per-source DISTINCT ON as is).
 */
export async function retrieve(
  db: Queryable,
  provider: ChatProvider,
  request: RetrieveRequest,
  options: { embeddingModel: string; minScore: number },
  signal: AbortSignal,
): Promise<RetrievalResult[]> {
  const [vector] = await provider.embed([request.query], 'query', signal);
  const { rows } = await db.query<RetrievalResult>(
    `SELECT source_key AS "sourceKey", title, content, citation,
            app_path AS "appPath", score
     FROM (
       SELECT DISTINCT ON (source_key)
              source_key, title, content, citation, app_path,
              1 - (embedding <=> $1::vector) AS score
       FROM rag_document
       WHERE embedding_model = $2
         AND ($3::text[] IS NULL OR level = ANY($3))
         AND ($4::text[] IS NULL OR source_type = ANY($4))
       ORDER BY source_key, embedding <=> $1::vector
     ) AS best
     WHERE score >= $5
     ORDER BY score DESC, source_key
     LIMIT $6`,
    [
      `[${vector.join(',')}]`,
      options.embeddingModel,
      request.levels,
      request.types,
      options.minScore,
      request.topK,
    ],
  );
  return rows;
}

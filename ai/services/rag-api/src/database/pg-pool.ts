import type { PoolConfig } from 'pg';

import type { AppConfig } from '../config/env';

/** Injection token of the service's `pg` Pool (created lazily: no connection until a query). */
export const PG_POOL = Symbol('PG_POOL');

/**
 * Limits so that a database that does not answer cannot hold a request and its
 * connection for as long as the caller waits: `connectionTimeoutMillis` bounds
 * opening or checking out a connection, `statement_timeout` is enforced by a
 * server that still answers, and `query_timeout` is the client-side timer for
 * one that has gone silent.
 */
export const poolOptions = (config: AppConfig): PoolConfig => ({
  connectionString: config.databaseUrl,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 10_000,
  query_timeout: 12_000,
});

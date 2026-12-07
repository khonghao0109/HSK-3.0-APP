import { resolve } from 'node:path';

import { ConfigError, loadDatabaseUrl } from '../src/config/env';
import { migrate, MigrationError } from '../src/database/migrate';

/** `npm run build && npm run migrate`: applies migrations/ to AI_DATABASE_URL. */
async function main(): Promise<void> {
  const databaseUrl = loadDatabaseUrl(process.env);
  // dist/scripts/migrate.js -> the package root holds migrations/.
  const applied = await migrate(
    databaseUrl,
    resolve(__dirname, '../../migrations'),
  );
  console.log(
    applied.length > 0
      ? `Applied: ${applied.join(', ')}`
      : 'No migration to apply.',
  );
}

main().catch((error: unknown) => {
  // Other errors (connection failures) can quote the connection string.
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : 'unknown';
  console.error(
    error instanceof ConfigError || error instanceof MigrationError
      ? error.message
      : `Migration failed outside a migration file (${code})`,
  );
  process.exitCode = 1;
});

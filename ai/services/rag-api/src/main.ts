import 'reflect-metadata';

import { createApp } from './app';
import { ConfigError, loadConfig } from './config/env';

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  const app = await createApp(config);
  await app.listen(config.port, config.host);
}

main().catch((error: unknown) => {
  // A ConfigError message lists variable names only; anything else stays generic.
  console.error(
    error instanceof ConfigError ? error.message : 'rag-api failed to start',
  );
  process.exitCode = 1;
});

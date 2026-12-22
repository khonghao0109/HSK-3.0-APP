import { ConfigError, loadConfig } from '../src/config/env';
import { runVideoDraftEval } from '../src/eval/video-draft';
import { createProvider } from '../src/provider/create-provider';

/** `npm run eval:video-draft -- <url>…`: measures real drafts (README.md). */
async function main(): Promise<number> {
  try {
    return await runVideoDraftEval(
      process.argv.slice(2),
      createProvider(loadConfig(process.env)),
      (line) => process.stdout.write(`${line}\n`),
    );
  } catch (error) {
    // A ConfigError names variables only; any other message could carry more.
    process.stderr.write(
      `${error instanceof ConfigError ? error.message : 'eval-video-draft failed'}\n`,
    );
    return 1;
  }
}

void main().then((code) => {
  process.exitCode = code;
});

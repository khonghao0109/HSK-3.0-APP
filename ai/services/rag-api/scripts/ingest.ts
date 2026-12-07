import { runIngestCli } from '../src/ingest/cli';

/**
 * `npm run build && npm run ingest -- --file <export.jsonl>`: makes
 * rag_document match the backend export (ai/README.md) and embeds what is new.
 * Exit codes: 0 done, 75 stopped by a rate limit or the daily quota (run it
 * again later), 76 stopped by another provider error, 1 anything else.
 */
void runIngestCli(process.argv.slice(2), process.env).then((code) => {
  process.exitCode = code;
});

import { mergeEvalCli } from '../src/eval/cli';

/** `npm run eval:merge` (eval/README.md): a filled sheet into the report. */
process.exitCode = mergeEvalCli(process.argv.slice(2));

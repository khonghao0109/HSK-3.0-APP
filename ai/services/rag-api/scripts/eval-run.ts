import { runEvalCli } from '../src/eval/cli';

/** `npm run eval:run` (eval/README.md): the evaluation set through the real path. */
void runEvalCli(process.argv.slice(2), process.env).then((code) => {
  process.exitCode = code;
});

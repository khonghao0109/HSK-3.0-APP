import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { EMBEDDING_DIMENSIONS } from '../config/env';
import { gradeTurn, type Question } from './grade';
import { startProxy } from './proxy';
import {
  applySheet,
  buildReport,
  buildSheet,
  type ReportMeta,
  type SheetRow,
} from './report';
import { type Fixture, readResults, runEvaluation } from './run';

const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(path, 'utf8')) as T;
/** dist/src/eval/cli.js and src/eval/cli.ts are both three levels below eval/. */
const QUESTIONS = resolve(__dirname, '../../eval/questions.json');
const QUESTIONS_DIST = resolve(__dirname, '../../../eval/questions.json');
const defaultQuestions = () =>
  existsSync(QUESTIONS) ? QUESTIONS : QUESTIONS_DIST;

type Paths = {
  out: string;
  questions: string;
  fixture: string;
  sheet?: string;
};

/**
 * Grades results.jsonl of the run directory `out` and writes report.md and
 * report.json. Without `sheet` it also writes sheet.json, the cells a person
 * has to fill in; with `sheet` (a filled copy) those cells are merged.
 */
export function writeReport({ out, questions, fixture, sheet }: Paths): void {
  const { expected, unresolved } = readJson<Fixture>(fixture);
  const turns = new Map(
    readResults(join(out, 'results.jsonl')).map((turn) => [turn.id, turn]),
  );
  const graded = readJson<{ questions: Question[] }>(questions).questions.map(
    (question) => {
      const turn = turns.get(question.id) ?? null;
      return {
        question,
        turn,
        verdicts: turn
          ? gradeTurn(question, turn, expected[question.id] ?? [])
          : {},
      };
    },
  );
  const merged = sheet
    ? applySheet(graded, readJson<SheetRow[]>(sheet))
    : graded;
  const { json, markdown } = buildReport(
    readJson<ReportMeta>(join(out, 'meta.json')),
    merged,
    unresolved,
  );
  writeFileSync(join(out, 'report.json'), `${JSON.stringify(json, null, 2)}\n`);
  writeFileSync(join(out, 'report.md'), markdown);
  if (!sheet)
    writeFileSync(
      join(out, 'sheet.json'),
      `${JSON.stringify(buildSheet(graded), null, 2)}\n`,
    );
}

type Io = { out: (line: string) => void; err: (line: string) => void };
const io: Io = { out: console.log, err: console.error };

/** `npm run eval:merge -- --out <dir> --fixture <fixture.json> --sheet <filled.json>`. */
export function mergeEvalCli(
  argv: readonly string[],
  { out, err }: Io = io,
): number {
  try {
    const { values } = parseArgs({
      args: [...argv],
      strict: true,
      options: {
        out: { type: 'string' },
        questions: { type: 'string' },
        fixture: { type: 'string' },
        sheet: { type: 'string' },
      },
    });
    if (!values.out || !values.fixture || !values.sheet)
      throw new Error(
        'Usage: eval:merge -- --out <dir> --fixture <fixture.json> --sheet <filled sheet.json>',
      );
    writeReport({
      out: values.out,
      questions: values.questions ?? defaultQuestions(),
      fixture: values.fixture,
      sheet: values.sheet,
    });
    out(`written: ${join(values.out, 'report.md')}`);
    return 0;
  } catch (error) {
    err(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

/**
 * `npm run eval:run -- --out <dir> --fixture <fixture.json> --backend-url <…/api/v1>
 * --rag-url <rag-api> --proxy-port <n> --rag-log <file> [--turns-per-minute 6]`
 * (eval/run.sh starts the two services and calls this). Runs the questions
 * without a result, then writes the report of what the directory holds.
 * Exit codes: 0 every question has a result, 75 a limit stopped the run (the
 * same command continues it), 1 anything else.
 */
export async function runEvalCli(
  argv: readonly string[],
  env: Record<string, string | undefined>,
): Promise<number> {
  const { values } = parseArgs({
    args: [...argv],
    strict: true,
    options: {
      out: { type: 'string' },
      questions: { type: 'string' },
      fixture: { type: 'string' },
      'backend-url': { type: 'string' },
      'rag-url': { type: 'string' },
      'proxy-port': { type: 'string' },
      'rag-log': { type: 'string' },
      'turns-per-minute': { type: 'string', default: '6' },
    },
  });
  const { out, fixture } = values;
  const pace = Number(values['turns-per-minute']);
  const password = env.EVAL_ACCOUNT_PASSWORD;
  const ragSecret = env.AI_RAG_SHARED_SECRET;
  if (
    !out ||
    !fixture ||
    !values['backend-url'] ||
    !values['rag-url'] ||
    !values['rag-log'] ||
    !password ||
    !ragSecret ||
    !(pace > 0)
  ) {
    console.error(
      'Usage: see eval/README.md; EVAL_ACCOUNT_PASSWORD and AI_RAG_SHARED_SECRET come from the environment',
    );
    return 1;
  }
  // The services of run.sh are local, also with a real model behind rag-api.
  const local = (url: string) =>
    URL.canParse(url) &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname);
  if (!local(values['backend-url']) || !local(values['rag-url'])) {
    console.error(
      '--backend-url and --rag-url must be on 127.0.0.1, localhost or [::1]',
    );
    return 1;
  }
  const questions = values.questions ?? defaultQuestions();
  const metaFile = join(out, 'meta.json');
  // Written once: a resumed run keeps the date and the models of its start.
  if (!existsSync(metaFile)) {
    const provider = env.AI_PROVIDER ?? 'fake';
    const meta: ReportMeta = {
      provider,
      chatModel: env.AI_CHAT_MODEL ?? provider,
      embeddingModel: env.AI_EMBEDDING_MODEL ?? provider,
      embeddingDimensions: EMBEDDING_DIMENSIONS,
      date: new Date().toISOString().slice(0, 10),
      ...(env.AI_CHAT_THINKING_LEVEL && {
        thinkingLevel: env.AI_CHAT_THINKING_LEVEL,
      }),
    };
    writeFileSync(metaFile, `${JSON.stringify(meta, null, 2)}\n`);
  }
  const proxy = await startProxy(
    values['rag-url'],
    Number(values['proxy-port'] ?? 0),
  );
  try {
    const { exitCode, message } = await runEvaluation({
      questions: readJson<{ questions: Question[] }>(questions).questions,
      fixture: readJson<Fixture>(fixture),
      resultsFile: join(out, 'results.jsonl'),
      backendUrl: values['backend-url'],
      ragUrl: proxy.url,
      ragSecret,
      password,
      turnsPerMinute: pace,
      exchanges: proxy.exchanges,
      ragLogFile: values['rag-log'],
    });
    writeReport({ out, questions, fixture });
    console.log(message);
    console.log(
      `report: ${join(out, 'report.md')}; sheet for a person: ${join(out, 'sheet.json')}`,
    );
    return exitCode;
  } catch (error) {
    // The message only: a failed request can carry a URL with credentials.
    console.error(
      `Evaluation failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    return 1;
  } finally {
    await proxy.close();
  }
}

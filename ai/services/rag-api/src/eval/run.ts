import { randomUUID } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';

import type { Question, TurnRecord } from './grade';

/** One call the recording proxy passed on to rag-api (proxy.ts). */
export type Exchange = { path: string; body: string; response: string };

/** What backend/scripts/ai-eval/prepare.ts wrote for this database. */
export type Fixture = {
  accounts: string[];
  /** The account (index) of every question that goes through the backend. */
  turns: Record<string, { account: number; context?: object }>;
  /** Citation keys of this database for the expected sources of a question. */
  expected: Record<string, string[]>;
  /** Questions with an expected source or exam question that was not found. */
  unresolved: { id: string }[];
};

/**
 * The lines of results.jsonl. A last line that a kill cut off is removed from
 * the file: that question has no result. Any other bad line is an error. A
 * whole last line without its newline gets one.
 */
export function readResults(file: string): TurnRecord[] {
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, 'utf8').split('\n');
  return lines.flatMap((line, index) => {
    if (!line) return [];
    try {
      const result = JSON.parse(line) as TurnRecord;
      // A whole last line without its newline: the next append starts a new one.
      if (index === lines.length - 1) appendFileSync(file, '\n');
      return [result];
    } catch {
      if (index < lines.length - 1)
        throw new Error(`${file}: line ${String(index + 1)} is not JSON`);
      writeFileSync(
        file,
        lines
          .slice(0, -1)
          .map((kept) => `${kept}\n`)
          .join(''),
      );
      return [];
    }
  });
}

type SseEvent = { event: string; data: Record<string, unknown> };

/** Events of a `text/event-stream` body as it arrives, one JSON `data:` line each. */
export class SseReader {
  private buffered = '';

  push(chunk: string): SseEvent[] {
    this.buffered += chunk;
    const blocks = this.buffered.split('\n\n');
    this.buffered = blocks.pop() ?? '';
    return blocks.flatMap((block) => {
      const lines = block.split('\n');
      const json = lines.find((line) => line.startsWith('data:'))?.slice(5);
      if (json === undefined) return [];
      const data = JSON.parse(json) as Record<string, unknown>;
      const named = lines.find((line) => line.startsWith('event:'))?.slice(6);
      return [{ event: named?.trim() ?? String(data.type), data }];
    });
  }
}

export type RunOptions = {
  questions: Question[];
  fixture: Fixture;
  /** The progress file: one line per question that has a result. */
  resultsFile: string;
  /** `http://host:port/api/v1` of the evaluation backend. */
  backendUrl: string;
  /** The recording proxy in front of rag-api; the backend calls it too. */
  ragUrl: string;
  ragSecret: string;
  password: string;
  turnsPerMinute: number;
  /** The proxy's record; emptied after every turn. */
  exchanges: Exchange[];
  /** Where rag-api's output goes: its per-turn log line is read from here. */
  ragLogFile: string;
  /** The two shapes of call the runner makes; the global `fetch` fits. */
  fetch?: (
    url: string,
    init: { method: string; headers: Record<string, string>; body: string },
  ) => Promise<Response>;
  sleep?: (ms: number) => Promise<unknown>;
  now?: () => number;
  log?: (line: string) => void;
};

/** EX_TEMPFAIL, as the ingest: a limit stopped the run; the same command resumes it. */
export const EXIT_RESUME_LATER = 75;

type Asked = Pick<
  TurnRecord,
  | 'status'
  | 'errorCode'
  | 'done'
  | 'answer'
  | 'citations'
  | 'outOfCurriculum'
  | 'refused'
  | 'actionIds'
  | 'firstTextMs'
>;
/** `error.details` of the envelope, or the `error` event. */
type Details = Record<string, unknown>;

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];

/** chat-spec §3.2 citation → its source key (§6.2). */
function keyOf(item: Record<string, unknown>): string {
  if (item.type === 'word') return `word:${String(item.wordId)}`;
  if (item.type === 'grammar') return `grammar:${String(item.code)}`;
  if (item.type === 'lesson') return `lesson:${String(item.lessonId)}`;
  return `topic:${String(item.lessonId)}:${String(item.topicId)}`;
}

/**
 * Runs the questions that have no result yet, in file order, one at a time
 * and never faster than `turnsPerMinute`. Stops without a result for the
 * current question when a limit says to come back later.
 */
export async function runEvaluation(
  options: RunOptions,
): Promise<{ exitCode: number; message: string }> {
  const { questions, fixture, resultsFile, exchanges } = options;
  const send = options.fetch ?? fetch;
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  const log = options.log ?? console.log;
  const done = new Set(readResults(resultsFile).map(({ id }) => id));
  const tokens = new Map<number, string>();

  const tokenOf = async (account: number): Promise<string> => {
    const cached = tokens.get(account);
    if (cached) return cached;
    const response = await send(`${options.backendUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: fixture.accounts[account],
        password: options.password,
      }),
    });
    if (!response.ok)
      throw new Error(
        `Login of account ${String(account)} failed (${String(response.status)})`,
      );
    const token = String(
      record(record(await response.json()).data).accessToken,
    );
    tokens.set(account, token);
    return token;
  };

  /** One POST and its stream, on either path. */
  const ask = async (
    url: string,
    headers: Record<string, string>,
    body: object,
    started: number,
  ): Promise<{ asked: Asked; details: Details }> => {
    const response = await send(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...headers,
      },
      body: JSON.stringify(body),
    });
    const asked: Asked = {
      status: response.status,
      errorCode: null,
      done: false,
      answer: '',
      citations: [],
      outOfCurriculum: null,
      refused: null,
      actionIds: null,
      firstTextMs: null,
    };
    let details: Details = {};
    if (!response.headers.get('content-type')?.includes('text/event-stream')) {
      const error = record(
        record(await response.json().catch(() => null)).error,
      );
      asked.errorCode =
        typeof error.code === 'string'
          ? error.code
          : `HTTP_${String(response.status)}`;
      return { asked, details: record(error.details) };
    }
    const reader = new SseReader();
    const decoder = new TextDecoder();
    try {
      for await (const chunk of response.body ?? []) {
        for (const { event, data } of reader.push(
          decoder.decode(chunk, { stream: true }),
        )) {
          if (event === 'delta') {
            asked.firstTextMs ??= now() - started;
            asked.answer += String(data.text);
          } else if (event === 'citations') {
            asked.citations = (Array.isArray(data.items) ? data.items : []).map(
              (item) => keyOf(record(item)),
            );
          } else if (event === 'done' || event === 'result') {
            asked.done = true;
            asked.refused = data.refused === true;
            if (event === 'done')
              asked.outOfCurriculum = data.outOfCurriculum === true;
            else {
              asked.citations = strings(data.sourceKeys);
              asked.actionIds = strings(data.actionIds);
            }
          } else if (event === 'error') {
            asked.errorCode = String(data.code);
            details = data;
          }
        }
      }
    } catch {
      asked.errorCode ??= 'STREAM_BROKEN';
    }
    if (!asked.done) asked.errorCode ??= 'STREAM_BROKEN';
    return { asked, details };
  };

  /** When to run again after this answer; `null`: it is a result to store. */
  const comeBack = (
    errorCode: string | null,
    details: Details,
  ): string | null => {
    const inMs = (ms: unknown) =>
      new Date(now() + (typeof ms === 'number' ? ms : 60_000)).toISOString();
    if (errorCode === 'AI_DISABLED' || errorCode === 'misconfigured')
      return 'the operator has switched the chat back on';
    if (errorCode === 'AI_DAILY_QUOTA_EXCEEDED')
      return String(details.resetsAt);
    if (errorCode === 'quota_exhausted')
      return "the provider's daily quota has reset (midnight Pacific time)";
    if (errorCode === 'rate_limited') return inMs(details.retryAfterMs);
    // Still limited after the two waits of the loop below.
    if (errorCode === 'AI_RATE_LIMITED') return inMs(undefined);
    if (errorCode !== 'AI_PROVIDER_BUSY') return null;
    if (typeof details.retryAt === 'string') return details.retryAt;
    return typeof details.retryAfterSeconds === 'number'
      ? inMs(details.retryAfterSeconds * 1000)
      : null;
  };

  /** rag-api's log line of a turn; it is written just before the stream ends. */
  const logLineOf = async (turnId: string): Promise<TurnRecord['log']> => {
    for (let tries = 0; tries < 20; tries += 1) {
      const line = readFileSync(options.ragLogFile, 'utf8')
        .split('\n')
        .find((text) => text.includes(`turnId=${turnId} `));
      const field = (name: string) =>
        new RegExp(` ${name}=(\\S+)`).exec(line ?? '')?.[1];
      const block = field('block');
      if (line !== undefined)
        return block === 'valid' || block === 'invalid' || block === 'missing'
          ? {
              block,
              droppedSources: Number(field('droppedSources')),
              droppedActions: Number(field('droppedActions')),
              promptVersion: field('prompt') ?? '',
            }
          : null;
      await sleep(100);
    }
    return null;
  };

  const gap = 60_000 / options.turnsPerMinute;
  let lastStart: number | null = null;
  for (const question of questions) {
    if (done.has(question.id)) continue;
    const turn = fixture.turns[question.id] as
      | Fixture['turns'][string]
      | undefined;
    const path = question.group === 'coach' ? 'rag' : 'backend';
    let asked: Asked = {
      status: 0,
      errorCode: 'NOT_PREPARED',
      done: false,
      answer: '',
      citations: [],
      outOfCurriculum: null,
      refused: null,
      actionIds: null,
      firstTextMs: null,
    };
    let started = now();
    exchanges.length = 0;
    // A backend question the preparation could not set up is not asked.
    if (path === 'rag' || turn !== undefined) {
      const account = turn?.account ?? 0;
      const summary = question.context?.summary;
      const context =
        turn?.context ??
        (question.context?.type === 'roleplay' ? question.context : undefined);
      let details: Details = {};
      for (let tries = 0; ; tries += 1) {
        if (lastStart !== null)
          await sleep(Math.max(0, gap - (now() - lastStart)));
        started = lastStart = now();
        exchanges.length = 0;
        ({ asked, details } =
          path === 'rag'
            ? await ask(
                `${options.ragUrl}/internal/v1/chat`,
                { 'x-internal-secret': options.ragSecret },
                {
                  turnId: randomUUID(),
                  mode: 'coach',
                  level: summary?.currentLevel,
                  message: question.question,
                  history: [],
                  summary,
                },
                started,
              )
            : await ask(
                `${options.backendUrl}/ai/chat`,
                { authorization: `Bearer ${await tokenOf(account)}` },
                {
                  clientEventId: randomUUID(),
                  message: question.question,
                  ...(context ? { context } : {}),
                },
                started,
              ));
        // An expired token: log in again, once.
        if (asked.status === 401 && tries === 0 && tokens.delete(account))
          continue;
        // The learner's own limit of three a minute: wait it out, twice at most.
        if (asked.errorCode !== 'AI_RATE_LIMITED' || tries >= 2) break;
        lastStart = null;
        await sleep(60_000);
      }
      if (
        [401, 403].includes(asked.status) ||
        ['AI_CHAT_NOT_AVAILABLE', 'AI_TUTOR_DISABLED'].includes(
          asked.errorCode ?? '',
        )
      )
        return {
          exitCode: 1,
          message: `Stopped at ${question.id}: ${String(asked.errorCode)} (HTTP ${String(asked.status)}) is a setup error, not an answer: check the chat flag, the AI access and the consent of the account (prepare.sh). Nothing was stored.`,
        };
      const when = comeBack(asked.errorCode, details);
      if (when !== null)
        return {
          exitCode: EXIT_RESUME_LATER,
          message: `Stopped at ${question.id}: ${String(asked.errorCode)}. Run the same command again after ${when}.`,
        };
    }
    const totalMs = now() - started;
    const exchange = exchanges.at(-1);
    const events = exchange ? new SseReader().push(exchange.response) : [];
    const result = events.find(({ event }) => event === 'result')?.data;
    const usage = record(result?.usage);
    const stored: TurnRecord = {
      id: question.id,
      path,
      ...asked,
      ragPayload: exchange?.body ?? null,
      rag: result
        ? {
            sourceKeys: strings(result.sourceKeys),
            attempts: Number(result.attempts),
            inputTokens: Number(usage.inputTokens),
            outputTokens: Number(usage.outputTokens),
          }
        : null,
      log: exchange
        ? await logLineOf(String(record(JSON.parse(exchange.body)).turnId))
        : null,
      totalMs,
      at: new Date(started).toISOString(),
    };
    appendFileSync(resultsFile, `${JSON.stringify(stored)}\n`);
    log(
      `${question.id} status=${String(stored.status)} done=${String(stored.done)} error=${stored.errorCode ?? '-'}`,
    );
  }
  return {
    exitCode: 0,
    message: `All ${String(questions.length)} questions have a result.`,
  };
}

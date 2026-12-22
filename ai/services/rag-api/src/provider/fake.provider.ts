import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { RESULT_SENTINEL } from '../chat/answer-block';
import { readDataBlock } from '../chat/prompt';
import { EMBEDDING_DIMENSIONS } from '../config/env';
import {
  type ChatChunk,
  type ChatInput,
  type ChatProvider,
  type EmbedText,
  ProviderError,
  type ProviderErrorCode,
  type VideoSubtitleDraft,
  type VideoSubtitleDraftLine,
  type WordMeaningDraft,
} from './chat-provider';
import type { WordMeaningInput } from './word-meanings';

/** One scripted answer; a field left out is what the default reply does. */
export type FakeTurn = {
  text?: string;
  /** The keys of the block, instead of every offered key. */
  sources?: string[];
  refused?: boolean;
  /** The ids of the block, instead of the first suggested action. */
  actions?: string[];
  /** `false`: the answer ends without the structured block. */
  block?: false;
  /** `chat` fails with this code before any text. */
  error?: ProviderErrorCode;
};

/** What a FakeProvider does; every field can be changed between two calls. */
export type FakeScript = {
  /** The whole reply, verbatim. Default: see `defaultReply`. */
  reply?: string | ((input: ChatInput) => string);
  /** The deltas of the reply, as given, instead of one per word of `reply`. */
  chunks?: string[];
  /** The final usage chunk. Default: character counts and one attempt. */
  usage?: { inputTokens: number; outputTokens: number; attempts: number };
  /** What the default reply does for a message, by its exact text. */
  turns?: Record<string, FakeTurn>;
  /**
   * `turns` as a JSON file, read at each call when `turns` is unset (M7.4c6:
   * scripts the fake of another process; AI_FAKE_SCRIPT_FILE of env.ts).
   */
  turnsFile?: string;
  /** The lines of `draftVideoSubtitles`. Default: SAMPLE_DRAFT. */
  draft?: VideoSubtitleDraftLine[];
  /** `chat`, `embed` and `draftVideoSubtitles` all fail with this code. */
  error?: ProviderErrorCode;
  /** `chat` yields `afterDeltas` deltas, then fails with `code`. */
  chatError?: { code: ProviderErrorCode; afterDeltas: number };
  /** `embed` answers `afterCalls` times, then always fails with `code`. */
  embedFailure?: { afterCalls: number; code: ProviderErrorCode };
};

const SAMPLE_DRAFT: VideoSubtitleDraftLine[] = [
  {
    startMs: 1000,
    endMs: 3000,
    hanzi: '你好！',
    pinyin: 'nǐ hǎo!',
    meaningVi: 'Xin chào!',
  },
  {
    startMs: 3000,
    endMs: 6000,
    hanzi: '我想喝茶。',
    pinyin: 'wǒ xiǎng hē chá.',
    meaningVi: 'Tôi muốn uống trà.',
  },
];

/**
 * Deterministic stand-in for tests and for running the stack without a key
 * (Q389: the second adapter is a fake). It never touches the network.
 */
export class FakeProvider implements ChatProvider {
  /** `embed` calls answered so far. */
  embedCalls = 0;
  /**
   * The 50 most recent inputs `chat` was called with, oldest first: the fake
   * also runs the whole stack without a key, where nothing empties the list.
   */
  readonly chatInputs: ChatInput[] = [];

  /** The words of each `draftWordMeanings` call. */
  readonly meaningRequests: WordMeaningInput[][] = [];

  /** The links `draftVideoSubtitles` was called with. */
  readonly draftUrls: string[] = [];

  constructor(public script: FakeScript = {}) {}

  async draftVideoSubtitles(
    youtubeUrl: string,
    signal: AbortSignal,
  ): Promise<VideoSubtitleDraft> {
    await Promise.resolve();
    signal.throwIfAborted();
    this.draftUrls.push(youtubeUrl);
    if (this.script.error) throw new ProviderError(this.script.error, 1);
    return {
      lines: this.script.draft ?? SAMPLE_DRAFT,
      durationSeconds: 60,
      droppedLines: 0,
      attempts: 1,
      inputTokens: 0,
      outputTokens: 0,
    };
  }

  /** A meaning for every word: `nghĩa của <hanzi>`. */
  async draftWordMeanings(
    words: readonly WordMeaningInput[],
    signal: AbortSignal,
  ): Promise<WordMeaningDraft> {
    await Promise.resolve();
    signal.throwIfAborted();
    this.meaningRequests.push([...words]);
    if (this.script.error) throw new ProviderError(this.script.error, 1);
    return {
      items: words.map((word, index) => ({
        index,
        hanzi: word.hanzi,
        partOfSpeech: 'danh từ',
        meaningVi: `nghĩa của ${word.hanzi}`,
      })),
      dropped: 0,
      missing: 0,
      attempts: 1,
      inputTokens: 0,
      outputTokens: 0,
    };
  }

  async *chat(input: ChatInput, signal: AbortSignal): AsyncIterable<ChatChunk> {
    await Promise.resolve();
    if (this.chatInputs.push(input) > 50) this.chatInputs.shift();
    const { script } = this;
    if (script.error) throw new ProviderError(script.error, 1);
    const last = input.turns.at(-1)?.text ?? '';
    const reply =
      typeof script.reply === 'function'
        ? script.reply(input)
        : (script.reply ??
          defaultReply(last, script.turns ?? turnsOfFile(script.turnsFile)));
    const deltas = script.chunks ?? reply.match(/\S+\s*/g) ?? [];
    for (const [index, text] of deltas.entries()) {
      signal.throwIfAborted();
      if (script.chatError?.afterDeltas === index) break;
      yield { type: 'delta', text };
    }
    if (script.chatError) throw new ProviderError(script.chatError.code, 1);
    yield {
      type: 'usage',
      ...(script.usage ?? {
        inputTokens: input.system.length + last.length,
        outputTokens: reply.length,
        attempts: 1,
      }),
    };
  }

  async embed(
    texts: readonly EmbedText[],
    kind: 'query' | 'document',
    signal: AbortSignal,
  ): Promise<number[][]> {
    await Promise.resolve();
    signal.throwIfAborted();
    if (this.script.error) throw new ProviderError(this.script.error, 1);
    const { embedFailure } = this.script;
    if (embedFailure && this.embedCalls >= embedFailure.afterCalls)
      throw new ProviderError(embedFailure.code, 1);
    this.embedCalls += 1;
    return texts.map((input) => {
      const { title, text } =
        typeof input === 'string' ? { title: null, text: input } : input;
      // JSON keeps the three parts apart: where the title ends counts.
      // A query has no title, as in the real adapter.
      return unitVector(
        JSON.stringify([kind, kind === 'query' ? null : title, text]),
      );
    });
  }
}

/**
 * The unscripted answer, for a smoke test of the whole stack: the message
 * back, and a valid structured block (chat-spec §6.2) that cites every source
 * of the prompt and, on a coach turn, chooses the first suggested action.
 */
function defaultReply(last: string, turns: Record<string, FakeTurn>): string {
  const read = (name: string) => {
    try {
      return readDataBlock(last, name);
    } catch {
      return undefined;
    }
  };
  const message = read('message');
  const sources = read('sources');
  const summary = read('summary');
  const actions =
    typeof summary === 'object' &&
    summary !== null &&
    'suggestedActions' in summary
      ? summary.suggestedActions
      : undefined;
  const asked = typeof message === 'string' ? message : last;
  const turn = Object.hasOwn(turns, asked) ? turns[asked] : {};
  if (turn.error) throw new ProviderError(turn.error, 1);
  const block = {
    sources: turn.sources ?? idsOf(sources, 'key'),
    refused: turn.refused ?? false,
    actions: turn.actions ?? idsOf(actions, 'id').slice(0, 1),
  };
  const text = turn.text ?? `fake: ${asked}`;
  return turn.block === false
    ? text
    : `${text}\n${RESULT_SENTINEL}\n${JSON.stringify(block)}`;
}

function turnsOfFile(file?: string): Record<string, FakeTurn> {
  return file
    ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, FakeTurn>)
    : {};
}

/** The string `field` of every object in a list; [] for anything else. */
function idsOf(list: unknown, field: string): string[] {
  if (!Array.isArray(list)) return [];
  return list.flatMap((item: unknown) => {
    const id =
      typeof item === 'object' && item !== null
        ? (item as Record<string, unknown>)[field]
        : undefined;
    return typeof id === 'string' ? [id] : [];
  });
}

/** A stable pseudo-random unit vector derived from the text. */
function unitVector(seed: string): number[] {
  const values: number[] = [];
  for (let block = 0; values.length < EMBEDDING_DIMENSIONS; block += 1) {
    const hash = createHash('sha256').update(`${block}\n${seed}`).digest();
    for (const byte of hash) {
      if (values.length < EMBEDDING_DIMENSIONS) values.push(byte / 255 - 0.5);
    }
  }
  const length = Math.hypot(...values);
  return values.map((value) => value / length);
}

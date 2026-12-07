import { createHash } from 'node:crypto';

import { EMBEDDING_DIMENSIONS } from '../config/env';
import {
  type ChatChunk,
  type ChatInput,
  type ChatProvider,
  ProviderError,
  type ProviderErrorCode,
} from './chat-provider';

/**
 * Deterministic stand-in for tests and for running the stack without a key
 * (Q389: the second adapter is a fake). It never touches the network.
 */
export class FakeProvider implements ChatProvider {
  constructor(
    private readonly script: {
      reply?: string;
      error?: ProviderErrorCode;
    } = {},
  ) {}

  async *chat(input: ChatInput, signal: AbortSignal): AsyncIterable<ChatChunk> {
    await Promise.resolve();
    if (this.script.error) throw new ProviderError(this.script.error, 1);
    const last = input.turns.at(-1)?.text ?? '';
    const reply = this.script.reply ?? `fake: ${last}`;
    for (const text of reply.match(/\S+\s*/g) ?? []) {
      signal.throwIfAborted();
      yield { type: 'delta', text };
    }
    yield {
      type: 'usage',
      inputTokens: input.system.length + last.length,
      outputTokens: reply.length,
      attempts: 1,
    };
  }

  async embed(
    texts: readonly string[],
    kind: 'query' | 'document',
    signal: AbortSignal,
  ): Promise<number[][]> {
    await Promise.resolve();
    signal.throwIfAborted();
    if (this.script.error) throw new ProviderError(this.script.error, 1);
    return texts.map((text) => unitVector(`${kind}\n${text}`));
  }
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

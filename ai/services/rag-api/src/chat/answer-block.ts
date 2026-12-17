/**
 * The structured block that ends an answer (chat-spec §6.2): a line with the
 * sentinel, then one JSON object `{"sources":[],"refused":false,"actions":[]}`.
 */
export const RESULT_SENTINEL = '<<<HSK_RESULT>>>';

/**
 * The sentinel as a model may misspell it: Gemini wrote `<<<<HSC_RESULT>>>>`
 * once in 64 answers (M7.4c6) and the learner would have seen the block.
 */
const SENTINEL = /<{2,}[A-Z]{2,5}_RESULT>/;
/** The end of a text that can still become the sentinel. */
const MAYBE_SENTINEL = /<(?:<+(?:[A-Z]{1,5}|[A-Z]{2,5}_[RESULT]{0,6})?)?$/;

/** A last line that is a code fence, with the line break before it. */
const FENCE_LINE = /(?:^|\n)[ \t]*```\w*\s*$/;
/** A last line that is a code fence or can still become one. */
const MAYBE_FENCE_LINE = /(?:^|\n)[ \t]*`{1,3}\w*\s*$/;

/**
 * Separates the answer text from the block while the answer streams in. No
 * part of the sentinel or of the block is ever returned as text, wherever the
 * provider cuts its chunks or stops. Models like to put the block in a code
 * fence: the fence line they open right before the sentinel is no text either.
 */
export class AnswerSplitter {
  /** Text not returned yet: it may still turn out to be before the sentinel. */
  private held = '';
  /** Everything returned so far: where lines start and which fences are open. */
  private sent = '';
  /** What followed the sentinel; `null` while no sentinel was seen. */
  block: string | null = null;

  /** Takes one chunk and returns the text that is safe to send, maybe ''. */
  push(chunk: string): string {
    if (this.block !== null) {
      // The ">" of the sentinel that came in a later chunk.
      this.block = (this.block + chunk).replace(/^>+/, '');
      return '';
    }
    this.held += chunk;
    const sentinel = SENTINEL.exec(this.held);
    if (sentinel) {
      const at = sentinel.index;
      this.block = this.held.slice(at + sentinel[0].length).replace(/^>+/, '');
      const before = this.sent + this.held.slice(0, at);
      const fence = FENCE_LINE.exec(before);
      // An odd number of fence lines: the last one opens, so it wraps the
      // block. An even number: it closes a code example of the answer.
      const opens = (before.match(/^[ \t]*```/gm)?.length ?? 0) % 2 === 1;
      return this.release(fence && opens ? fence.index - this.sent.length : at);
    }
    // A last line that may be the fence before the sentinel waits as well.
    const end = this.sentinelStart();
    const fence = MAYBE_FENCE_LINE.exec(this.sent + this.held.slice(0, end));
    return this.release(fence ? fence.index - this.sent.length : end);
  }

  /**
   * The end of the stream: what was held back and is text after all. A start
   * of the sentinel is not: the provider stopped inside it (maxOutputTokens).
   * shortcut: an answer that really ends with "<" loses it, upgrade when the
   * provider's finish reason reaches this class.
   */
  end(): string {
    return this.block === null ? this.release(this.sentinelStart()) : '';
  }

  /** Where the held text ends in what can be the start of the sentinel. */
  private sentinelStart(): number {
    return MAYBE_SENTINEL.exec(this.held)?.index ?? this.held.length;
  }

  /**
   * Returns the text before `end`, without the whitespace at its end: that is
   * the blank line before the sentinel, or it comes back with the next text.
   */
  private release(end: number): string {
    const text = this.held.slice(0, end).trimEnd();
    this.held = this.held.slice(text.length);
    this.sent += text;
    return text;
  }
}

export type AnswerResult = {
  sourceKeys: string[];
  refused: boolean;
  actionIds: string[];
};

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

/** The block as the model wrote it, checked against its exact schema. */
function readBlock(
  block: string | null,
): { sources: string[]; refused: boolean; actions: string[] } | null {
  if (block === null) return null;
  let value: unknown;
  try {
    // From the first brace to the last: models like to add a code fence.
    value = JSON.parse(
      block.slice(block.indexOf('{'), block.lastIndexOf('}') + 1),
    );
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { sources, refused, actions, ...unknown } = value as Record<
    string,
    unknown
  >;
  return Object.keys(unknown).length > 0 ||
    !isStrings(sources) ||
    typeof refused !== 'boolean' ||
    !isStrings(actions)
    ? null
    : { sources, refused, actions };
}

type Offered = { sources: readonly string[]; actions: readonly string[] };

/**
 * Reads the block against its exact schema and keeps only what this turn
 * offered to the model: a key or an id it made up is dropped. A missing or
 * broken block is an answer without sources (chat-spec §6.2).
 */
export function parseAnswerBlock(
  block: string | null,
  offered: Offered,
): AnswerResult {
  const read = readBlock(block);
  if (read === null) return { sourceKeys: [], refused: false, actionIds: [] };
  const keep = (given: string[], allowed: readonly string[]) => [
    ...new Set(given.filter((item) => allowed.includes(item))),
  ];
  return {
    sourceKeys: keep(read.sources, offered.sources),
    refused: read.refused,
    actionIds: keep(read.actions, offered.actions),
  };
}

/**
 * What the per-turn log line says about the block (M7.4c6, read by the
 * evaluation runner): whether it was there and valid, and how many distinct
 * keys and ids the model named that this turn never offered. Counts only.
 */
export function answerBlockFacts(
  block: string | null,
  offered: Offered,
): {
  block: 'valid' | 'invalid' | 'missing';
  droppedSources: number;
  droppedActions: number;
} {
  const read = readBlock(block);
  const dropped = (given: string[], allowed: readonly string[]) =>
    new Set(given.filter((item) => !allowed.includes(item))).size;
  return {
    block: block === null ? 'missing' : read === null ? 'invalid' : 'valid',
    droppedSources: read ? dropped(read.sources, offered.sources) : 0,
    droppedActions: read ? dropped(read.actions, offered.actions) : 0,
  };
}

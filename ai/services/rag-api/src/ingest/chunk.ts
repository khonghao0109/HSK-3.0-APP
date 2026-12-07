/** Preferred places to cut, best first; the last resort is the limit itself. */
const BREAKS = ['\n\n', '\n', ' '];

/**
 * Splits `text` into chunks of at most `limit` UTF-16 code units, the unit of
 * `String.length`. Deterministic: the same text and limit give the same
 * chunks, which is how an unchanged row is recognised on the next ingest.
 */
export function chunkText(text: string, limit: number): string[] {
  // 2 is the smallest limit that can hold a surrogate pair.
  if (!Number.isInteger(limit) || limit < 2)
    throw new RangeError('The chunk limit must be an integer of at least 2');
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > limit) {
    // One unit more: a break right after a full chunk still counts.
    const window = rest.slice(0, limit + 1);
    // A break in the first half would leave a chunk too small to be useful.
    let cut = BREAKS.map((mark) => window.lastIndexOf(mark)).find(
      (at) => at >= limit / 2,
    );
    if (cut === undefined) {
      const splitsPair = /[\uD800-\uDBFF]/.test(rest[limit - 1]);
      cut = splitsPair ? limit - 1 : limit;
    }
    const head = rest.slice(0, cut).trimEnd();
    if (head) chunks.push(head);
    rest = rest.slice(cut).trimStart();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

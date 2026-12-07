/** chat-spec §3.2: the client builds routes from these ids. */
export type AiCitation =
  | { type: 'word'; wordId: number }
  | { type: 'grammar'; code: string }
  | { type: 'topic'; lessonId: number; topicId: number }
  | { type: 'lesson'; lessonId: number };

const KEY = /^(?:(word|lesson):(\d+)|topic:(\d+):(\d+)|grammar:(\S{1,64}))$/u;
/** rag-api is another process: what it returns is bounded here. */
const MAX_CITATIONS = 20;
const INT4_MAX = 2_147_483_647;

/**
 * Source keys of a rag-api result (chat-spec §6.2) as citations, in order.
 * Anything that is not one of the four key shapes is dropped.
 * shortcut: no `label` and no re-check against the public content policy;
 * both need the content lookup of M7.4c5 (chat-spec §3.1).
 */
export function toCitations(sourceKeys: readonly string[]): AiCitation[] {
  return sourceKeys
    .flatMap((key): AiCitation[] => {
      const match = KEY.exec(key);
      if (match === null) return [];
      const [, single, id, lessonId, topicId, code] = match;
      if (code !== undefined) return [{ type: 'grammar', code }];
      // Ids are int4 columns: a larger one cannot name a row.
      if ([id, lessonId, topicId].some((part) => Number(part) > INT4_MAX))
        return [];
      if (single === 'word') return [{ type: 'word', wordId: Number(id) }];
      if (single === 'lesson')
        return [{ type: 'lesson', lessonId: Number(id) }];
      return [
        { type: 'topic', lessonId: Number(lessonId), topicId: Number(topicId) },
      ];
    })
    .slice(0, MAX_CITATIONS);
}

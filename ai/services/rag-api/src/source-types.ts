/**
 * The kinds of content rag-api stores: the `type` of an exported row
 * (src/ingest) and the `types` filter of retrieval (src/retrieval).
 */
export const SOURCE_TYPES = ['word', 'grammar', 'topic', 'lesson'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const isSourceType = (value: unknown): value is SourceType =>
  SOURCE_TYPES.some((type) => type === value);

/** Chat AI (M7.4d3, docs/ai/chat-spec.md §3.2, §6, §6.1): what the app reads from the AI routes. */
import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

const count = z.number().int().min(0);
const id = z.number().int().positive();

const status = z.object({
  available: z.boolean(),
  hasHistory: z.boolean().optional(),
  tutorEnabled: z.boolean().optional(),
  used: count.optional(),
  limit: count.optional(),
  remaining: count.optional(),
  resetsAt: z.string().optional(),
  pausedUntil: z.string().optional(),
});

/** §3.2. `label` is optional until the backend sends it (M7.4c5); the ids are kept for the links of a later phase. */
const citation = z.object({
  type: z.enum(['word', 'grammar', 'topic', 'lesson']),
  label: z.string().min(1).optional(),
  wordId: id.optional(),
  code: z.string().optional(),
  lessonId: id.optional(),
  topicId: id.optional(),
});
/** A source of a kind this build does not know is left out; it must not cost the answer. */
const citations = z.array(z.unknown()).transform((items) => items.flatMap((item) => citation.safeParse(item).data ?? []));

const conversation = z.object({ id, kind: z.enum(['assistant', 'roleplay', 'explain', 'coach']), createdAt: z.string() });
const message = z.object({
  id,
  role: z.enum(['user', 'model']),
  text: z.string(),
  citations,
  incomplete: z.boolean(),
  refused: z.boolean(),
  outOfCurriculum: z.boolean(),
  createdAt: z.string(),
  feedbackRating: z.enum(['helpful', 'unclear', 'report']).nullable(),
});
const page = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), nextCursor: id.nullable() });

const chatMeta = z.object({ conversationId: id, messageId: id, remaining: count, resetsAt: z.string() });
const chatDone = z.object({ outOfCurriculum: z.boolean(), refused: z.boolean() });
/** `error` and `nextActions` of the DTO are not read: an answer that broke off only needs `incomplete` here. */
const chatAnswer = chatMeta.extend({ text: z.string(), citations, incomplete: z.boolean() }).extend(chatDone.shape);
const settings = z.object({ tutorEnabled: z.boolean() });

/** The times a refusal carries in `error.details` (§6.1): quota reset, provider pause. */
const refusal = z.object({
  error: z.object({
    code: z.string(),
    details: z.object({ resetsAt: z.string().optional(), retryAt: z.string().optional(), retryAfterSeconds: z.number().optional() }).optional(),
  }),
});

export type AiStatus = z.infer<typeof status>;
export type AiCitation = z.infer<typeof citation>;
export type AiConversation = z.infer<typeof conversation>;
export type AiMessage = z.infer<typeof message>;
export type AiChatMeta = z.infer<typeof chatMeta>;
export type AiChatAnswer = z.infer<typeof chatAnswer>;
export type AiRefusalDetails = NonNullable<z.infer<typeof refusal>['error']['details']>;
/** §6.1: ids and the learner's message only. This phase sends no `context`. */
export type AiChatBody = Pick<Schemas['AiChatRequestDto'], 'clientEventId' | 'conversationId' | 'message'>;

// `citations` is `object[]` in openapi.json, so it stays out of the drift check.
type Bare<T> = Omit<T, 'citations'>;
const contractMatchesOpenApi: [
  Assignable<AiStatus, Schemas['AiStatusDto']>,
  Assignable<Schemas['AiStatusDto'], AiStatus>,
  Assignable<AiConversation, Schemas['AiConversationDto']>,
  Assignable<Schemas['AiConversationDto'], AiConversation>,
  Assignable<Bare<AiMessage>, Bare<Schemas['AiMessageDto']>>,
  Assignable<Bare<Schemas['AiMessageDto']>, Bare<AiMessage>>,
  Assignable<Bare<AiChatAnswer>, Bare<Pick<Schemas['AiChatAnswerDto'], keyof AiChatAnswer>>>,
  Assignable<Bare<Schemas['AiChatAnswerDto']>, Bare<AiChatAnswer>>,
  Assignable<z.infer<typeof settings>, Schemas['AiSettingsDto']>,
  Assignable<Schemas['AiSettingsDto'], z.infer<typeof settings>>,
] = [true, true, true, true, true, true, true, true, true, true];
void contractMatchesOpenApi;

export const parseAiStatus = (body: unknown) => successEnvelope(status).parse(body).data;
export const parseAiConversations = (body: unknown) => successEnvelope(page(conversation)).parse(body).data;
export const parseAiMessages = (body: unknown) => successEnvelope(page(message)).parse(body).data;
export const parseAiChatAnswer = (body: unknown) => successEnvelope(chatAnswer).parse(body).data;
export const parseAiSettings = (body: unknown) => successEnvelope(settings).parse(body).data;
/** `null`: not an error envelope. */
export const parseAiRefusal = (body: unknown) => refusal.safeParse(body).data?.error ?? null;

/** The events of `Accept: text/event-stream` (§6.1), by name. */
export const AI_EVENT = {
  meta: (data: unknown) => chatMeta.parse(data),
  delta: (data: unknown) => z.object({ text: z.string() }).parse(data).text,
  citations: (data: unknown) => z.object({ items: citations }).parse(data).items,
  done: (data: unknown) => chatDone.parse(data),
} as const;

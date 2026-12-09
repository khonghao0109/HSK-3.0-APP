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

const feedbackRating = z.enum(['helpful', 'unclear', 'report']);
// `title`, `preview`: always sent, optional in OpenAPI (api.md A.14); a reply without one reads as null, never as a contract error.
const line = z.string().nullish().transform((text) => text ?? null);
const conversation = z.object({ id, kind: z.enum(['assistant', 'roleplay', 'explain', 'coach']), createdAt: z.string(), title: line, preview: line });
const message = z.object({
  id,
  role: z.enum(['user', 'model']),
  text: z.string(),
  citations,
  incomplete: z.boolean(),
  refused: z.boolean(),
  outOfCurriculum: z.boolean(),
  createdAt: z.string(),
  feedbackRating: feedbackRating.nullable(),
});
const page = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), nextCursor: id.nullable() });

const chatMeta = z.object({ conversationId: id, messageId: id, remaining: count, resetsAt: z.string() });
/** A next step of a coach turn (§7). Only the targets the app can open are kept (`review`: the Ôn tập tab); any other is left out. */
const nextAction = z.object({ label: z.string().min(1), target: z.object({ type: z.literal('review') }) });
const nextActions = z
  .array(z.unknown())
  .optional()
  .transform((items) => (items ?? []).flatMap((item) => nextAction.safeParse(item).data ?? []).map(({ label, target }) => ({ label, target: target.type })));
const chatDone = z.object({ outOfCurriculum: z.boolean(), refused: z.boolean(), nextActions });
/** `error` of the DTO is not read: an answer that broke off only needs `incomplete` here. */
const chatAnswer = chatMeta.extend({ text: z.string(), citations, incomplete: z.boolean() }).extend(chatDone.shape);
const feedbackSaved = z.object({ messageId: id, rating: feedbackRating, reason: z.string().nullable(), note: z.string().nullable() });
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
/** §6.1: the learner's message, and a `context` of ids (or the roleplay request the learner typed); never a question's content. */
export type AiChatBody = Schemas['AiChatRequestDto'];
export type AiChatContext = NonNullable<AiChatBody['context']>;
export type AiFeedbackRating = z.infer<typeof feedbackRating>;
export type AiFeedbackBody = Schemas['SaveAiFeedbackDto'];
export type AiNextAction = AiChatAnswer['nextActions'][number];

// `citations` is `object[]` in openapi.json and `nextActions` is narrowed here, so both stay out of the drift check.
type Bare<T> = Omit<T, 'citations' | 'nextActions'>;
const contractMatchesOpenApi: [
  Assignable<AiStatus, Schemas['AiStatusDto']>,
  Assignable<Schemas['AiStatusDto'], AiStatus>,
  Assignable<AiConversation, Schemas['AiConversationDto']>,
  Assignable<Required<Schemas['AiConversationDto']>, AiConversation>,
  Assignable<Bare<AiMessage>, Bare<Schemas['AiMessageDto']>>,
  Assignable<Bare<Schemas['AiMessageDto']>, Bare<AiMessage>>,
  Assignable<Bare<AiChatAnswer>, Bare<Pick<Schemas['AiChatAnswerDto'], keyof AiChatAnswer>>>,
  Assignable<Bare<Schemas['AiChatAnswerDto']>, Bare<AiChatAnswer>>,
  Assignable<z.infer<typeof settings>, Schemas['AiSettingsDto']>,
  Assignable<Schemas['AiSettingsDto'], z.infer<typeof settings>>,
  Assignable<z.infer<typeof feedbackSaved>, Schemas['AiFeedbackSavedDto']>,
  Assignable<Schemas['AiFeedbackSavedDto'], z.infer<typeof feedbackSaved>>,
] = [true, true, true, true, true, true, true, true, true, true, true, true];
void contractMatchesOpenApi;

export const parseAiStatus = (body: unknown) => successEnvelope(status).parse(body).data;
export const parseAiConversations = (body: unknown) => successEnvelope(page(conversation)).parse(body).data;
export const parseAiMessages = (body: unknown) => successEnvelope(page(message)).parse(body).data;
export const parseAiChatAnswer = (body: unknown) => successEnvelope(chatAnswer).parse(body).data;
export const parseAiFeedback = (body: unknown) => successEnvelope(feedbackSaved).parse(body).data;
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

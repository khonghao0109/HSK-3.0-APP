/** The AI routes, straight to the backend through the session (M7.4d3 Pha A, chat-spec §6). Nothing here logs. */
import {
  AI_EVENT,
  type AiChatAnswer,
  type AiChatBody,
  type AiChatMeta,
  type AiFeedbackBody,
  type AiMessage,
  type AiRefusalDetails,
  parseAiChatAnswer,
  parseAiConversations,
  parseAiFeedback,
  parseAiMessages,
  parseAiRefusal,
  parseAiSettings,
  parseAiStatus,
} from '../api/ai-contract';
import { ContractError, requestJson } from '../api/client';
import { ApiError, NetworkError, type AuthSession } from '../auth/session';
import { isAbortError, STREAM_IDLE_TIMEOUT_MS } from '../api/timeout';

type Requester = Pick<AuthSession, 'request'>;

const CHAT = '/ai/chat';
const CONVERSATIONS = '/ai/conversations';
const LIST_PAGE = 20;

/** A refusal of an AI route with the times it came with (§6.1). */
export class AiChatError extends ApiError {
  constructor(
    status: number,
    code: string | null,
    readonly details: AiRefusalDetails = {},
  ) {
    super(status, code);
    this.name = 'AiChatError';
  }
}

export const readStatus = (session: Requester) => requestJson(session, '/ai/status', parseAiStatus);

/** One page, newest first; `cursor` is the `nextCursor` of the page before. */
export const listConversations = (session: Requester, cursor?: number) =>
  requestJson(session, `${CONVERSATIONS}?limit=${LIST_PAGE}${cursor ? `&cursor=${cursor}` : ''}`, parseAiConversations);

/** The first question and the first answer: what a row of the list shows. */
export const readOpening = async (session: Requester, id: number) => (await requestJson(session, `${CONVERSATIONS}/${id}/messages?limit=2`, parseAiMessages)).items;

/**
 * shortcut: the route pages oldest first, so reopening reads every page to reach the newest
 * message; ask the backend for newest-first paging once conversations pass a few hundred messages.
 */
export async function readConversation(session: Requester, id: number, signal: AbortSignal): Promise<AiMessage[]> {
  const all: AiMessage[] = [];
  for (let query = ''; ; ) {
    const { items, nextCursor } = await requestJson(session, `${CONVERSATIONS}/${id}/messages?limit=100${query}`, parseAiMessages, { signal });
    all.push(...items);
    if (nextCursor === null) return all;
    query = `&cursor=${nextCursor}`;
  }
}

// The reply is not read: a 2xx alone means it is gone (idempotent, §6).
export const deleteConversation = (session: Requester, id: number) => requestJson(session, `${CONVERSATIONS}/${id}`, () => null, { method: 'DELETE' });
export const deleteAllConversations = (session: Requester) => requestJson(session, CONVERSATIONS, () => null, { method: 'DELETE' });

/** One rating per answer; sending again replaces it (§6). Returns what the server kept. */
export const saveFeedback = async (session: Requester, messageId: number, body: AiFeedbackBody) =>
  (await requestJson(session, `/ai/messages/${messageId}/feedback`, parseAiFeedback, { method: 'POST', body })).rating;

export const saveTutor = async (session: Requester, tutorEnabled: boolean) =>
  (await requestJson(session, '/ai/settings', parseAiSettings, { method: 'PUT', body: { tutorEnabled } })).tutorEnabled;

/** The JSON body, `null` when it is not JSON; a read given up on the way is a network failure. */
const bodyOf = (response: Response): Promise<unknown> =>
  response.json().catch((error: unknown) => {
    if (isAbortError(error)) throw new NetworkError();
    return null;
  });

export type ChatListener = { meta?: (meta: AiChatMeta) => void; delta?: (text: string) => void };

/**
 * Sends one message (§6.1) and reads the answer as it is written. Resolves with the whole answer;
 * `incomplete` when it broke off after it had started (the turn is charged, §4). Rejects with
 * `AiChatError` on a refusal and `NetworkError` when nothing was answered: only then may the same
 * `clientEventId` be sent again.
 */
export async function sendChat(session: Requester, body: AiChatBody, on: ChatListener, signal: AbortSignal): Promise<AiChatAnswer> {
  // The request ends when the caller gives it up, and when its stream stands still (`readStream`).
  const request = new AbortController();
  const giveUp = () => request.abort();
  if (signal.aborted) giveUp();
  else signal.addEventListener('abort', giveUp, { once: true });
  try {
    return await exchange(session, body, on, request);
  } catch (error) {
    // No answer came of it (refused, unreadable, lost): nothing may go on reading a stream nobody listens to.
    giveUp();
    throw error;
  } finally {
    // The caller's signal outlives this send (the screen's): it keeps no listener of a send that is over.
    signal.removeEventListener('abort', giveUp);
  }
}

async function exchange(session: Requester, body: AiChatBody, on: ChatListener, request: AbortController): Promise<AiChatAnswer> {
  const response = await session.request(CHAT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal: request.signal,
  });
  if (!response.ok) {
    const refusal = parseAiRefusal(await bodyOf(response));
    throw new AiChatError(response.status, refusal?.code ?? null, refusal?.details);
  }
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    // The JSON fallback of §6.1: the same content in one envelope.
    const whole = await bodyOf(response);
    try {
      return parseAiChatAnswer(whole);
    } catch {
      throw new ContractError(CHAT);
    }
  }
  return readStream(response, on, () => request.abort());
}

async function readStream(response: Response, on: ChatListener, giveUp: () => void): Promise<AiChatAnswer> {
  const reader = response.body?.getReader();
  if (!reader) throw new ContractError(CHAT);
  const decoder = new TextDecoder();
  let answer: AiChatAnswer | null = null;
  let finished = false;

  const take = (block: string) => {
    const name = /^event: (.*)$/m.exec(block)?.[1];
    const data: unknown = JSON.parse(/^data: (.*)$/m.exec(block)?.[1] ?? 'null');
    if (name === 'meta') {
      const meta = AI_EVENT.meta(data);
      answer = { ...meta, text: '', citations: [], outOfCurriculum: false, refused: false, incomplete: false, nextActions: [] };
      on.meta?.(meta);
    } else if (!answer) {
      throw new ContractError(CHAT);
    } else if (name === 'delta') {
      const text = AI_EVENT.delta(data);
      answer = { ...answer, text: answer.text + text };
      on.delta?.(text);
    } else if (name === 'citations') {
      answer = { ...answer, citations: AI_EVENT.citations(data) };
    } else if (name === 'done') {
      answer = { ...answer, ...AI_EVENT.done(data) };
      finished = true;
    }
    // `error`: the text so far is all there is; the stream ends without `done`.
  };

  for (let buffer = ''; ; ) {
    // `null`: lost on the way, or nothing for too long (the request is then given up).
    let idle: ReturnType<typeof setTimeout> | undefined;
    const chunk = await Promise.race([
      reader.read().catch(() => null),
      new Promise<null>((resolve) => (idle = setTimeout(() => resolve(null), STREAM_IDLE_TIMEOUT_MS))),
    ]);
    clearTimeout(idle);
    if (chunk === null) giveUp();
    // Lost on the way: before `meta` nothing was answered, after it the answer broke off.
    if (chunk === null || chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    for (let end = buffer.indexOf('\n\n'); end >= 0; end = buffer.indexOf('\n\n')) {
      try {
        take(buffer.slice(0, end));
      } catch {
        throw new ContractError(CHAT);
      }
      buffer = buffer.slice(end + 2);
    }
  }
  if (!answer) throw new NetworkError();
  return finished ? answer : { ...(answer as AiChatAnswer), incomplete: true };
}

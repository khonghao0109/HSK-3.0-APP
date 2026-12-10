'use client';

// One conversation with the assistant: port of mobile `use-chat.ts` (send,
// retry, refusals) over the BFF `POST /api/learner/ai/chat` SSE answer.
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

import { readSse } from './ai-sse';
import {
  actionsOf,
  AI_CHAT,
  DAILY_TURNS,
  NETWORK_REFUSAL,
  refusalOf,
  sourcesOf,
  type NextAction,
  type Refusal,
  type Source,
} from './ai-values';
import type { AiAskContext, AiChatContext } from './ai-ask';

/** chat-spec §6.1: 1..1000 characters once trimmed. */
const MAX_MESSAGE = 1000;

export type Turn = {
  key: string;
  role: 'user' | 'model';
  text: string;
  sources: Source[];
  incomplete: boolean;
  outOfCurriculum: boolean;
  refused: boolean;
  typing: boolean;
  /** The stored answer's id, from `meta`: what feedback rates. */
  messageId?: number;
  /** Coach `done.nextActions`: shown for an answer of this screen only (not stored). */
  actions?: NextAction[];
};
export type Quota = {
  remaining: number | null;
  limit: number;
  resetsAt: string | null;
};
type Body = {
  clientEventId: string;
  conversationId?: number;
  message: string;
  context?: AiChatContext;
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const textOf = (value: unknown) =>
  typeof value === 'string' ? value : undefined;
const turn = (key: string, role: Turn['role'], text: string): Turn => ({
  key,
  role,
  text,
  sources: [],
  incomplete: false,
  outOfCurriculum: false,
  refused: false,
  typing: role === 'model',
});

/**
 * Turns made on this screen (the history is read elsewhere). A new
 * conversation keeps streaming when its first `meta` gives it an id; any
 * other change of `conversationId`, and unmounting, gives the answer up.
 */
export function useAiChat(
  conversationId: number | null,
  on: {
    created: (id: number) => void;
    missing: () => void;
    restore: (text: string) => void;
  },
  status: { remaining?: number; limit?: number; resetsAt?: string } = {},
  /** "Hỏi AI": sent with every turn of this screen, like mobile use-chat. */
  context?: AiAskContext,
) {
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Refusal | null>(null);
  const [turnQuota, setQuota] = useState<Partial<Quota>>({});
  // The status may come after mount; what a turn reported wins over it.
  const quota: Quota = {
    remaining: turnQuota.remaining ?? status.remaining ?? null,
    limit: status.limit ?? DAILY_TURNS,
    resetsAt: turnQuota.resetsAt ?? status.resetsAt ?? null,
  };
  const [current, setCurrent] = useState(conversationId);
  const [seen, setSeen] = useState(conversationId);
  const [scope, setScope] = useState(0);
  // A ref: two sends in one frame see the same value, and only one may go.
  const sending = useRef(false);
  // The message being sent or the one that failed: retry() sends exactly it.
  const pending = useRef<Body | null>(null);
  const controller = useRef<AbortController | null>(null);
  const handlers = useRef(on);
  useEffect(() => {
    handlers.current = on;
  });

  if (conversationId !== seen) {
    setSeen(conversationId);
    if (conversationId !== current) {
      setCurrent(conversationId);
      setScope((value) => value + 1);
      setTurns([]);
      setNotice(null);
      setBusy(false);
    }
  }

  useEffect(() => {
    const own = new AbortController();
    controller.current = own;
    sending.current = false;
    pending.current = null;
    return () => own.abort();
  }, [scope]);

  const exchange = async (
    body: Body,
    signal: AbortSignal,
    put: (change: (turn: Turn) => Partial<Turn>) => void,
  ): Promise<Refusal | 'away' | null> => {
    let response: Response;
    try {
      response = await fetch('/api/learner/ai/chat', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'text/event-stream',
        },
        body: JSON.stringify(body),
        cache: 'no-store',
        signal,
      });
    } catch {
      return NETWORK_REFUSAL;
    }
    if (isConsentRequiredResponse(response)) {
      goToConsent();
      return 'away';
    }
    if (response.status === 401 || response.status === 403) {
      router.replace('/sign-in');
      return 'away';
    }
    const failed = refusalOf(undefined, {}, quota.limit);
    if (!response.ok) {
      const error = record(
        record(await response.json().catch(() => null)).error,
      );
      const details = record(error.details);
      const code = textOf(error.code);
      const resetsAt = textOf(details.resetsAt) ?? quota.resetsAt ?? undefined;
      if (code === 'AI_DAILY_QUOTA_EXCEEDED')
        setQuota((now) => ({
          ...now,
          remaining: 0,
          resetsAt: resetsAt ?? null,
        }));
      return refusalOf(
        code,
        { resetsAt, retryAt: textOf(details.retryAt) },
        quota.limit,
      );
    }
    if (
      !response.body ||
      !response.headers.get('content-type')?.includes('text/event-stream')
    )
      return failed;
    let started = false;
    let done = false;
    try {
      for await (const { event, data } of readSse(response.body, signal)) {
        const value = record(data);
        if (event === 'meta') {
          const id = value.conversationId;
          if (typeof id !== 'number') return failed;
          started = true;
          setCurrent(id);
          if (body.conversationId === undefined) handlers.current.created(id);
          const messageId = value.messageId;
          if (Number.isInteger(messageId) && Number(messageId) > 0)
            put(() => ({ messageId: Number(messageId) }));
          const resetsAt = textOf(value.resetsAt);
          if (typeof value.remaining === 'number' && resetsAt)
            setQuota((now) => ({
              ...now,
              remaining: value.remaining as number,
              resetsAt,
            }));
        } else if (!started) {
          return failed;
        } else if (event === 'delta') {
          const text = textOf(value.text) ?? '';
          put((now) => ({ text: now.text + text, typing: false }));
        } else if (event === 'citations') {
          put(() => ({ sources: sourcesOf(value.items) }));
        } else if (event === 'done') {
          done = true;
          put(() => ({
            outOfCurriculum: value.outOfCurriculum === true,
            refused: value.refused === true,
            actions: actionsOf(value.nextActions),
          }));
        }
        // `error`: the text so far is all there is; no `done` follows.
      }
    } catch {
      return failed;
    }
    if (!started) return NETWORK_REFUSAL;
    put(() => ({ typing: false, incomplete: !done }));
    return null;
  };

  const run = async (body: Body) => {
    const signal = controller.current?.signal;
    if (!signal || sending.current) return;
    sending.current = true;
    setBusy(true);
    setNotice(null);
    const key = `a${body.clientEventId}`;
    const drop = (...keys: string[]) =>
      setTurns((now) => now.filter((t) => !keys.includes(t.key)));
    setTurns((now) => [
      ...now.filter((t) => t.key !== key),
      turn(key, 'model', ''),
    ]);
    const outcome = await exchange(body, signal, (change) =>
      setTurns((now) =>
        now.map((t) => (t.key === key ? { ...t, ...change(t) } : t)),
      ),
    );
    // Given up (unmount, other conversation): the new scope owns the state.
    if (signal.aborted) return;
    sending.current = false;
    setBusy(false);
    if (outcome === null) {
      pending.current = null;
      return;
    }
    drop(key);
    if (outcome === 'away') return;
    if (outcome.kind === 'leave') return router.replace('/learn');
    if (outcome.kind === 'missing') return handlers.current.missing();
    if (
      outcome.kind === 'quota' ||
      outcome.kind === 'again' ||
      outcome.kind === 'tutor' ||
      outcome.kind === 'note'
    ) {
      // Refused, not asked: the question leaves the log; the spent event is not retried.
      pending.current = null;
      drop(`q${body.clientEventId}`);
      // Mobile: the ready opening of "Nhận xét" or a scenario is not given back.
      const ready =
        body.context?.type === 'roleplay'
          ? body.context.scenario
          : body.context?.type === 'coach_review'
            ? AI_CHAT.coachMessage
            : null;
      if (outcome.kind !== 'quota' && body.message !== ready)
        handlers.current.restore(body.message);
    }
    setNotice(outcome);
  };

  /**
   * `false`: nothing was sent (empty, too long, or a send is on its way).
   * `once`: the roleplay/coach context of the opening turn; later turns carry none.
   */
  const send = (text: string, once?: AiChatContext): boolean => {
    const message = text.trim();
    if (sending.current) return false;
    if (message === '') {
      setNotice({ kind: 'note', text: AI_CHAT.empty });
      return false;
    }
    // shortcut: the composer caps input at 1000 (maxLength); no sentence is approved for a longer one.
    if (message.length > MAX_MESSAGE) return false;
    // A typed message after a failed opening turn still opens that kind (mobile).
    const ctx =
      once ??
      (current === null ? pending.current?.context : undefined) ??
      context;
    const body: Body = {
      clientEventId: crypto.randomUUID(),
      ...(current === null ? {} : { conversationId: current }),
      message,
      ...(ctx ? { context: ctx } : {}),
    };
    // A failed question that was not retried gives way: it was never asked.
    const stale = pending.current ? `q${pending.current.clientEventId}` : null;
    pending.current = body;
    setTurns((now) => [
      ...now.filter((t) => t.key !== stale),
      turn(`q${body.clientEventId}`, 'user', message),
    ]);
    void run(body);
    return true;
  };

  const retry = () => {
    if (pending.current) void run(pending.current);
  };

  return { turns, busy, quota, notice, conversationId: current, send, retry };
}

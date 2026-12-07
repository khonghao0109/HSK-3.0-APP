/** One conversation with the assistant (M7.4d3 Pha A; chat-spec §4, §6.1). */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AiChatAnswer, AiChatBody, AiMessage, AiStatus } from '../api/ai-contract';
import { askConsentIfRequired } from '../auth/app-session';
import { NetworkError } from '../auth/session';
import { useSession } from '../auth/session-context';
import { newIdempotencyKey } from '../placement/placement-model';
import { readConversation, sendChat } from './ai-api';
import { refusalOf, sourceLabels, type Refusal } from './ai-model';

export type Bubble = {
  key: string;
  role: 'user' | 'model';
  text: string;
  at: string;
  typing?: boolean;
  incomplete?: boolean;
  outOfCurriculum?: boolean;
  sources?: string[];
  /** Answered on this screen just now: read out, unlike what was loaded from the history. */
  fresh?: boolean;
  /** The stored answer of a turn made on this screen: the history has the turn once it has this id. */
  messageId?: number;
};
type Notice = Extract<Refusal, { text: string }>;

const fromHistory = (message: AiMessage): Bubble => ({
  key: `m${message.id}`,
  role: message.role,
  text: message.text,
  at: message.createdAt,
  incomplete: message.incomplete,
  outOfCurriculum: message.outOfCurriculum,
  sources: sourceLabels(message.citations),
});

export function useChat(conversationId: number | null, status: AiStatus, on: { leave: () => void; restore: (text: string) => void }) {
  const session = useSession();
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [history, setHistory] = useState<'loading' | 'ready' | 'offline' | 'error'>(conversationId === null ? 'ready' : 'loading');
  const [attempt, setAttempt] = useState(0);
  const [quota, setQuota] = useState({ remaining: status.remaining ?? null, resetsAt: status.resetsAt ?? null });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  // A ref: two taps in one frame see the same state, and only one may send.
  const sending = useRef(false);
  // The message being sent, or the one that failed: "Thử lại" sends exactly this again (same `clientEventId`).
  const pending = useRef<AiChatBody | null>(null);
  const conversation = useRef(conversationId);
  const gone = useRef<AbortController | null>(null);
  const handlers = useRef(on);
  useEffect(() => {
    handlers.current = on;
  });

  // Leaving the screen gives up the request and the read (the turn, once rag-api was called, stays charged: §4).
  useEffect(() => {
    const controller = new AbortController();
    gone.current = controller;
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (conversationId === null) return;
    const controller = new AbortController();
    readConversation(session, conversationId, controller.signal)
      .then((messages) => {
        if (controller.signal.aborted) return;
        // A turn made on this screen stays, below the history, and is the one shown: the history's copy of it (its
        // answer by id, and the question before that answer) may be the placeholder stored while it was written.
        setBubbles((now) => {
          const local = now.filter((bubble) => !bubble.key.startsWith('m'));
          const mine = new Set(local.flatMap((bubble) => bubble.messageId ?? []));
          const older = messages.filter((message, index) => !mine.has(message.id) && !mine.has(messages[index + 1]?.id ?? 0));
          return [...older.map(fromHistory), ...local];
        });
        setHistory('ready');
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        askConsentIfRequired(error);
        setHistory(error instanceof NetworkError ? 'offline' : 'error');
      });
    return () => controller.abort();
  }, [session, conversationId, attempt]);

  const run = useCallback(
    async (body: AiChatBody) => {
      const signal = gone.current?.signal;
      if (!signal || sending.current) return;
      sending.current = true;
      setBusy(true);
      setNotice(null);
      const key = `a${body.clientEventId}`;
      const put = (change: (bubble: Bubble) => Bubble) => setBubbles((now) => now.map((bubble) => (bubble.key === key ? change(bubble) : bubble)));
      setBubbles((now) => [...now.filter((bubble) => bubble.key !== key), { key, role: 'model', text: '', at: new Date().toISOString(), typing: true }]);
      const settle = (answer: Pick<AiChatAnswer, 'conversationId' | 'messageId' | 'remaining' | 'resetsAt'>) => {
        conversation.current = answer.conversationId;
        put((bubble) => ({ ...bubble, messageId: answer.messageId }));
        setQuota({ remaining: answer.remaining, resetsAt: answer.resetsAt });
      };
      try {
        const answer = await sendChat(session, body, { meta: settle, delta: (text) => put((bubble) => ({ ...bubble, text: bubble.text + text, typing: false })) }, signal);
        pending.current = null;
        settle(answer);
        put((bubble) => ({ ...bubble, text: answer.text, typing: false, incomplete: answer.incomplete, outOfCurriculum: answer.outOfCurriculum, sources: sourceLabels(answer.citations), fresh: true }));
      } catch (error) {
        if (signal.aborted) return;
        setBubbles((now) => now.filter((bubble) => bubble.key !== key));
        askConsentIfRequired(error);
        const refusal = refusalOf(error);
        if (refusal.kind === 'leave') handlers.current.leave();
        // 401: the session screen takes over.
        else if (refusal.kind === 'silent') return;
        else if (refusal.kind === 'quota') {
          // Refused, not asked: the question leaves the log with it.
          pending.current = null;
          setBubbles((now) => now.filter((bubble) => bubble.key !== `q${body.clientEventId}`));
          setQuota((now) => ({ remaining: 0, resetsAt: refusal.resetsAt ?? now.resetsAt }));
        } else if (refusal.kind === 'again') {
          // The event is spent (§4): the question goes back to the input and leaves as a new one.
          pending.current = null;
          setBubbles((now) => now.filter((bubble) => bubble.key !== `q${body.clientEventId}`));
          handlers.current.restore(body.message);
          setNotice(refusal);
        } else setNotice(refusal);
      } finally {
        sending.current = false;
        setBusy(false);
      }
    },
    [session],
  );

  /** `false`: nothing was sent (empty, or a send is on its way). */
  const send = (text: string): boolean => {
    const message = text.trim();
    if (sending.current || message === '') return false;
    // A new message is a new event; only "Thử lại" repeats one.
    const body: AiChatBody = { clientEventId: newIdempotencyKey(), message, ...(conversation.current === null ? {} : { conversationId: conversation.current }) };
    // A question that failed and was not retried gives way to this one: it was never asked.
    const stale = pending.current ? `q${pending.current.clientEventId}` : null;
    pending.current = body;
    setBubbles((now) => [...now.filter((bubble) => bubble.key !== stale), { key: `q${body.clientEventId}`, role: 'user', text: message, at: new Date().toISOString() }]);
    void run(body);
    return true;
  };

  const retry = () => {
    if (pending.current) void run(pending.current);
  };

  return { bubbles, history, reload: () => (setHistory('loading'), setAttempt((value) => value + 1)), quota, notice, busy, send, retry };
}

/** One conversation with the assistant (M7.4d3 Pha A; chat-spec §4, §6.1). */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AiChatAnswer, AiChatBody, AiChatContext, AiFeedbackBody, AiFeedbackRating, AiMessage, AiNextAction, AiStatus } from '../api/ai-contract';
import { askConsentIfRequired } from '../auth/app-session';
import { NetworkError } from '../auth/session';
import { useSession } from '../auth/session-context';
import { newIdempotencyKey } from '../placement/placement-model';
import { readMessages, saveFeedback, sendChat } from './ai-api';
import { CHAT, namedSources, refusalOf, type NamedSource, type Refusal } from './ai-model';

export type Bubble = {
  key: string;
  role: 'user' | 'model';
  text: string;
  at: string;
  typing?: boolean;
  incomplete?: boolean;
  outOfCurriculum?: boolean;
  sources?: NamedSource[];
  /** Answered on this screen just now: read out, unlike what was loaded from the history. */
  fresh?: boolean;
  /** The stored answer of a turn made on this screen: the history has the turn once it has this id. */
  messageId?: number;
  /** The learner's own rating of this answer (history, or given here). */
  rating?: AiFeedbackRating | null;
  /** Next steps of a coach answer; not stored, so only on the answer as it arrives (§6.1). */
  actions?: AiNextAction[];
};
type Notice = Extract<Refusal, { text: string }>;

const fromHistory = (message: AiMessage): Bubble => ({
  key: `m${message.id}`,
  role: message.role,
  text: message.text,
  at: message.createdAt,
  incomplete: message.incomplete,
  outOfCurriculum: message.outOfCurriculum,
  sources: namedSources(message.citations),
  ...(message.role === 'model' ? { messageId: message.id, rating: message.feedbackRating } : {}),
});

/**
 * A page of the history without the turns made on this screen: the stored copy of such a turn is its answer (by id)
 * and the question right before that answer, and the bubbles made here are the ones shown.
 */
const notMadeHere = (messages: readonly AiMessage[], local: readonly Bubble[]) => {
  const mine = new Set(local.flatMap((bubble) => bubble.messageId ?? []));
  return messages.filter((message, index) => !mine.has(message.id) && !mine.has(messages[index + 1]?.id ?? 0));
};

export function useChat(
  conversationId: number | null,
  status: AiStatus,
  on: { leave: () => void; missing: () => void; restore: (text: string) => void },
  /** "Hỏi AI" about one question: goes with every turn sent from this screen (§6.1). */
  sticky?: AiChatContext,
) {
  const session = useSession();
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [history, setHistory] = useState<'loading' | 'ready' | 'offline' | 'error'>(conversationId === null ? 'ready' : 'loading');
  const [attempt, setAttempt] = useState(0);
  // Messages older than the ones shown: the cursor of the page before them (null: none), and how reading it goes.
  const [before, setBefore] = useState<number | null>(null);
  const [older, setOlder] = useState<'idle' | 'loading' | 'failed'>('idle');
  const reading = useRef(false);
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
    readMessages(session, conversationId, controller.signal)
      .then(({ items: messages, nextCursor }) => {
        if (controller.signal.aborted) return;
        setBefore(nextCursor);
        setOlder('idle');
        // A turn made on this screen stays, below the history, and is the one shown: the history's copy of it (its
        // answer by id, and the question before that answer) may be the placeholder stored while it was written.
        setBubbles((now) => {
          const local = now.filter((bubble) => !bubble.key.startsWith('m'));
          return [...notMadeHere(messages, local).map(fromHistory), ...local];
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
        // The history may already show this turn (stored before its answer got through): this bubble takes its place.
        setBubbles((now) => {
          const copy = now.findIndex((bubble) => bubble.key === `m${answer.messageId}`);
          const asked = copy > 0 && now[copy - 1].role === 'user' && now[copy - 1].key.startsWith('m') ? copy - 1 : copy;
          return (copy < 0 ? now : now.filter((_, index) => index !== copy && index !== asked)).map((bubble) => (bubble.key === key ? { ...bubble, messageId: answer.messageId } : bubble));
        });
        setQuota({ remaining: answer.remaining, resetsAt: answer.resetsAt });
      };
      try {
        const answer = await sendChat(session, body, { meta: settle, delta: (text) => put((bubble) => ({ ...bubble, text: bubble.text + text, typing: false })) }, signal);
        pending.current = null;
        settle(answer);
        put((bubble) => ({ ...bubble, text: answer.text, typing: false, incomplete: answer.incomplete, outOfCurriculum: answer.outOfCurriculum, sources: namedSources(answer.citations), fresh: true, rating: null, actions: answer.nextActions }));
      } catch (error) {
        if (signal.aborted) return;
        setBubbles((now) => now.filter((bubble) => bubble.key !== key));
        askConsentIfRequired(error);
        const refusal = refusalOf(error);
        if (refusal.kind === 'leave') handlers.current.leave();
        // Deleted elsewhere: nothing here can be retried.
        else if (refusal.kind === 'missing') handlers.current.missing();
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
        } else {
          if (refusal.kind === 'note' || refusal.kind === 'tutor') {
            // Refused for what it was about, not for when: nothing to retry, and the question was not asked.
            pending.current = null;
            setBubbles((now) => now.filter((bubble) => bubble.key !== `q${body.clientEventId}`));
            // What the learner typed goes back to the input; the ready sentence of "Nhận xét" and a roleplay scenario do not.
            const ready = body.context?.type === 'roleplay' ? body.context.scenario : body.context?.type === 'coach_review' ? CHAT.coachMessage : null;
            if (body.message !== ready) handlers.current.restore(body.message);
          }
          setNotice(refusal);
        }
      } finally {
        sending.current = false;
        setBusy(false);
      }
    },
    [session],
  );

  /** `false`: nothing was sent (empty, or a send is on its way). */
  /** `once`: the context that opens a roleplay or coach conversation; the turns after it carry none. */
  const send = (text: string, once?: AiChatContext): boolean => {
    const message = text.trim();
    if (sending.current || message === '') return false;
    // A new message is a new event; only "Thử lại" repeats one.
    // A message typed after the opening turn of a roleplay or coach conversation failed still opens that conversation.
    const context = once ?? (conversation.current === null ? pending.current?.context : undefined) ?? sticky;
    const body: AiChatBody = { clientEventId: newIdempotencyKey(), message, ...(conversation.current === null ? {} : { conversationId: conversation.current }), ...(context ? { context } : {}) };
    // A question that failed and was not retried gives way to this one: it was never asked.
    const stale = pending.current ? `q${pending.current.clientEventId}` : null;
    pending.current = body;
    setBubbles((now) => [...now.filter((bubble) => bubble.key !== stale), { key: `q${body.clientEventId}`, role: 'user', text: message, at: new Date().toISOString() }]);
    void run(body);
    return true;
  };

  const rating = useRef(new Set<number>());
  /** One write per answer at a time; shown at once, and back to what it was when the server refuses (as the switches of Hồ sơ). */
  const rate = async (messageId: number, feedback: AiFeedbackBody): Promise<'saved' | 'failed' | 'busy'> => {
    if (rating.current.has(messageId)) return 'busy';
    rating.current.add(messageId);
    const show = (value: AiFeedbackRating | null | undefined) => setBubbles((now) => now.map((bubble) => (bubble.messageId === messageId && bubble.role === 'model' ? { ...bubble, rating: value } : bubble)));
    const before = bubbles.find((bubble) => bubble.messageId === messageId)?.rating;
    show(feedback.rating);
    try {
      show(await saveFeedback(session, messageId, feedback));
      return 'saved';
    } catch (error) {
      askConsentIfRequired(error);
      show(before);
      return 'failed';
    } finally {
      rating.current.delete(messageId);
    }
  };

  const retry = () => {
    if (pending.current) void run(pending.current);
  };

  /** The page before the oldest message shown; what is shown stays, whatever comes of it. One read at a time. */
  const readOlder = async () => {
    const signal = gone.current?.signal;
    if (conversationId === null || before === null || reading.current || !signal) return;
    reading.current = true;
    setOlder('loading');
    try {
      const page = await readMessages(session, conversationId, signal, before);
      if (signal.aborted) return;
      // Older than everything shown, so it goes first; a message already here (by id) is not shown twice.
      setBubbles((now) => {
        const have = new Set(now.map((bubble) => bubble.key));
        const local = now.filter((bubble) => !bubble.key.startsWith('m'));
        return [...notMadeHere(page.items, local).map(fromHistory).filter((bubble) => !have.has(bubble.key)), ...now];
      });
      setBefore(page.nextCursor);
      setOlder('idle');
    } catch (error) {
      if (signal.aborted) return;
      askConsentIfRequired(error);
      setOlder('failed');
    } finally {
      reading.current = false;
    }
  };

  return { bubbles, history, reload: () => (setHistory('loading'), setAttempt((value) => value + 1)), quota, notice, busy, send, retry, rate, older: before === null ? null : older, readOlder };
}

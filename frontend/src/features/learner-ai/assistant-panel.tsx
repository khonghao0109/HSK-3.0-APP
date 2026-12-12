'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from 'react';

import { Icon } from '@/components/ui/icon';
import { useLearnerToast } from '@/features/learner-shell/learner-toast';
import { ErrorState, LoadingState, loadErrorKind } from '@/components/ui/state';

import {
  AI_CHAT,
  AI_CREATED,
  AI_TEXT,
  type ChatStatus,
  type Message,
  type NextAction,
  pausedText,
  readMessagesPage,
  readStatus,
  refusalOf,
  timeOf,
  turnsText,
} from './ai-values';
import { useAiChat } from './use-ai-chat';
import { useLiveAnnouncer } from './live-announcer';
import { type AiPages, useAiPages } from './use-ai-pages';
import { AiFeedback } from './ai-feedback';
import type { AiAsk, AiChatContext } from './ai-ask';

const AVATAR = '/images/learner/assistant-avatar.png';
const NEW = '/learn/assistant/new';
const WIDE = '(min-width: 1024px)';
const watchWide = (change: () => void) => {
  const query = window.matchMedia?.(WIDE);
  query?.addEventListener('change', change);
  return () => query?.removeEventListener('change', change);
};
// The server renders the narrow page: no chat until the client knows (Q415).
const isWide = () => window.matchMedia?.(WIDE).matches ?? false;
const notWide = () => false;

/** M7.4d2: the chat panel. `new`: a chat without an id yet; null: idle. */
export function AssistantPanel({
  conversationId,
  ask,
}: {
  conversationId: number | 'new' | null;
  /** "Hỏi AI" (Q388, Q408): only for the new chat the page was opened with. */
  ask?: AiAsk;
}) {
  const live = useLiveAnnouncer();
  const pathname = usePathname();
  const wide = useSyncExternalStore(watchWide, isWide, notWide);
  // A new chat keeps its key while its URL moves to /<id> (replaceState);
  // coming back to /new starts another one.
  const [fresh, setFresh] = useState({ at: pathname, n: 0 });
  if (pathname !== fresh.at)
    setFresh({ at: pathname, n: fresh.n + (pathname === NEW ? 1 : 0) });
  // History back/forward to a replaced URL restores the page it came from
  // (Next keeps the tree in history.state): the URL says what to show.
  const [made, setMade] = useState<number | null>(null);
  const url = Number(/^\/learn\/assistant\/(\d+)$/u.exec(pathname)?.[1]);
  const shown =
    url && url !== made
      ? url
      : (conversationId ?? (wide || url ? 'new' : null));
  const created = (id: number) => {
    setMade(id);
    window.history.replaceState(null, '', `/learn/assistant/${id}`);
    window.dispatchEvent(new CustomEvent(AI_CREATED, { detail: id }));
  };
  const [status, setStatus] = useState<ChatStatus>({});
  const asked = useRef(false);
  const chat = shown !== null;
  useEffect(() => {
    if (!chat || asked.current) return;
    asked.current = true;
    fetch('/api/learner/ai/status', { cache: 'no-store' })
      .then((response) => response.json())
      .then((body: unknown) => {
        // Only a pause still running is shown.
        const { pausedUntil, ...read } = readStatus(body);
        setStatus(
          pausedUntil && Date.parse(pausedUntil) > Date.now()
            ? { ...read, pausedUntil }
            : read,
        );
      })
      .catch(() => undefined);
  }, [chat]);

  const props = { status, announce: live.announce, wide };
  return (
    <section
      className={`ast-panel${chat ? '' : ' is-idle'}`}
      aria-labelledby="ast-panel-title"
    >
      {chat &&
        (ask ? (
          <Link className="ast-back ast-back--ask" href={ask.back}>
            <Icon name="arrow-left" />
            {AI_CHAT.backToQuestion}
          </Link>
        ) : (
          <Link className="ast-back" href="/learn/assistant">
            <Icon name="arrow-left" />
            {AI_TEXT.back}
          </Link>
        ))}
      <header className="ast-head">
        <img
          className="ast-head__avatar"
          src={AVATAR}
          alt=""
          width={40}
          height={40}
        />
        <h2 id="ast-panel-title" className="ast-h2">
          {AI_TEXT.assistant}
        </h2>
      </header>
      {live.region}
      {shown === null ? (
        <p className="ast-idle">{AI_TEXT.emptyText}</p>
      ) : shown === 'new' ? (
        <Chat
          key={`new${fresh.n}`}
          id={null}
          history={null}
          created={created}
          ask={ask}
          {...props}
        />
      ) : (
        <Saved key={shown} id={shown} {...props} />
      )}
    </section>
  );
}

type ChatProps = {
  status: ChatStatus;
  announce: (text: string) => void;
  created?: (id: number) => void;
  wide: boolean;
};

function Saved({ id, ...props }: ChatProps & { id: number }) {
  const { state, load, more } = useAiPages(
    `/api/learner/ai/conversations/${id}/messages?order=desc&limit=20`,
    readMessagesPage,
    true,
  );
  if (state.phase === 'gone') return <Gone />;
  if (state.phase === 'error')
    return <ErrorState kind={loadErrorKind()} onRetry={() => void load()} />;
  return <Chat id={id} history={{ state, more }} {...props} />;
}

const Gone = () => (
  <p className="ast-error" role="alert">
    {AI_TEXT.gone}
  </p>
);

function Chat({
  id,
  history,
  status,
  announce,
  wide,
  created = () => undefined,
  ask,
}: ChatProps & {
  id: number | null;
  history: { state: AiPages<Message>; more: () => Promise<void> } | null;
  ask?: AiAsk;
}) {
  const [text, setText] = useState('');
  const [gone, setGone] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const chat = useAiChat(
    id,
    {
      created,
      missing: () => setGone(true),
      restore: setText,
    },
    status,
    ask?.context,
  );
  const log = useRef<HTMLDivElement>(null);
  const heightBefore = useRef<number | null>(null);
  const items = history?.state.items;

  // Older messages go on top: keep what the learner was reading in place.
  useLayoutEffect(() => {
    const element = log.current;
    if (!element) return;
    element.scrollTop =
      heightBefore.current === null
        ? element.scrollHeight
        : element.scrollTop + element.scrollHeight - heightBefore.current;
    heightBefore.current = null;
  }, [items, chat.turns]);

  // The finished answer is read once, not every delta.
  const wasBusy = useRef(false);
  useEffect(() => {
    const last = chat.turns.at(-1);
    if (wasBusy.current && !chat.busy && last?.role === 'model' && last.text)
      announce(last.text);
    wasBusy.current = chat.busy;
  }, [chat.busy, chat.turns, announce]);

  if (gone) return <Gone />;

  const older = () => {
    heightBefore.current = log.current?.scrollHeight ?? null;
    void history?.more();
  };
  const submit = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (chat.send(text)) {
      announce(text.trim());
      setText('');
    }
    field.current?.focus();
  };
  const { notice, quota } = chat;
  const retry = (
    <button className="btn btn--primary" type="button" onClick={chat.retry}>
      {AI_TEXT.retry}
    </button>
  );
  // Like mobile: no turns left on open (or after the last answer) stops the composer.
  const spent =
    quota.remaining === 0 && !chat.busy
      ? refusalOf(
          'AI_DAILY_QUOTA_EXCEEDED',
          { resetsAt: quota.resetsAt ?? undefined },
          quota.limit,
        )
      : null;
  // Q406: only the newest answer is rated, once it is whole (not while one is written).
  const newest = chat.busy
    ? undefined
    : [...(items ?? []), ...chat.turns]
        .filter((m) => m.role === 'model')
        .at(-1);
  const feedback = (
    message: object,
    messageId: number | undefined,
    saved: Message['rating'],
  ) =>
    message === newest && messageId && !newest.incomplete ? (
      <AiFeedback key={messageId} messageId={messageId} saved={saved} />
    ) : null;
  // Q437: the answer being written gets no "Sao chép" yet.
  const writing = chat.busy ? chat.turns.at(-1) : undefined;
  const block =
    notice?.kind === 'quota' || notice?.kind === 'off'
      ? notice
      : spent?.kind === 'quota'
        ? spent
        : null;

  return (
    <>
      <div
        ref={log}
        className="ast-log"
        role="log"
        aria-live="off"
        aria-label={AI_TEXT.log}
        // W-29: keyboard users scroll the history (ring in assistant.css).
        tabIndex={0}
      >
        {history?.state.phase === 'loading' && (
          <LoadingState label={AI_TEXT.loadingChat} />
        )}
        {history?.state.more === 'error' && (
          <ErrorState kind={loadErrorKind()} onRetry={older} />
        )}
        {history &&
          history.state.next !== null &&
          history.state.more !== 'error' && (
            <button
              className="ast-more"
              type="button"
              disabled={history.state.more === 'busy'}
              onClick={older}
            >
              {AI_TEXT.older}
            </button>
          )}
        {ask ? (
          <>
            <p className="ast-asking">
              {ask.kind === 'exam'
                ? AI_CHAT.asking(ask.n)
                : AI_CHAT.askingExercise(ask.n)}
            </p>
            {chat.turns.length === 0 && !block && !status.pausedUntil && (
              <div className="ast-suggest">
                {AI_CHAT.suggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    className="btn btn--outline"
                    type="button"
                    onClick={() => {
                      if (chat.send(suggestion)) announce(suggestion);
                    }}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          !history &&
          chat.turns.length === 0 && (
            <>
              <p className="ast-idle">{AI_TEXT.emptyText}</p>
              {id === null && !block && !status.pausedUntil && (
                <Starts
                  coach={status.tutorEnabled === true}
                  send={(message, once) => {
                    if (!chat.send(message, once)) return;
                    announce(message);
                    field.current?.focus();
                  }}
                />
              )}
            </>
          )
        )}
        {items?.map((message) =>
          message.role === 'user' ? (
            <Question
              key={message.id}
              text={message.text}
              at={message.createdAt}
            />
          ) : (
            <Answer key={message.id} message={message} finished>
              {feedback(message, message.id, message.rating)}
            </Answer>
          ),
        )}
        {chat.turns.map((turn) =>
          turn.role === 'user' ? (
            <Question key={turn.key} text={turn.text} />
          ) : turn.typing && turn.text === '' ? (
            <Bot key={turn.key} typing>
              <span
                className="ast-typing"
                role="img"
                aria-label={AI_CHAT.typing}
              >
                <i />
                <i />
                <i />
              </span>
            </Bot>
          ) : (
            <Answer key={turn.key} message={turn} finished={turn !== writing}>
              {feedback(turn, turn.messageId, null)}
            </Answer>
          ),
        )}
      </div>
      {status.pausedUntil && (
        <p className="ast-alert">{pausedText(status.pausedUntil)}</p>
      )}
      {notice && !block && 'text' in notice && (
        <div className="ast-alert" role="alert">
          <p>{notice.text}</p>
          {notice.kind === 'retry' && retry}
          {notice.kind === 'tutor' && (
            <Link className="btn btn--primary" href="/learn/profile">
              {notice.button}
            </Link>
          )}
        </div>
      )}
      {block ? (
        <section className="ast-stop" role="alert">
          <h3 className="ast-h2">{block.title}</h3>
          <p>{block.text}</p>
          {block.kind === 'quota' ? (
            ask ? (
              <Link className="btn btn--primary" href={ask.back}>
                {AI_CHAT.backToQuestion}
              </Link>
            ) : (
              // Q416: the list is beside the chat on a wide screen.
              !wide && (
                <Link className="btn btn--primary" href="/learn/assistant">
                  {block.button}
                </Link>
              )
            )
          ) : (
            <div className="ast-stop__actions">
              {retry}
              <Link className="btn btn--outline" href="/learn">
                {block.home}
              </Link>
            </div>
          )}
          <p className="ast-fine">{block.fine}</p>
        </section>
      ) : (
        <>
          {quota.remaining !== null && quota.resetsAt && (
            <p className="ast-limit">
              <Icon name="info" size={16} />
              {turnsText(quota.remaining, quota.limit, quota.resetsAt)}
            </p>
          )}
          <form className="ast-compose" onSubmit={submit} autoComplete="off">
            <label className="sr-only" htmlFor={fieldId}>
              {AI_CHAT.input}
            </label>
            <div className="ast-compose__row">
              <textarea
                ref={field}
                id={fieldId}
                className="input ast-input"
                rows={1}
                maxLength={1000}
                placeholder={AI_CHAT.placeholder}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  )
                    submit(event);
                }}
              />
              <button
                className="btn btn--primary"
                type="submit"
                aria-label={AI_CHAT.sendLabel}
                disabled={chat.busy}
              >
                {AI_CHAT.send}
              </button>
            </div>
            <p className="ast-fine">{AI_CHAT.note}</p>
          </form>
        </>
      )}
    </>
  );
}

/** Mobile `Starts`: open a coach or roleplay conversation (B3). */
function Starts({
  coach,
  send,
}: {
  coach: boolean;
  send: (message: string, once: AiChatContext) => void;
}) {
  const [form, setForm] = useState(false);
  const [scenario, setScenario] = useState('');
  const [empty, setEmpty] = useState(false);
  const fieldId = useId();
  const roleplay = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  useEffect(() => {
    // "Huỷ" gives focus back to the card that opened the form.
    if (!form && cancelled.current) roleplay.current?.focus();
    cancelled.current = false;
  }, [form]);
  const close = () => {
    cancelled.current = true;
    setForm(false);
    setScenario('');
    setEmpty(false);
  };
  const card = (
    icon: string,
    title: string,
    hint: string,
    go: () => void,
    ref?: Ref<HTMLButtonElement>,
  ) => (
    <button
      ref={ref}
      className="ast-start"
      type="button"
      aria-label={`${title}. ${hint}`}
      onClick={go}
    >
      <Icon name={icon} />
      <b>{title}</b>
      <span>{hint}</span>
    </button>
  );
  if (form) {
    const start = () => {
      const s = scenario.trim();
      if (!s) setEmpty(true);
      else send(s, { type: 'roleplay', scenario: s });
    };
    return (
      <div className="ast-scenario">
        <label htmlFor={fieldId}>{AI_CHAT.scenario}</label>
        <textarea
          id={fieldId}
          className="input"
          autoFocus
          aria-invalid={empty || undefined}
          aria-describedby={empty ? `${fieldId}-error` : undefined}
          rows={2}
          maxLength={200}
          placeholder={AI_CHAT.scenarioExample}
          value={scenario}
          onChange={(event) => {
            setScenario(event.target.value);
            setEmpty(false);
          }}
        />
        {empty && (
          <p className="ast-error" id={`${fieldId}-error`} role="alert">
            {AI_CHAT.scenarioEmpty}
          </p>
        )}
        <div className="ast-scenario__actions">
          <button className="btn btn--outline" type="button" onClick={close}>
            {AI_CHAT.cancel}
          </button>
          <button className="btn btn--primary" type="button" onClick={start}>
            {AI_CHAT.start}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="ast-starts">
      {coach &&
        card('sparkles', AI_CHAT.coach, AI_CHAT.coachHint, () =>
          send(AI_CHAT.coachMessage, { type: 'coach_review' }),
        )}
      {card(
        'message-circle',
        AI_CHAT.roleplay,
        AI_CHAT.roleplayHint,
        () => setForm(true),
        roleplay,
      )}
    </div>
  );
}

function Question({ text, at }: { text: string; at?: string }) {
  const Stamp = at ? 'time' : 'span';
  return (
    <div className="ast-msg ast-msg--user">
      <p className="ast-msg__text">{text}</p>
      <Stamp className="ast-msg__sent" dateTime={at}>
        {at && timeOf(at)}
        <Icon name="check" size={16} />
        <span className="sr-only">{AI_TEXT.sent}</span>
      </Stamp>
    </div>
  );
}

function Bot({ typing, children }: { typing?: boolean; children: ReactNode }) {
  return (
    <div className="ast-msg ast-msg--bot">
      <img
        className="ast-msg__avatar"
        src={AVATAR}
        alt=""
        width={36}
        height={36}
      />
      <div className={`ast-bubble${typing ? ' ast-bubble--typing' : ''}`}>
        {children}
      </div>
    </div>
  );
}

function Answer({
  message,
  finished,
  children,
}: {
  message: Pick<
    Message,
    'text' | 'sources' | 'incomplete' | 'outOfCurriculum'
  > & { actions?: NextAction[] };
  /** Finished answers get "Sao chép" (Q437); its outcome is a toast (Q479). */
  finished?: boolean;
  children: ReactNode;
}) {
  const title = useId();
  const toast = useLearnerToast();
  const copy = async () => {
    try {
      // The answer as shown, without its sources; no clipboard throws too.
      await navigator.clipboard.writeText(message.text);
      toast(AI_TEXT.copied);
    } catch {
      toast(AI_TEXT.copyFailed, 'alert');
    }
  };
  return (
    <Bot>
      {message.outOfCurriculum && (
        <span className="ast-tag">{AI_TEXT.outOfCurriculum}</span>
      )}
      <p className="ast-msg__text">{message.text}</p>
      {message.incomplete && <p className="ast-note">{AI_TEXT.incomplete}</p>}
      {message.sources.length > 0 && (
        <div className="ast-src">
          <h3 id={title} className="ast-src__title">
            {AI_TEXT.sources}
          </h3>
          <ul className="ast-src__list" aria-labelledby={title}>
            {message.sources.map((source, index) => (
              <li key={index}>
                {source.href ? (
                  <Link href={source.href}>
                    <b>{source.label}</b>
                    <Icon name="chevron-right" size={16} />
                  </Link>
                ) : (
                  <span>
                    <b>{source.label}</b>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {message.actions && message.actions.length > 0 && (
        <div className="ast-next">
          {message.actions.map((action, index) => (
            <Link key={index} className="btn btn--primary" href={action.href}>
              {action.label}
              <Icon name="arrow-right" size={16} />
            </Link>
          ))}
        </div>
      )}
      {finished && message.text.trim() !== '' ? (
        <div className="ast-tools">
          <button
            className="ast-rate__btn"
            type="button"
            onClick={() => void copy()}
          >
            <Icon name="copy" size={16} />
            {AI_TEXT.copy}
          </button>
          {children}
        </div>
      ) : (
        children
      )}
    </Bot>
  );
}

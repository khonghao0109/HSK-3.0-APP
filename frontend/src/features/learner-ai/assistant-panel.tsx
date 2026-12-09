'use client';

import Link from 'next/link';
import { useLayoutEffect, useRef } from 'react';

import { Icon } from '@/components/ui/icon';

import { AI_TEXT, type Message, readMessagesPage, timeOf } from './ai-values';
import { AiLoadError, useAiPages } from './use-ai-pages';

const AVATAR = '/images/learner/assistant-avatar.png';

/** M7.4d2 A2: the chat panel, read-only history (composer and sending are A3). */
export function AssistantPanel({
  conversationId,
}: {
  conversationId: number | null;
}) {
  return (
    <section
      className={`ast-panel${conversationId === null ? ' is-idle' : ''}`}
      aria-labelledby="ast-panel-title"
    >
      {conversationId !== null && (
        <Link className="ast-back" href="/learn/assistant">
          <Icon name="arrow-left" />
          {AI_TEXT.back}
        </Link>
      )}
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
      {conversationId === null ? (
        <p className="ast-idle">{AI_TEXT.emptyText}</p>
      ) : (
        <Conversation key={conversationId} id={conversationId} />
      )}
    </section>
  );
}

function Conversation({ id }: { id: number }) {
  const { state, load, more } = useAiPages(
    `/api/learner/ai/conversations/${id}/messages?order=desc&limit=20`,
    readMessagesPage,
    true,
  );
  const log = useRef<HTMLDivElement>(null);
  const heightBefore = useRef<number | null>(null);

  // Older messages go on top: keep what the learner was reading in place.
  useLayoutEffect(() => {
    const element = log.current;
    if (!element) return;
    element.scrollTop =
      heightBefore.current === null
        ? element.scrollHeight
        : element.scrollTop + element.scrollHeight - heightBefore.current;
    heightBefore.current = null;
  }, [state.items]);

  const older = () => {
    heightBefore.current = log.current?.scrollHeight ?? null;
    void more();
  };

  if (state.phase === 'gone')
    return (
      <p className="ast-error" role="alert">
        {AI_TEXT.gone}
      </p>
    );
  if (state.phase === 'error')
    return <AiLoadError onRetry={() => void load()} />;
  return (
    <div
      ref={log}
      className="ast-log"
      role="log"
      aria-live="polite"
      aria-label={AI_TEXT.log}
      aria-busy={state.phase === 'loading'}
    >
      {state.more === 'error' && <AiLoadError onRetry={older} />}
      {state.next !== null && state.more !== 'error' && (
        <button
          className="ast-more"
          type="button"
          disabled={state.more === 'busy'}
          onClick={older}
        >
          {AI_TEXT.older}
        </button>
      )}
      {state.items.map((message) =>
        message.role === 'user' ? (
          <div key={message.id} className="ast-msg ast-msg--user">
            <p className="ast-msg__text">{message.text}</p>
            <time dateTime={message.createdAt}>
              {timeOf(message.createdAt)}
              <Icon name="check" size={16} />
              <span className="sr-only">{AI_TEXT.sent}</span>
            </time>
          </div>
        ) : (
          <Answer key={message.id} message={message} />
        ),
      )}
    </div>
  );
}

function Answer({ message }: { message: Message }) {
  const title = `ast-src-${message.id}`;
  return (
    <div className="ast-msg ast-msg--bot">
      <img
        className="ast-msg__avatar"
        src={AVATAR}
        alt=""
        width={36}
        height={36}
      />
      <div className="ast-bubble">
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
      </div>
    </div>
  );
}

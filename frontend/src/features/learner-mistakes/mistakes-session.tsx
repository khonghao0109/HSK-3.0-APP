'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

import { Icon } from '@/components/ui/icon';
import { ErrorState } from '@/components/ui/state';
import { askExerciseHref } from '@/features/learner-ai/ai-ask';
import { AI_CHAT } from '@/features/learner-ai/ai-values';
import {
  DictationExercise,
  DICTATION_MESSAGES,
} from '@/features/learner-lesson/dictation-exercise';
import {
  ArrangeSentence,
  ChoiceText,
  FillBlank,
  PLAYER_MESSAGES,
} from '@/features/learner-lesson/lesson-player';
import {
  buildAnswer,
  matchingProgress,
  newAttemptKey,
  progressClass,
  readDictationMiss,
  withPinyin,
  type DictationMiss,
  type MatchingMove,
  type PlayerAnswer,
  type PlayerInput,
} from '@/features/learner-lesson/lesson-player-model';
import {
  ListeningExercise,
  type ListeningSpeed,
} from '@/features/learner-lesson/listening-exercise';
import { MatchingExercise } from '@/features/learner-lesson/matching-exercise';
import {
  goToConsent,
  isConsentRequiredResponse,
} from '@/lib/api/learner-session-failure';

import { MistakeOptions } from './mistakes-options';
import {
  correctAnswerText,
  readAttemptResult,
  SESSION_TEXT as T,
  type AttemptResult,
  type SessionItem,
} from './mistakes-session-model';
import { MISTAKES_HREF } from './mistakes-values';

const EMPTY_INPUT: PlayerInput = { optionId: null, tokenIds: [], text: '' };

type Pending = { id: number; answer: string; key: string; seconds: number };

/**
 * Ôn câu sai (M3.6 Pha 2b, mẫu mistakes-review.html): one exercise at a time
 * in the player frame. A miss shows the explanation, the authored answer and
 * only Tiếp tục (Q50, Q-G9): no retry in this session.
 */
export function MistakesSession({
  items,
  askAi = false,
}: {
  items: SessionItem[];
  askAi?: boolean;
}) {
  const router = useRouter();
  const total = items.length;
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState<PlayerInput>(EMPTY_INPUT);
  // M3.7: a dictation miss also carries the tone flag and the pinyin.
  const [result, setResult] = useState<
    (AttemptResult & { dictation?: DictationMiss }) | null
  >(null);
  const [skipped, setSkipped] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tally, setTally] = useState({ right: 0, wrong: 0, skipped: 0 });
  const [speed, setSpeed] = useState<ListeningSpeed>('1');

  const busyRef = useRef(false);
  const pendingRef = useRef<Pending | null>(null);
  const shownAtRef = useRef(0);
  const movedRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);

  const item: SessionItem | undefined = items[index];
  const exercise = item?.exercise ?? null;
  const gone =
    item !== undefined &&
    (skipped ||
      exercise === null ||
      exercise.kind === 'unsupported' ||
      exercise.kind === 'speaking');
  const done = index >= total;
  const locked = submitting || result !== null;
  const answer = exercise && !gone ? buildAnswer(exercise, input) : null;

  useEffect(() => {
    shownAtRef.current = Date.now();
    if (movedRef.current) headingRef.current?.focus();
  }, [index]);

  useEffect(() => {
    if (result || skipped) continueRef.current?.focus();
  }, [result, skipped]);

  const submit = async (sent: PlayerAnswer | null = answer) => {
    if (!exercise || !sent || result || busyRef.current) return;
    busyRef.current = true;
    setSubmitting(true);
    setError(null);
    const serialized = JSON.stringify(sent);
    let pending = pendingRef.current;
    // A resend of the same answer keeps its key (idempotent retry).
    if (
      !pending ||
      pending.id !== exercise.id ||
      pending.answer !== serialized
    ) {
      pending = {
        id: exercise.id,
        answer: serialized,
        key: newAttemptKey(),
        seconds: Math.min(
          86_400,
          Math.round((Date.now() - shownAtRef.current) / 1000),
        ),
      };
      pendingRef.current = pending;
    }
    try {
      const response = await fetch(
        `/api/learner/exercises/${String(exercise.id)}/attempts`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'idempotency-key': pending.key,
          },
          body: JSON.stringify({
            answer: sent,
            durationSeconds: pending.seconds,
          }),
        },
      );
      if (isConsentRequiredResponse(response)) return goToConsent();
      if (response.status === 401 || response.status === 403) {
        return router.replace('/sign-in');
      }
      const body: unknown = await response.json().catch(() => null);
      // Gone (404) or its lesson cannot take attempts now (409).
      if (response.status === 404 || response.status === 409) {
        pendingRef.current = null;
        setSkipped(true);
      } else {
        const checked =
          response.status === 200 ? readAttemptResult(body) : null;
        // Not graded any more: neither right nor wrong, so pass over it.
        if (checked?.correct === null) {
          pendingRef.current = null;
          setSkipped(true);
        } else if (checked) {
          pendingRef.current = null;
          setResult({ ...checked, dictation: readDictationMiss(body) });
        } else {
          setError(PLAYER_MESSAGES.submitFailed);
        }
      }
    } catch {
      setError(PLAYER_MESSAGES.submitFailed);
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const next = () => {
    setTally((value) =>
      gone
        ? { ...value, skipped: value.skipped + 1 }
        : result?.correct
          ? { ...value, right: value.right + 1 }
          : { ...value, wrong: value.wrong + 1 },
    );
    movedRef.current = true;
    pendingRef.current = null;
    setIndex((value) => value + 1);
    setInput(EMPTY_INPUT);
    setResult(null);
    setSkipped(false);
    setError(null);
  };

  const choose = (optionId: string) => {
    if (!exercise || locked) return;
    setInput((value) => ({ ...value, optionId }));
    void submit(buildAnswer(exercise, { ...input, optionId }));
  };

  const addMove = (move: MatchingMove) => {
    if (locked || exercise?.kind !== 'matching') return;
    const moves = [...(input.moves ?? []), move];
    setInput((value) => ({ ...value, moves }));
    const complete = buildAnswer(exercise, { ...input, moves });
    if (complete) void submit(complete);
  };

  const onTextKeyDown = (
    event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    // keyCode 229: WebKit sends the Enter that commits an IME candidate after compositionend.
    if (
      event.key === 'Enter' &&
      !event.nativeEvent.isComposing &&
      event.nativeEvent.keyCode !== 229
    ) {
      event.preventDefault();
      void submit();
    }
  };

  const wrong = result !== null && !result.correct;
  const answerText =
    wrong && exercise && result.correctAnswer
      ? correctAnswerText(exercise, result.correctAnswer)
      : null;
  const miss = exercise?.kind === 'dictation' ? result?.dictation : undefined;
  const toneLine = miss?.toneMismatch ? DICTATION_MESSAGES.toneMismatch : null;
  const answerPinyin = miss?.pinyin ?? null;
  const answerLabel =
    exercise?.kind === 'arrange_sentence' ? T.rightSentence : T.rightAnswer;
  const wrongTitle =
    exercise?.kind === 'matching'
      ? PLAYER_MESSAGES.matchingDoneTitle(
          matchingProgress(input.moves ?? []).mistakes,
        )
      : PLAYER_MESSAGES.wrongTitle;
  const correctText =
    exercise?.kind === 'matching'
      ? PLAYER_MESSAGES.matchingCorrectText(exercise.pairs.length)
      : PLAYER_MESSAGES.correctText;
  const choices =
    exercise?.kind === 'mcq' || exercise?.kind === 'listening'
      ? exercise.options
      : null;
  const sendsItself = choices !== null || exercise?.kind === 'matching';
  const shown = done ? total : index + 1;
  const answered = done ? total : index + (result || gone ? 1 : 0);
  const asking =
    askAi &&
    wrong &&
    exercise?.kind !== 'matching' &&
    result.attemptId !== undefined;
  const announcement = result
    ? result.correct
      ? `${PLAYER_MESSAGES.correctTitle}. ${correctText}`
      : [
          wrongTitle,
          toneLine,
          result.explanation,
          answerText &&
            `${answerLabel}: ${withPinyin(answerText, answerPinyin)}`,
        ]
          .filter(Boolean)
          .join('. ')
    : skipped
      ? T.skipped
      : submitting && sendsItself
        ? PLAYER_MESSAGES.grading
        : '';

  const options = choices && (
    <MistakeOptions
      // G4: a new exercise starts its own roving focus (lesson-player resets it in next()).
      key={item?.id}
      options={choices}
      picked={input.optionId}
      result={result}
      busy={submitting}
      onChoose={choose}
    />
  );

  return (
    <div className="ex mk-session">
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      <header className="m02-head m02-bar ex-bar">
        <Link className="icon-btn" href={MISTAKES_HREF} aria-label={T.exit}>
          <Icon name="x" />
        </Link>
        <div className="ex-track">
          <h1 className="m02-bar__title">{T.title}</h1>
          {total > 0 && (
            <Progress
              className="ex-progress--web w-only"
              done={answered}
              total={total}
            />
          )}
        </div>
        {total > 0 && (
          <p className="m02-bar__count" aria-label={T.position(shown, total)}>
            {`${String(shown)}/${String(total)}`}
          </p>
        )}
      </header>

      <main className="m02-sheet ex-body">
        {item && !done && <p className="pq-kicker w-only">{item.kicker}</p>}
        {total > 0 && (
          <Progress className="m-only" done={answered} total={total} />
        )}

        {done && (
          <section className="ex-done" aria-labelledby="ex-q">
            <h2
              className="ex-done__title"
              id="ex-q"
              ref={headingRef}
              tabIndex={-1}
            >
              {total === 0 ? T.empty : T.doneTitle(total)}
            </h2>
            {total > 0 && (
              <p className="mk-done__text">
                {T.doneText(tally.right, tally.wrong, tally.skipped)}
              </p>
            )}
            <Link className="lesson-cta" href={MISTAKES_HREF}>
              {T.back}
            </Link>
          </section>
        )}

        {gone && (
          <section className="ex-soon" aria-labelledby="ex-q">
            <h2
              className="ex-soon__title"
              id="ex-q"
              ref={headingRef}
              tabIndex={-1}
            >
              {exercise?.kind === 'unsupported'
                ? PLAYER_MESSAGES.soon
                : T.skipped}
            </h2>
            <button
              className="m02-feedback__btn"
              type="button"
              ref={continueRef}
              onClick={next}
            >
              {T.next}
            </button>
          </section>
        )}

        {!gone && exercise?.kind === 'mcq' && (
          <>
            <h2 className="pr-q" id="ex-q" ref={headingRef} tabIndex={-1}>
              {exercise.prompt}
            </h2>
            {options}
          </>
        )}
        {!gone && exercise?.kind === 'listening' && (
          <ListeningExercise
            key={exercise.id}
            prompt={exercise.prompt}
            media={exercise.media}
            headingRef={headingRef}
            speed={speed}
            onSpeedChange={setSpeed}
          >
            {options}
          </ListeningExercise>
        )}
        {!gone && exercise?.kind === 'arrange_sentence' && (
          <ArrangeSentence
            key={exercise.id}
            prompt={exercise.prompt}
            tokens={exercise.tokens}
            tokenIds={input.tokenIds}
            locked={locked}
            result={result}
            headingRef={headingRef}
            onAdd={(id) => {
              if (locked) return;
              setInput((value) => ({
                ...value,
                tokenIds: value.tokenIds.includes(id)
                  ? value.tokenIds
                  : [...value.tokenIds, id],
              }));
            }}
            onRemove={(id) => {
              if (locked) return;
              setInput((value) => ({
                ...value,
                tokenIds: value.tokenIds.filter((tokenId) => tokenId !== id),
              }));
            }}
          />
        )}
        {!gone && exercise?.kind === 'fill_blank' && (
          <FillBlank
            key={exercise.id}
            prompt={exercise.prompt}
            text={input.text}
            locked={locked}
            headingRef={headingRef}
            onChange={(text) => setInput((value) => ({ ...value, text }))}
            onKeyDown={onTextKeyDown}
          />
        )}
        {!gone && exercise?.kind === 'dictation' && (
          <DictationExercise
            key={exercise.id}
            prompt={exercise.prompt}
            media={exercise.media}
            inputMode={exercise.inputMode}
            text={input.text}
            locked={locked}
            headingRef={headingRef}
            speed={speed}
            onSpeedChange={setSpeed}
            onChange={(text) => setInput((value) => ({ ...value, text }))}
            onKeyDown={onTextKeyDown}
          />
        )}
        {!gone && exercise?.kind === 'matching' && (
          <MatchingExercise
            key={exercise.id}
            prompt={exercise.prompt}
            pairs={exercise.pairs}
            rightOrder={exercise.rightOrder}
            moves={input.moves ?? []}
            locked={locked}
            headingRef={headingRef}
            onMove={addMove}
          />
        )}

        {wrong && (
          <>
            <div className="mk-result">
              <Icon name="info" />
              <p>
                <b>{wrongTitle}</b>
                {toneLine && ` ${toneLine}`}
                {result.explanation && ` ${result.explanation}`}
                {answerText && (
                  <span className="mk-result__answer">
                    {`${answerLabel}: `}
                    <ChoiceText text={answerText} />
                    {answerPinyin && (
                      <span lang="zh-Latn-pinyin">{` (${answerPinyin})`}</span>
                    )}
                  </span>
                )}
              </p>
            </div>
            <div className="mk-callout">
              <Icon name="lightbulb" />
              <p>{T.later}</p>
            </div>
          </>
        )}
      </main>

      {!done && !gone && (
        <footer className="ex-foot">
          <div>
            {result?.correct === true && (
              <div className="m02-feedback">
                <Icon
                  name="check-circle"
                  className="m02-feedback__icon m02-feedback__icon--ok"
                />
                <div className="grow">
                  <p className="m02-feedback__title">
                    {PLAYER_MESSAGES.correctTitle}
                  </p>
                  <p className="m02-feedback__text">{correctText}</p>
                </div>
                <button
                  className="m02-feedback__btn"
                  type="button"
                  ref={continueRef}
                  onClick={next}
                >
                  {T.next}
                </button>
              </div>
            )}
            {wrong && (
              <div className="mk-actions">
                <Link
                  className="btn btn--outline mk-actions__back"
                  href={MISTAKES_HREF}
                >
                  {T.back}
                </Link>
                {asking &&
                  result.attemptId !== undefined &&
                  item?.number != null && (
                    <Link
                      className="btn btn--outline"
                      // G5: "Câu N" of the lesson; Quay lại comes back here.
                      href={askExerciseHref(
                        result.attemptId,
                        item.number,
                        item.lessonId,
                        MISTAKES_HREF,
                      )}
                      aria-label={AI_CHAT.askAiAbout(item.number)}
                    >
                      <Icon name="sparkles" />
                      {AI_CHAT.askAi}
                    </Link>
                  )}
                <button
                  className="btn btn--primary mk-actions__next"
                  type="button"
                  ref={continueRef}
                  onClick={next}
                >
                  {T.next}
                  <Icon name="arrow-right" />
                </button>
              </div>
            )}
            {error && (
              <p className="ex-error" role="alert">
                {error}
              </p>
            )}
          </div>
          {!result && (!sendsItself || error) && (
            <button
              className="ex-check"
              type="button"
              aria-disabled={
                answer !== null && !submitting ? undefined : 'true'
              }
              aria-busy={submitting || undefined}
              onClick={() => void submit()}
            >
              {sendsItself && !submitting
                ? 'Thử lại'
                : submitting
                  ? 'Đang kiểm tra…'
                  : 'Xác nhận'}
            </button>
          )}
        </footer>
      )}
    </div>
  );
}

function Progress({
  className,
  done,
  total,
}: {
  className: string;
  done: number;
  total: number;
}) {
  return (
    <div
      className={`progress ex-progress ${className}`}
      role="progressbar"
      aria-label={T.progress}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      <span className={progressClass(done, total)} />
    </div>
  );
}

/** The queue could not be read: Q436 sentences, Thử lại reloads the page. */
export function MistakesSessionError({ status }: { status: number }) {
  const router = useRouter();
  return (
    <div className="ex mk-session">
      <header className="m02-head m02-bar ex-bar">
        <Link className="icon-btn" href={MISTAKES_HREF} aria-label={T.exit}>
          <Icon name="x" />
        </Link>
        <div className="ex-track">
          <h1 className="m02-bar__title">{T.title}</h1>
        </div>
      </header>
      <main className="m02-sheet ex-body">
        <ErrorState
          kind={status >= 500 ? 'server' : 'load'}
          code={status >= 500 ? String(status) : undefined}
          onRetry={() => router.refresh()}
        />
      </main>
    </div>
  );
}

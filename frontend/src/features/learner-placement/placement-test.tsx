'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { isLetterOnlyOption } from '@/features/learner-exam/option-label';
import {
  ArrangeSentence,
  ChoiceText,
  FillBlank,
} from '@/features/learner-lesson/lesson-player';
import { hasHan } from '@/features/learner-lesson/lesson-player-model';
import { useRadioGroup } from '@/features/onboarding/use-radio-group';
import { goToConsent } from '@/lib/api/learner-session-failure';

import {
  EMPTY_DRAFT,
  PLACEMENT_RESULT_HREF,
  PLACEMENT_SKILL_LABELS,
  buildPlacementAnswer,
  placementOptions,
  placementProgress,
  placementPrompt,
  type PlacementDraft,
  type PlacementQuestion,
  type PlacementView,
} from './placement-model';
import {
  placementTransport,
  type PlacementFailure,
} from './placement-transport';

const TITLE = 'Bài kiểm tra xếp trình độ';
const QUIT_TITLE = 'Thoát bài kiểm tra?';
const QUIT_BODY =
  'Kết quả các câu đã làm sẽ không được lưu. Bạn có thể làm lại bất cứ lúc nào.';
const QUIT_FAILED = 'Chưa thoát được. Kiểm tra mạng rồi thử lại.';
const START_FAILED = 'Chưa tải được bài kiểm tra. Kiểm tra mạng rồi thử lại.';
const ANSWER_FAILED = 'Chưa gửi được câu trả lời. Kiểm tra mạng rồi thử lại.';
const ANSWER_REJECTED = 'Câu trả lời chưa được chấp nhận. Vui lòng thử lại.';
const RATE_LIMITED = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.';
const RESYNCED =
  'Câu hỏi đã thay đổi, có thể bạn đã trả lời ở nơi khác. Đây là câu đang chờ bạn.';

/** The attempt can no longer be answered. */
const NOTICES = {
  unavailable:
    'Bài xếp trình độ hiện chưa mở. Bạn vẫn có thể học theo lộ trình của mình.',
  bank: 'Chưa đủ câu hỏi để làm bài xếp trình độ. Vui lòng thử lại sau.',
  closed: 'Bài kiểm tra này đã kết thúc. Bạn có thể làm một bài mới.',
  expired: 'Bài kiểm tra đã quá 24 giờ nên không còn hiệu lực.',
} as const;
type Notice = keyof typeof NOTICES;

const PARTS = [
  { skill: 'reading', hint: 'điền từ và đọc hiểu' },
  { skill: 'writing', hint: 'sắp xếp câu và điền từ' },
] as const;

type Attempt = {
  id: number;
  answeredCount: number;
  maxQuestions: number;
  question: PlacementQuestion;
};

type Problem = { message: string; retry: 'start' | 'answer' | 'resync' | null };

function problemOf(
  failure: PlacementFailure,
  fallback: string,
  retry: NonNullable<Problem['retry']>,
): Problem {
  return {
    message: failure.reason === 'rate_limited' ? RATE_LIMITED : fallback,
    retry,
  };
}

/**
 * M2.3b: the placement test (spec §1.2, §4.1–4.3; mockups
 * web/placement-test.html and mobile/placement-test.html, without listening and
 * skipping per Q372). The server owns the ladder: this screen shows the pending
 * question, sends one answer at a time and never learns whether it was right.
 */
export function PlacementTest() {
  const router = useRouter();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [draft, setDraft] = useState<PlacementDraft>(EMPTY_DRAFT);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [quitError, setQuitError] = useState<string | null>(null);
  const [quitting, setQuitting] = useState(false);
  const [focusTick, setFocusTick] = useState(0);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const busyRef = useRef(false);
  const quittingRef = useRef(false);
  const startKeyRef = useRef<string | null>(null);
  // A retry of the same answer to the same question reuses its key.
  const answerKeyRef = useRef<{ signature: string; key: string } | null>(null);

  const startedRef = useRef(false);

  /** Handles the failures every call shares; true when nothing else is due. */
  const redirected = (failure: PlacementFailure): boolean => {
    if (failure.reason === 'auth') {
      router.replace('/sign-in');
      return true;
    }
    if (failure.reason === 'consent') {
      goToConsent();
      return true;
    }
    return false;
  };

  const end = (next: Notice) => {
    // The quit dialog may be open over an answer that just ended the attempt.
    dialogRef.current?.close();
    setProblem(null);
    setAttempt(null);
    setNotice(next);
  };

  const show = (view: PlacementView) => {
    // `replace`: going back must not silently create another attempt.
    if (view.status === 'completed') {
      router.replace(PLACEMENT_RESULT_HREF);
      return;
    }
    if (view.status !== 'in_progress' || view.question === null) {
      end('closed');
      return;
    }
    setAttempt({
      id: view.id,
      answeredCount: view.answeredCount,
      maxQuestions: view.maxQuestions,
      question: view.question,
    });
    setDraft(EMPTY_DRAFT);
  };

  /** `POST` creates the attempt or returns the one in progress (resume). */
  const start = async (retried = false) => {
    if (busyRef.current) return;
    busyRef.current = true;
    startKeyRef.current ??= crypto.randomUUID();
    let result = await placementTransport.start(startKeyRef.current);
    // `POST` is limited to 10/hour, resumes included: a live attempt can
    // still be read.
    if (!result.ok && result.reason === 'rate_limited') {
      const live = await placementTransport.current();
      if (live.ok && live.data !== null) result = { ok: true, data: live.data };
    }
    busyRef.current = false;
    if (result.ok) {
      startKeyRef.current = null;
      setProblem(null);
      show(result.data);
      // The "Thử lại" that had focus is gone with its alert.
      if (retried) setFocusTick((tick) => tick + 1);
      return;
    }
    if (redirected(result)) return;
    if (result.reason === 'unavailable') end('unavailable');
    else if (result.code === 'PLACEMENT_BANK_UNAVAILABLE') end('bank');
    else setProblem(problemOf(result, START_FAILED, 'start'));
  };

  // Once per mount (the ref also covers the development double effect).
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void start();
  });

  useEffect(() => {
    if (focusTick > 0) headingRef.current?.focus();
  }, [focusTick]);

  /**
   * The attempt is over, but the answer routes do not say how. A.6b `abandon`
   * does: a no-op on an abandoned attempt, `409` only on a completed one.
   */
  const finishEnded = async (id: number) => {
    const result = await placementTransport.abandon(id);
    if (quittingRef.current) return;
    if (!result.ok && result.code === 'PLACEMENT_NOT_IN_PROGRESS') {
      router.replace(PLACEMENT_RESULT_HREF);
      return;
    }
    end('closed');
  };

  /** After a 409 mismatch: read the pending question again and show it. */
  const resync = async () => {
    const result = await placementTransport.current();
    if (quittingRef.current) return;
    if (!result.ok) {
      if (!redirected(result)) {
        setProblem(problemOf(result, START_FAILED, 'resync'));
      }
      return;
    }
    setProblem(null);
    if (result.data === null) {
      if (attempt) await finishEnded(attempt.id);
      return;
    }
    show(result.data);
    setInfo(RESYNCED);
    setFocusTick((tick) => tick + 1);
  };

  const submit = async () => {
    if (!attempt || busyRef.current || quittingRef.current) return;
    const { question } = attempt;
    const built = buildPlacementAnswer(question, draft);
    if ('error' in built) {
      setProblem({ message: built.error, retry: null });
      return;
    }
    const signature = JSON.stringify([question.key, built.answer]);
    if (answerKeyRef.current?.signature !== signature) {
      answerKeyRef.current = { signature, key: crypto.randomUUID() };
    }
    busyRef.current = true;
    setSending(true);
    // A pending "Thử lại" stays mounted so it keeps the focus.
    setProblem((previous) => (previous?.retry ? previous : null));
    setInfo(null);

    const result = await placementTransport.answer(attempt.id, {
      questionKey: question.key,
      answer: built.answer,
      idempotencyKey: answerKeyRef.current.key,
    });
    if (quittingRef.current) return;

    if (result.ok) {
      answerKeyRef.current = null;
      setProblem(null);
      const { status, nextQuestion, answeredCount } = result.data;
      // Stay locked until the result route replaces this screen.
      if (status === 'completed') {
        router.replace(PLACEMENT_RESULT_HREF);
        return;
      }
      if (nextQuestion === null) {
        await resync();
      } else {
        setAttempt({ ...attempt, answeredCount, question: nextQuestion });
        setDraft(EMPTY_DRAFT);
        setFocusTick((tick) => tick + 1);
      }
    } else if (redirected(result)) {
      return;
    } else if (
      result.code === 'PLACEMENT_QUESTION_MISMATCH' ||
      result.code === 'IDEMPOTENCY_KEY_REUSED'
    ) {
      answerKeyRef.current = null;
      setProblem(null);
      await resync();
    } else if (result.code === 'PLACEMENT_EXPIRED') {
      end('expired');
    } else if (result.code === 'PLACEMENT_NOT_IN_PROGRESS') {
      await finishEnded(attempt.id);
    } else if (result.reason === 'unavailable') {
      end('unavailable');
    } else if (result.reason === 'rejected') {
      setProblem({ message: ANSWER_REJECTED, retry: null });
    } else {
      setProblem(problemOf(result, ANSWER_FAILED, 'answer'));
    }
    busyRef.current = false;
    setSending(false);
  };

  const retry = async () => {
    if (problem?.retry === 'answer') return submit();
    if (busyRef.current) return;
    if (problem?.retry === 'start') return start(true);
    busyRef.current = true;
    await resync();
    busyRef.current = false;
  };

  const restart = () => {
    setNotice(null);
    setProblem(null);
    setInfo(null);
    setSending(false);
    startKeyRef.current = null;
    answerKeyRef.current = null;
    void start(true);
  };

  const openQuit = () => {
    // Nothing to abandon yet.
    if (!attempt) {
      router.replace('/learn');
      return;
    }
    setQuitError(null);
    dialogRef.current?.showModal();
  };

  const quit = async () => {
    if (!attempt || quittingRef.current) return;
    quittingRef.current = true;
    setQuitting(true);
    setQuitError(null);
    const result = await placementTransport.abandon(attempt.id);
    // Same destination as "Bắt đầu từ HSK 1" on the choice step.
    if (result.ok || result.reason === 'unavailable') {
      router.replace('/learn');
      return;
    }
    if (result.code === 'PLACEMENT_NOT_IN_PROGRESS') {
      router.replace(PLACEMENT_RESULT_HREF);
      return;
    }
    if (redirected(result)) return;
    quittingRef.current = false;
    // An answer that returned meanwhile was ignored: unlock the screen.
    busyRef.current = false;
    setSending(false);
    setQuitting(false);
    setQuitError(QUIT_FAILED);
  };

  const progress = attempt
    ? placementProgress(attempt.question.index, attempt.maxQuestions)
    : null;
  const percent = attempt
    ? Math.min(
        100,
        Math.round((attempt.answeredCount / attempt.maxQuestions) * 100),
      )
    : 0;

  const progressBar = attempt ? (
    <div
      className="progress"
      role="progressbar"
      aria-label="Tiến độ bài kiểm tra"
      aria-valuemin={0}
      aria-valuemax={attempt.maxQuestions}
      aria-valuenow={attempt.answeredCount}
    >
      <span className={`pct-${String(percent)}`} />
    </div>
  ) : null;

  const problemBlock = problem ? (
    <div className="alert alert--error pt-alert" role="alert">
      <Icon name="alert-triangle" size={16} />
      <span>{problem.message}</span>
      {problem.retry ? (
        <button
          className="btn btn--outline pt-retry"
          type="button"
          aria-disabled={sending ? 'true' : undefined}
          onClick={() => void retry()}
        >
          Thử lại
        </button>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="app pt">
      <header className="pt-bar">
        <button
          className="icon-btn"
          type="button"
          aria-label="Thoát bài kiểm tra"
          onClick={openQuit}
        >
          <Icon name="x" size={24} />
        </button>
        <div className="pt-bar__main">
          <h1 className="pt-title">{TITLE}</h1>
          {progressBar}
        </div>
        {progress ? <p className="pt-count">{progress}</p> : null}
      </header>

      <main className={`pt-body${attempt ? '' : ' pt-body--single'}`}>
        <section className="pt-card" aria-label="Câu hỏi">
          {info ? (
            <p className="pt-info" role="status">
              {info}
            </p>
          ) : null}

          {notice ? (
            <div className="pt-notice">
              <div className="alert alert--error" role="alert">
                <Icon name="alert-triangle" size={16} />
                <span>{NOTICES[notice]}</span>
              </div>
              {notice === 'closed' || notice === 'expired' ? (
                <>
                  <button
                    className="btn btn--primary btn--block"
                    type="button"
                    onClick={restart}
                  >
                    Làm bài mới
                  </button>
                  <Link
                    className="btn btn--outline btn--block"
                    href="/learn"
                    replace
                  >
                    Tiếp tục
                  </Link>
                </>
              ) : (
                <Link
                  className="btn btn--primary btn--block"
                  href="/learn"
                  replace
                >
                  Tiếp tục
                </Link>
              )}
            </div>
          ) : attempt ? (
            <Question
              key={attempt.question.key}
              question={attempt.question}
              draft={draft}
              locked={sending}
              headingRef={headingRef}
              onChange={(next) => {
                if (busyRef.current) return;
                setDraft(next);
              }}
              onSubmit={() => void submit()}
            />
          ) : problem ? null : (
            <p className="pt-loading" role="status">
              Đang tải câu hỏi…
            </p>
          )}
          {problemBlock}
        </section>

        {attempt ? (
          <aside className="pt-panel w-only" aria-labelledby="pt-panel-title">
            <h2 className="w-h3" id="pt-panel-title">
              {PLACEMENT_SKILL_LABELS[attempt.question.skill]}
            </h2>
            <p className="pt-fine">{progress}</p>
            {progressBar}
            <ol className="pt-parts">
              {PARTS.map((part, position) => {
                const current = part.skill === attempt.question.skill;
                return (
                  <li
                    key={part.skill}
                    className={current ? 'is-on' : undefined}
                    aria-current={current ? 'step' : undefined}
                  >
                    <span className="pt-parts__no" aria-hidden="true">
                      {position + 1}
                    </span>
                    <span>
                      <b>{PLACEMENT_SKILL_LABELS[part.skill]}</b>
                      <small>{part.hint}</small>
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="pt-callout">
              <Icon name="info" size={16} />
              Kết quả từng câu chỉ hiện sau khi nộp bài, không lộ đáp án trong
              lúc làm.
            </p>
            <button
              className="btn btn--outline btn--block"
              type="button"
              onClick={openQuit}
            >
              Thoát bài kiểm tra
            </button>
          </aside>
        ) : null}
      </main>

      {attempt ? (
        <footer className="pt-foot">
          <button
            className="btn btn--primary pt-next"
            type="button"
            aria-disabled={sending ? 'true' : undefined}
            aria-busy={sending ? 'true' : undefined}
            onClick={() => void submit()}
          >
            {sending ? (
              'Đang gửi…'
            ) : (
              <>
                <span className="m-only">Tiếp tục</span>
                <span className="w-only">Câu tiếp</span>
                <Icon name="arrow-right" className="w-only" />
              </>
            )}
          </button>
        </footer>
      ) : null}

      <dialog
        className="pt-dialog"
        ref={dialogRef}
        aria-labelledby="pt-quit-title"
        aria-describedby="pt-quit-body"
        onCancel={(event) => {
          if (quittingRef.current) event.preventDefault();
        }}
      >
        <h2 id="pt-quit-title">{QUIT_TITLE}</h2>
        <p id="pt-quit-body">{QUIT_BODY}</p>
        {quitError ? (
          <p className="pt-dialog__error" role="alert">
            {quitError}
          </p>
        ) : null}
        <div className="pt-dialog__actions">
          <button
            className="btn btn--outline"
            type="button"
            disabled={quitting}
            onClick={() => dialogRef.current?.close()}
          >
            Tiếp tục làm
          </button>
          <button
            className="btn pt-danger"
            type="button"
            disabled={quitting}
            onClick={() => void quit()}
          >
            Thoát
          </button>
        </div>
      </dialog>
    </div>
  );
}

function Question({
  question,
  draft,
  locked,
  headingRef,
  onChange,
  onSubmit,
}: {
  question: PlacementQuestion;
  draft: PlacementDraft;
  locked: boolean;
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onChange: (draft: PlacementDraft) => void;
  onSubmit: () => void;
}) {
  const image =
    question.image?.kind === 'image' ? (
      <QuestionImage
        mediaId={question.image.mediaId}
        alt={`Hình minh hoạ câu ${String(question.index)}`}
      />
    ) : null;
  const kicker = (
    <p className="pt-kicker">{PLACEMENT_SKILL_LABELS[question.skill]}</p>
  );

  if (question.type === 'fill_blank') {
    return (
      <>
        {kicker}
        <p className="pt-instruction">{placementPrompt(question.type)}</p>
        {image}
        <FillBlank
          prompt={question.content}
          text={draft.text}
          locked={locked}
          headingRef={headingRef}
          maxLength={200}
          onChange={(text) => onChange({ ...draft, text })}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              onSubmit();
            }
          }}
        />
      </>
    );
  }

  if (question.type === 'arrange_sentence') {
    return (
      <>
        {kicker}
        {image}
        <ArrangeSentence
          prompt={question.content || placementPrompt(question.type)}
          tokens={question.answers.tokens ?? []}
          tokenIds={draft.order}
          locked={locked}
          result={null}
          headingRef={headingRef}
          onAdd={(id) => {
            if (draft.order.includes(id)) return;
            onChange({ ...draft, order: [...draft.order, id] });
          }}
          onRemove={(id) =>
            onChange({
              ...draft,
              order: draft.order.filter((token) => token !== id),
            })
          }
        />
      </>
    );
  }

  const han = hasHan(question.content);
  return (
    <>
      {kicker}
      <h2 className="pt-q" id="pt-q" ref={headingRef} tabIndex={-1}>
        {placementPrompt(question.type)}
      </h2>
      {question.content.trim() ? (
        <p
          className={`pt-content${han ? ' cn' : ''}`}
          id="pt-content"
          lang={han ? 'zh-Hans' : undefined}
        >
          {question.content}
        </p>
      ) : null}
      {image}
      <Options
        question={question}
        selected={draft.choice}
        locked={locked}
        onSelect={(choice) => onChange({ ...draft, choice })}
      />
    </>
  );
}

function Options({
  question,
  selected,
  locked,
  onSelect,
}: {
  question: PlacementQuestion;
  selected: string | null;
  locked: boolean;
  onSelect: (id: string) => void;
}) {
  const options = placementOptions(question);
  const group = useRadioGroup({
    items: options.map((option) => option.id),
    onChange: (id) => {
      if (!locked) onSelect(id);
    },
  });
  return (
    <div
      className="pt-options"
      role="radiogroup"
      aria-labelledby="pt-q"
      aria-describedby={question.content.trim() ? 'pt-content' : undefined}
    >
      {options.map((option, position) => {
        const checked = selected === option.id;
        const letter = String.fromCharCode(65 + position);
        const letterOnly = isLetterOnlyOption(option.text, letter);
        return (
          <button
            key={option.id}
            className="pt-opt"
            type="button"
            role="radio"
            aria-checked={checked}
            aria-disabled={locked ? 'true' : undefined}
            tabIndex={checked || (selected === null && position === 0) ? 0 : -1}
            onClick={() => {
              if (!locked) onSelect(option.id);
            }}
            onKeyDown={(event) => group.handleKeyDown(event, position)}
          >
            <span
              className="pt-opt__mark"
              aria-hidden={letterOnly ? undefined : 'true'}
            >
              {letter}
            </span>
            {letterOnly ? null : <ChoiceText text={option.text} />}
          </button>
        );
      })}
    </div>
  );
}

/** The picture of the pending question, through a same-origin media grant. */
function QuestionImage({ mediaId, alt }: { mediaId: number; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // A new grant per try: the signed URL expires.
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    void placementTransport.imageSrc(mediaId).then((value) => {
      if (!live) return;
      if (value === null) setFailed(true);
      else setSrc(value);
    });
    return () => {
      live = false;
    };
  }, [mediaId, tries]);

  if (failed) {
    return (
      <div className="pt-imgerr" role="alert">
        <span>Không tải được hình của câu này.</span>
        <button
          className="btn btn--outline"
          type="button"
          onClick={() => {
            setFailed(false);
            setSrc(null);
            setTries((count) => count + 1);
          }}
        >
          Tải lại hình
        </button>
      </div>
    );
  }
  if (src === null) return <div className="pt-image" aria-busy="true" />;
  return (
    // A plain <img>: the src is a signed same-origin BFF URL.
    <img
      className="pt-image"
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
    />
  );
}

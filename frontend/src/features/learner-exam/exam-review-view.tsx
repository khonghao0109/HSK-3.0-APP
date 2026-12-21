import Link from 'next/link';

import type {
  ExamReviewMediaParsed,
  ExamReviewQuestionParsed,
  ExamReviewViewParsed,
} from './exam-contract';
import { ExamReviewMedia } from './exam-review-media';
import {
  correctAnswerText,
  filterQuestions,
  groupReviewQuestions,
  learnerAnswerText,
  mcqOptions,
  questionStatus,
  reviewCellHref,
  reviewFilterHref,
  reviewQuestionHref,
  REVIEW_EMPTY_FILTER_TEXT,
  REVIEW_FILTERS,
  REVIEW_FLAG_ICON,
  REVIEW_FLAG_LABEL,
  REVIEW_STATUS_ICONS,
  REVIEW_STATUS_LABELS,
  REVIEW_SUMMARY_LABELS,
  reviewSummary,
  selectReviewQuestion,
  type ReviewFilter,
  type ReviewStatus,
} from './exam-review-model';
import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/ui/state';
import { ReportContentButton } from '@/features/content-report/report-dialog';
import { REPORT_COPY } from '@/features/content-report/report-values';
import { askExamHref } from '@/features/learner-ai/ai-ask';
import { AI_CHAT } from '@/features/learner-ai/ai-values';
import { isLetterOnlyOption } from './option-label';

function Summary({ questions }: { questions: ExamReviewQuestionParsed[] }) {
  const summary = reviewSummary(questions);
  return (
    <section className="exv-summary" aria-label="Tổng quan bài làm">
      <ul className="exv-sum">
        <li className="exv-sum__item">
          <span className="exv-sum__icon">
            <Icon name="check" />
          </span>
          <b>{summary.answered}</b>
          <small>{REVIEW_SUMMARY_LABELS.answered}</small>
        </li>
        <li className="exv-sum__item">
          <span className="exv-sum__icon">
            <Icon name="circle" />
          </span>
          <b>{summary.blank}</b>
          <small>{REVIEW_SUMMARY_LABELS.blank}</small>
        </li>
        <li className="exv-sum__item exv-sum__item--flag">
          <span className="exv-sum__icon">
            <Icon name={REVIEW_FLAG_ICON} />
          </span>
          <b>{summary.flagged}</b>
          <small>{REVIEW_SUMMARY_LABELS.flagged}</small>
        </li>
        <li className="exv-sum__item exv-sum__item--wrong">
          <span className="exv-sum__icon">
            <Icon name="x" />
          </span>
          <b>{summary.wrong}</b>
          <small>{REVIEW_SUMMARY_LABELS.wrong}</small>
        </li>
      </ul>
    </section>
  );
}

function FilterLinks({
  attemptId,
  filter,
  questions,
}: {
  attemptId: number;
  filter: ReviewFilter;
  questions: ExamReviewQuestionParsed[];
}) {
  const summary = reviewSummary(questions);
  const counts: Record<ReviewFilter, number> = {
    all: summary.total,
    correct: summary.correct,
    wrong: summary.wrong,
    flagged: summary.flagged,
  };
  return (
    <div className="exv-filters" role="group" aria-label="Lọc câu theo kết quả">
      {REVIEW_FILTERS.map((item) => (
        <Link
          className="exv-filter"
          href={reviewFilterHref(attemptId, item.value)}
          aria-current={filter === item.value ? 'page' : undefined}
          key={item.value}
        >
          {item.label}
          <span className="exv-filter__count">{counts[item.value]}</span>
        </Link>
      ))}
    </div>
  );
}

function cellClass(question: ExamReviewQuestionParsed): string {
  const status = questionStatus(question);
  return `exv-cell exv-cell--${status}${
    question.isFlagged ? ' is-flagged' : ''
  }`;
}

function cellLabel(question: ExamReviewQuestionParsed): string {
  const status = REVIEW_STATUS_LABELS[questionStatus(question)];
  return `Câu ${String(question.orderIndex)}, ${status}${
    question.isFlagged ? ', đánh dấu' : ''
  }`;
}

/** Q240: dấu nhìn thấy kèm màu; nghĩa nằm ở `aria-label` của ô. */
function cellGlyph(question: ExamReviewQuestionParsed): 'check' | 'x' | null {
  const status = questionStatus(question);
  if (status === 'correct') return 'check';
  if (status === 'wrong') return 'x';
  return null;
}

function QuestionGrid({
  attemptId,
  filter,
  currentOrderIndex,
  questions,
}: {
  attemptId: number;
  filter: ReviewFilter;
  currentOrderIndex: number | null;
  questions: ExamReviewQuestionParsed[];
}) {
  return (
    <nav className="exv-grid" aria-label="Danh sách câu hỏi">
      {questions.map((question) => {
        const glyph = cellGlyph(question);
        const isCurrent = question.orderIndex === currentOrderIndex;
        return (
          <Link
            className={cellClass(question)}
            href={reviewCellHref(attemptId, filter, question.orderIndex)}
            aria-label={cellLabel(question)}
            aria-current={isCurrent ? 'true' : undefined}
            key={question.key}
          >
            <span>{question.orderIndex}</span>
            {glyph !== null ? (
              <Icon name={glyph} size={12} className="exv-cell__mark" />
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

function MediaBlock({
  attemptId,
  media,
  label,
}: {
  attemptId: number;
  media: ExamReviewMediaParsed;
  label: string;
}) {
  return (
    <div className="exv-media" role="group" aria-label={label}>
      <ExamReviewMedia
        attemptId={attemptId}
        mediaId={media.mediaId}
        kind={media.kind}
        altText={media.altText}
      />
    </div>
  );
}

function QuestionAnswers({ question }: { question: ExamReviewQuestionParsed }) {
  const status: ReviewStatus = questionStatus(question);
  const learner = learnerAnswerText(question);
  const correct = correctAnswerText(question);
  return (
    <>
      {question.type === 'mcq' ? (
        <ol className="exv-opts" aria-label="Các phương án">
          {mcqOptions(question).map((option) => (
            <li
              className={`exv-opt${option.isCorrect ? ' is-correct' : ''}${
                option.isChosen ? ' is-chosen' : ''
              }`}
              key={option.id}
            >
              <span
                className="exv-opt__letter"
                aria-hidden={
                  isLetterOnlyOption(option.text, option.letter)
                    ? undefined
                    : 'true'
                }
              >
                {option.letter}
              </span>
              {isLetterOnlyOption(option.text, option.letter) ? null : (
                <span>{option.text}</span>
              )}
              {option.isCorrect ? (
                <span className="exv-opt__mark">
                  <Icon name="check" />
                  Đáp án đúng
                </span>
              ) : null}
              {option.isChosen && !option.isCorrect ? (
                <span className="exv-opt__mark">
                  <Icon name="x" />
                  Bạn chọn
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      <dl className="exv-ans">
        <dt>Bạn chọn</dt>
        <dd className={learner === '' ? 'is-empty' : undefined}>
          {status === 'blank' ? 'Chưa trả lời' : learner}
        </dd>
        <dt>Đáp án đúng</dt>
        <dd className="is-correct">{correct}</dd>
      </dl>
    </>
  );
}

function QuestionNav({
  attemptId,
  filter,
  prev,
  next,
}: {
  attemptId: number;
  filter: ReviewFilter;
  prev: ExamReviewQuestionParsed | null;
  next: ExamReviewQuestionParsed | null;
}) {
  return (
    <div className="exv-nav">
      {prev !== null ? (
        <Link
          className="btn btn--outline exv-nav__btn"
          href={reviewQuestionHref(attemptId, filter, prev.orderIndex)}
        >
          <Icon name="chevron-left" />
          Câu trước
        </Link>
      ) : (
        <span className="btn btn--outline exv-nav__btn" aria-disabled="true">
          <Icon name="chevron-left" />
          Câu trước
        </span>
      )}
      {next !== null ? (
        <Link
          className="btn btn--outline exv-nav__btn"
          href={reviewQuestionHref(attemptId, filter, next.orderIndex)}
        >
          Câu sau
          <Icon name="chevron-right" />
        </Link>
      ) : (
        <span className="btn btn--outline exv-nav__btn" aria-disabled="true">
          Câu sau
          <Icon name="chevron-right" />
        </span>
      )}
    </div>
  );
}

function QuestionPanel({
  attemptId,
  filter,
  question,
  isCurrent,
  prev,
  next,
  askAi,
}: {
  attemptId: number;
  filter: ReviewFilter;
  question: ExamReviewQuestionParsed;
  askAi: boolean;
  isCurrent: boolean;
  prev: ExamReviewQuestionParsed | null;
  next: ExamReviewQuestionParsed | null;
}) {
  const status = questionStatus(question);
  return (
    <article
      className={`exv-q exv-q--${status}${isCurrent ? ' is-current' : ''}`}
      id={`q-${String(question.orderIndex)}`}
      aria-labelledby={`q-${String(question.orderIndex)}-title`}
    >
      <div className="exv-q__head">
        <p className="exv-kicker">
          Câu {question.orderIndex}
          <span className={`exv-status exv-status--${status}`}>
            <Icon name={REVIEW_STATUS_ICONS[status]} />
            {REVIEW_STATUS_LABELS[status]}
          </span>
        </p>
        {question.isFlagged ? (
          <span className="exv-flag">
            <Icon name={REVIEW_FLAG_ICON} />
            {REVIEW_FLAG_LABEL}
          </span>
        ) : null}
      </div>
      <h4
        className="exv-q__title"
        id={`q-${String(question.orderIndex)}-title`}
      >
        {question.content}
      </h4>
      <QuestionAnswers question={question} />
      {question.audio !== null ? (
        <MediaBlock
          attemptId={attemptId}
          media={question.audio}
          label={`Âm thanh câu ${String(question.orderIndex)}`}
        />
      ) : null}
      {question.image !== null ? (
        <MediaBlock
          attemptId={attemptId}
          media={question.image}
          label={`Hình ảnh câu ${String(question.orderIndex)}`}
        />
      ) : null}
      {question.explanation !== null ? (
        <div className="exv-ex">
          <b>Vì sao?</b> {question.explanation}
        </div>
      ) : null}
      {askAi ? (
        // Q388: every graded question; filled where the learner needs it most.
        <Link
          className={`btn btn--${status === 'correct' ? 'outline' : 'primary'} exv-ask`}
          href={askExamHref(attemptId, question.key, question.orderIndex)}
          aria-label={AI_CHAT.askAiAbout(question.orderIndex)}
        >
          <Icon name="sparkles" />
          {AI_CHAT.askAi}
        </Link>
      ) : null}
      <ReportContentButton
        target={{
          targetType: 'question',
          attemptId,
          questionKey: question.key,
        }}
        label={question.content}
        ariaLabel={`${REPORT_COPY.button} câu ${String(question.orderIndex)}`}
      />
      {isCurrent ? (
        <QuestionNav
          attemptId={attemptId}
          filter={filter}
          prev={prev}
          next={next}
        />
      ) : null}
    </article>
  );
}

function GroupMedia({
  attemptId,
  media,
}: {
  attemptId: number;
  media: ExamReviewQuestionParsed['groupMedia'];
}) {
  if (media.audio === null && media.image === null) return null;
  return (
    <div className="exv-group__media">
      {media.audio !== null ? (
        <MediaBlock
          attemptId={attemptId}
          media={media.audio}
          label="Âm thanh của nhóm câu"
        />
      ) : null}
      {media.image !== null ? (
        <MediaBlock
          attemptId={attemptId}
          media={media.image}
          label="Hình ảnh của nhóm câu"
        />
      ) : null}
    </div>
  );
}

/**
 * M4.5 B2b: the server-rendered review body. The only interactive parts are
 * ordinary links (back/result/filter/anchor) and the media island; filtering is
 * a URL state, so the browser needs no review BFF route.
 */
export function ExamReviewView({
  review,
  filter,
  q = null,
  askAi = false,
}: {
  review: ExamReviewViewParsed;
  filter: ReviewFilter;
  q?: number | null;
  /** M7.4d2 B2: the learner may use the AI chat (`readAiAvailable`). */
  askAi?: boolean;
}) {
  const visible = filterQuestions(review.questions, filter);
  const selection = selectReviewQuestion(visible, q);
  const currentOrderIndex = selection?.current.orderIndex ?? null;
  const sections = groupReviewQuestions(visible);
  const attemptId = review.attemptId;
  const resultHref = `/learn/exam/attempts/${String(attemptId)}/result`;

  return (
    <main className="ex exr exv">
      <header className="exr-bar w-only">
        <Link
          className="icon-btn"
          href={resultHref}
          aria-label="Quay lại kết quả bài thi"
        >
          <Icon name="arrow-left" />
        </Link>
        <h1 className="exr-bar__title">Xem lại bài thi</h1>
        <Link className="btn btn--primary exv-bar__cta" href={resultHref}>
          Xem kết quả
          <Icon name="arrow-right" />
        </Link>
      </header>
      <header className="exr-mbar w-mbar m-only">
        <Link
          className="icon-btn"
          href={resultHref}
          aria-label="Quay lại kết quả bài thi"
        >
          <Icon name="arrow-left" />
        </Link>
        <h1 className="exr-mbar__title">Xem lại bài thi</h1>
        <span aria-hidden="true" className="exr-mbar__spacer" />
      </header>
      <div className="exr-body exv-body">
        <Summary questions={review.questions} />
        <div className="exv-layout">
          <aside className="exv-side" aria-labelledby="exv-grid-title">
            <h2 className="exv-h2" id="exv-grid-title">
              Chọn câu hỏi để xem lại
            </h2>
            <FilterLinks
              attemptId={attemptId}
              filter={filter}
              questions={review.questions}
            />
            <QuestionGrid
              attemptId={attemptId}
              filter={filter}
              currentOrderIndex={currentOrderIndex}
              questions={visible}
            />
            <p className="exv-fine">
              <Icon name="info" />
              Chạm vào số câu để xem đáp án bạn chọn, đáp án đúng và giải thích.
            </p>
          </aside>
          <div className="exv-main">
            {visible.length === 0 ? (
              <EmptyState
                icon="file-question"
                title={REVIEW_EMPTY_FILTER_TEXT[filter]}
              />
            ) : (
              sections.map((section) => (
                <section
                  className="exv-section"
                  aria-labelledby={`sec-${section.key}`}
                  key={section.key}
                >
                  <h2 className="exv-section__title" id={`sec-${section.key}`}>
                    {section.title}
                  </h2>
                  {section.groups.map((group) => (
                    <div className="exv-group" key={group.key}>
                      <h3 className="exv-h3">{group.label}</h3>
                      <GroupMedia attemptId={attemptId} media={group.media} />
                      {group.questions.map((question) => (
                        <QuestionPanel
                          attemptId={attemptId}
                          filter={filter}
                          question={question}
                          isCurrent={question.orderIndex === currentOrderIndex}
                          prev={selection?.prev ?? null}
                          next={selection?.next ?? null}
                          askAi={askAi}
                          key={question.key}
                        />
                      ))}
                    </div>
                  ))}
                </section>
              ))
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

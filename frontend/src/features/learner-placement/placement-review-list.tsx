import Link from 'next/link';

import { Icon } from '@/components/ui/icon';
import { isLetterOnlyOption } from '@/features/learner-exam/option-label';
import { ChoiceText } from '@/features/learner-lesson/lesson-player';

import {
  PLACEMENT_RESULT_HREF,
  PLACEMENT_SKILL_LABELS,
} from './placement-model';
import { QuestionImage } from './placement-question-image';
import {
  reviewAnswerText,
  reviewOptions,
  type PlacementOptionState,
  type PlacementReview,
  type PlacementReviewItem,
} from './placement-result-model';

const BACK = 'Quay lại kết quả';
const NO_ANSWER = 'Không đọc được đáp án.';

function Options({ options }: { options: PlacementOptionState[] }) {
  return (
    <ul className="prv-options" aria-label="Các phương án">
      {options.map((option, position) => {
        const letter = String.fromCharCode(65 + position);
        const state = option.correct
          ? ' is-correct'
          : option.chosen
            ? ' is-wrong'
            : '';
        return (
          <li key={option.id} className={`prv-option${state}`}>
            <span className="prv-option__letter">{letter}</span>
            {isLetterOnlyOption(option.text, letter) ? null : (
              <ChoiceText text={option.text} />
            )}
            <span className="prv-option__marks">
              {option.chosen ? (
                <span className="prv-mark">
                  <Icon name={option.correct ? 'check' : 'x'} size={16} />
                  Bạn chọn
                </span>
              ) : null}
              {option.correct ? (
                <span className="prv-mark">
                  <Icon name="check-circle" size={16} />
                  Đáp án đúng
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Question({ item }: { item: PlacementReviewItem }) {
  const options = reviewOptions(item);
  const headingId = `prv-q${String(item.index)}`;
  return (
    <li className="prv-item" aria-labelledby={headingId}>
      <div className="prv-item__head">
        <h2 className="prv-item__title" id={headingId}>
          {`Câu ${String(item.index)} · ${PLACEMENT_SKILL_LABELS[item.skill]}`}
        </h2>
        {/* Never colour alone: an icon and the word. */}
        <p
          className={`prv-verdict ${item.isCorrect ? 'is-correct' : 'is-wrong'}`}
        >
          <Icon name={item.isCorrect ? 'check-circle' : 'x-circle'} size={16} />
          <span>{item.isCorrect ? 'Đúng' : 'Sai'}</span>
        </p>
      </div>
      {item.content.trim() ? (
        <p className="prv-content">
          <ChoiceText text={item.content} />
        </p>
      ) : null}
      {item.image?.kind === 'image' ? (
        <QuestionImage
          mediaId={item.image.mediaId}
          alt={`Hình minh hoạ câu ${String(item.index)}`}
        />
      ) : null}
      {options ? (
        <Options options={options} />
      ) : (
        <dl className="prv-answers">
          <div className={item.isCorrect ? 'is-correct' : 'is-wrong'}>
            <dt>Bạn trả lời</dt>
            <dd>
              <ChoiceText
                text={reviewAnswerText(item, item.learnerAnswer) ?? NO_ANSWER}
              />
            </dd>
          </div>
          <div className="is-correct">
            <dt>Đáp án đúng</dt>
            <dd>
              <ChoiceText
                text={reviewAnswerText(item, item.correctAnswer) ?? NO_ANSWER}
              />
            </dd>
          </div>
        </dl>
      )}
      {item.explanation ? (
        <p className="prv-explanation">
          <b>Giải thích: </b>
          {item.explanation}
        </p>
      ) : null}
    </li>
  );
}

/**
 * M2.3b Pha B (Q378): every answered question of a completed attempt, one
 * under the other. There is no placement review mockup; the marks follow
 * web/exam-review.html.
 */
export function PlacementReviewList({ review }: { review: PlacementReview }) {
  const right = review.items.filter((item) => item.isCorrect).length;
  return (
    <div className="app prx prv">
      <header className="prx-bar">
        <Link
          className="icon-btn"
          href={PLACEMENT_RESULT_HREF}
          aria-label={BACK}
        >
          <Icon name="arrow-left" size={24} />
        </Link>
        <h1 className="prx-bar__title">Xem lại từng câu</h1>
      </header>
      <main className="prx-body">
        <p className="prv-summary">{`Bạn trả lời đúng ${String(right)}/${String(review.items.length)} câu.`}</p>
        <ol className="prv-list" aria-label="Các câu đã làm">
          {review.items.map((item) => (
            <Question key={item.index} item={item} />
          ))}
        </ol>
        <Link className="btn btn--outline" href={PLACEMENT_RESULT_HREF}>
          {BACK}
        </Link>
      </main>
    </div>
  );
}

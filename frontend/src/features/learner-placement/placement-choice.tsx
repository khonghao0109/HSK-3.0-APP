'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import type { UserGoal } from '@/features/onboarding/onboarding-contract';
import { PURPOSE_LABELS } from '@/features/onboarding/onboarding-values';
import { useRadioGroup } from '@/features/onboarding/use-radio-group';
import { LearnerBrand } from '@/features/learner-shell/learner-brand';

import { PLACEMENT_TEST_HREF } from './placement-model';

/* Q8/Q362: after the plan step (3/5) come the choice (4/5, mockup
   web/placement-choice.html) and the confirmation (5/5, mockup
   mobile/onboarding-placement-confirm.html). */
const STEP_TOTAL = 5;
const STEP_MARKS = [1, 2, 3, 4, 5] as const;

type Choice = 'placement' | 'plan';
const CHOICE_IDS: readonly Choice[] = ['placement', 'plan'];

const TEST_TITLE = 'Làm bài xếp trình độ';

/** Q382: the other card names the level of the plan just created. */
function planTitle(band: number): string {
  return `Lộ trình HSK ${String(band)}`;
}

function choices(band: number) {
  return [
    {
      id: 'placement',
      icon: 'clipboard-check',
      title: TEST_TITLE,
      desc: 'Hán Lộ gợi ý cấp HSK và lộ trình phù hợp với trình độ hiện tại của bạn.',
      meta: '~15 phút · tối đa 20 câu',
    },
    {
      id: 'plan',
      icon: 'book-open',
      title: planTitle(band),
      desc: 'Học ngay theo lộ trình của mục tiêu đã chọn: từ vựng, ngữ pháp và bài luyện tập.',
      meta: 'Theo mục tiêu bạn đã chọn',
    },
  ] as const;
}

type Goal = Pick<
  UserGoal,
  | 'learningPurpose'
  | 'targetBand'
  | 'dailyMinutes'
  | 'reminderEnabled'
  | 'reminderTime'
>;

export function PlacementChoice({ goal }: { goal: Goal }) {
  const [choice, setChoice] = useState<Choice>('placement');
  const [confirming, setConfirming] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownRef = useRef(false);
  const group = useRadioGroup({ items: CHOICE_IDS, onChange: setChoice });

  // The two steps share one page: move focus to the new heading.
  useEffect(() => {
    if (shownRef.current) headingRef.current?.focus();
    shownRef.current = true;
  }, [confirming]);

  const step = confirming ? 5 : 4;
  const stepLabel = `Bước ${String(step)} trên ${String(STEP_TOTAL)}`;
  const backHref = goal.learningPurpose
    ? `/onboarding/plan?purpose=${goal.learningPurpose}&band=${String(goal.targetBand)}`
    : '/onboarding/goal';
  const toTest = choice === 'placement';
  const choiceTitle = toTest ? TEST_TITLE : planTitle(goal.targetBand);

  const back = confirming ? (
    <button
      className="icon-btn"
      type="button"
      aria-label="Quay lại"
      onClick={() => setConfirming(false)}
    >
      <Icon name="arrow-left" />
    </button>
  ) : (
    <Link className="icon-btn" href={backHref} aria-label="Quay lại">
      <Icon name="arrow-left" />
    </Link>
  );

  return (
    <div className="w-public">
      <header className="w-pubnav obw-nav w-only">
        {back}
        <LearnerBrand href="/learn" />
        <div className="obw-steps">
          <ol aria-hidden="true">
            {STEP_MARKS.map((mark) => (
              <li key={mark} className={mark <= step ? 'is-done' : undefined} />
            ))}
          </ol>
          <span aria-current="step" aria-label={stepLabel}>
            {step}/{STEP_TOTAL}
          </span>
        </div>
      </header>

      <main className="app ob obc w-wrap obw-body w-grid w-grid--main-aside">
        <div className="obw-col">
          <div className="ob__top m-only">
            {back}
            <div className="ob__dots" aria-hidden="true">
              {STEP_MARKS.map((mark) => (
                <i key={mark} className={mark === step ? 'is-on' : undefined} />
              ))}
            </div>
            <p className="ob__step" aria-current="step">
              <span aria-hidden="true">
                {step}/{STEP_TOTAL}
              </span>
              <span className="sr-only">{stepLabel}</span>
            </p>
          </div>

          <h1 className="ob__title w-h1" ref={headingRef} tabIndex={-1}>
            {confirming ? 'Sẵn sàng bắt đầu!' : 'Bạn muốn bắt đầu thế nào?'}
          </h1>

          {confirming ? (
            <>
              <p className="ob__sub w-lead">
                Đây là lựa chọn của bạn. Bạn có thể đổi lại bất cứ lúc nào trong
                Hồ sơ.
              </p>
              <section className="obc-picked" aria-labelledby="obc-picked">
                <span className="obc-card__ico" aria-hidden="true">
                  <Icon name="clipboard-check" size={24} />
                </span>
                <span>
                  <span className="obc-picked__label" id="obc-picked">
                    Lựa chọn của bạn
                  </span>{' '}
                  <span className="obc-picked__value">
                    Làm bài xếp trình độ (~15 phút, tối đa 20 câu)
                  </span>
                </span>
              </section>
              <div className="level-info obc-info w-card">
                <Icon name="info" />
                <div>
                  <strong>Điều gì xảy ra tiếp theo?</strong>
                  <p>
                    Bạn làm tối đa 20 câu ngắn để Hán Lộ ước lượng trình độ, sau
                    đó mở lộ trình HSK phù hợp. Bài kiểm tra không tính điểm
                    đạt/chưa đạt.
                  </p>
                </div>
              </div>
              <p className="tip obw-tip">
                <Icon name="clock" className="obc-clock" />
                <span>
                  Nếu đổi ý, bạn có thể học theo lộ trình HSK {goal.targetBand}{' '}
                  ngay và làm bài xếp trình độ sau trong Hồ sơ.
                </span>
              </p>
            </>
          ) : (
            <>
              <p className="ob__sub w-lead">
                Chọn một lối vào phù hợp. Bạn có thể đổi lựa chọn sau trong Hồ
                sơ.
              </p>
              <div
                className="obc-list"
                role="radiogroup"
                aria-label="Chọn cách bắt đầu học"
              >
                {choices(goal.targetBand).map((item, index) => {
                  const selected = item.id === choice;
                  return (
                    <button
                      key={item.id}
                      className="obc-card"
                      data-pull=""
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => setChoice(item.id)}
                      onKeyDown={(event) => group.handleKeyDown(event, index)}
                    >
                      <span className="obc-card__ico" aria-hidden="true">
                        <Icon name={item.icon} size={24} />
                      </span>
                      <span className="obc-card__text">
                        <span className="obc-card__title">{item.title}</span>
                        <span className="obc-card__desc">{item.desc}</span>
                        <span className="obc-card__meta">{item.meta}</span>
                      </span>
                      <Icon name="check-circle" className="obc-card__check" />
                    </button>
                  );
                })}
              </div>
              <p className="tip obw-tip">
                <Icon name="lightbulb" />
                <span>
                  Không chắc trình độ của mình? Làm bài xếp trình độ giúp lộ
                  trình sát hơn, chỉ mất khoảng 15 phút.
                </span>
              </p>
            </>
          )}
        </div>

        <div className="ob__footer w-card obw-summary">
          <div className="obw-summary__panel w-only">
            <h2 className="w-h3">Lựa chọn của bạn</h2>
            <dl className="obw-summary__list">
              <div>
                <dt>Mục tiêu</dt>
                <dd>
                  {goal.learningPurpose
                    ? PURPOSE_LABELS[goal.learningPurpose]
                    : 'Chưa chọn'}
                </dd>
              </div>
              <div>
                <dt>Trình độ mục tiêu</dt>
                <dd>{`HSK ${String(goal.targetBand)}`}</dd>
              </div>
              <div>
                <dt>Mỗi ngày</dt>
                <dd>{`${String(goal.dailyMinutes)} phút`}</dd>
              </div>
              <div>
                <dt>Giờ học</dt>
                <dd>
                  {goal.reminderEnabled && goal.reminderTime
                    ? goal.reminderTime
                    : 'Không nhắc'}
                </dd>
              </div>
              <div>
                <dt>Cách bắt đầu</dt>
                <dd aria-live="polite">{choiceTitle}</dd>
              </div>
            </dl>
          </div>

          {confirming ? (
            <Link
              className="btn btn--primary btn--block lp2-btn"
              data-pull=""
              href={PLACEMENT_TEST_HREF}
            >
              Làm bài ngay
              <Icon name="arrow-right" className="obw-cta__arrow" />
            </Link>
          ) : toTest ? (
            <button
              className="btn btn--primary btn--block lp2-btn"
              data-pull=""
              type="button"
              onClick={() => setConfirming(true)}
            >
              Tiếp tục
              <Icon name="arrow-right" className="obw-cta__arrow w-only" />
            </button>
          ) : (
            <Link
              className="btn btn--primary btn--block lp2-btn"
              data-pull=""
              href="/learn"
            >
              {`Bắt đầu học HSK ${String(goal.targetBand)}`}
              <Icon name="arrow-right" className="obw-cta__arrow w-only" />
            </Link>
          )}
          {confirming ? (
            <button
              className="btn btn--ghost btn--block"
              type="button"
              onClick={() => setConfirming(false)}
            >
              Quay lại
            </button>
          ) : (
            <Link
              className="btn btn--outline btn--block obc-back w-only"
              href={backHref}
            >
              Quay lại
            </Link>
          )}
          <Link
            className={confirming ? 'obc-later obc-later--alt' : 'obc-later'}
            href="/learn"
          >
            {confirming
              ? `Học lộ trình HSK ${String(goal.targetBand)} thay vì làm bài`
              : 'Làm sau'}
          </Link>
          <p className="obw-summary__note w-only">
            <Icon name="info" />
            {toTest
              ? 'Tiếp theo: bài kiểm tra xếp trình độ (~15 phút).'
              : 'Tiếp theo: lộ trình học của bạn.'}
          </p>
        </div>
      </main>
    </div>
  );
}

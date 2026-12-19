'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { LearnerBrand } from '@/features/learner-shell/learner-brand';

import { ONBOARDING_ERROR_MESSAGES } from './onboarding-messages';
import type { LevelItem } from './onboarding-contract';
import {
  availableBands,
  offeredBand,
  parseGoalPageSearchParams,
  resolveLevelForBand,
  type LearningPurpose,
} from './onboarding-values';
import { useRadioGroup } from './use-radio-group';

const PURPOSES: Array<{
  id: LearningPurpose;
  label: string;
  icon: string;
}> = [
  {
    id: 'communication',
    label: 'Giao tiếp',
    icon: 'message-circle',
  },
  {
    id: 'study_abroad',
    label: 'Du học',
    icon: 'graduation-cap',
  },
  {
    id: 'hsk_exam',
    label: 'Thi HSK',
    icon: 'book-open',
  },
  {
    id: 'work',
    label: 'Công việc',
    icon: 'briefcase',
  },
];

const PURPOSE_IDS: readonly LearningPurpose[] = [
  'communication',
  'study_abroad',
  'hsk_exam',
  'work',
] as const;

const LEVEL_ALERT_ID = 'level-alert';

const BACK_HREF = '/onboarding/course';

/* Step indicator of the onboarding flow (Q362: the goal screen is 2/5). The
   mobile chrome and the web nav (`.obw-steps`) both read these constants so
   the two copies cannot drift apart. */
const STEP_INDEX = 2;
const STEP_TOTAL = 5;
const STEP_MARKS = [1, 2, 3, 4, 5] as const;

export const LEVELS_INFO: Record<
  number,
  { title: string; desc: [string, string] }
> = {
  1: {
    title: 'HSK 1 ~ 500 từ vựng',
    desc: ['Hiểu và dùng các câu rất đơn giản', 'trong giao tiếp cơ bản.'],
  },
  2: {
    title: 'HSK 2 ~ 1.272 từ vựng',
    desc: ['Trao đổi trực tiếp về các chủ đề', 'quen thuộc hằng ngày.'],
  },
  3: {
    title: 'HSK 3 ~ 2.245 từ vựng',
    desc: ['Có thể giao tiếp trong các tình huống', 'hàng ngày đơn giản.'],
  },
  4: {
    title: 'HSK 4 ~ 3.245 từ vựng',
    desc: [
      'Thảo luận nhiều chủ đề và giao tiếp',
      'trôi chảy với người bản ngữ.',
    ],
  },
  5: {
    title: 'HSK 5 ~ 4.316 từ vựng',
    desc: ['Đọc báo, xem phim và diễn đạt', 'ý kiến mạch lạc.'],
  },
  6: {
    title: 'HSK 6 ~ 5.456 từ vựng',
    desc: [
      'Hiểu thông tin phức tạp và diễn đạt',
      'lưu loát bằng lời nói và văn viết.',
    ],
  },
  7: {
    title: 'HSK 7 ~ 11.092 từ vựng (chung cấp 7–9)',
    desc: ['Sử dụng tiếng Trung trong học thuật', 'và công việc chuyên môn.'],
  },
  8: {
    title: 'HSK 8 ~ 11.092 từ vựng (chung cấp 7–9)',
    desc: ['Xử lý văn bản và thảo luận chuyên sâu', 'ở mức độ cao.'],
  },
  9: {
    title: 'HSK 9 ~ 11.092 từ vựng (chung cấp 7–9)',
    desc: ['Thành thạo gần như người bản ngữ', 'trong mọi lĩnh vực.'],
  },
};

const DEFAULT_LEVEL_INFO: { title: string; desc: [string, string] } = {
  title: 'HSK 3 ~ 2.245 từ vựng',
  desc: ['Có thể giao tiếp trong các tình huống', 'hàng ngày đơn giản.'],
};

export function OnboardingGoalForm({
  initialPurpose,
  initialBand,
  levels,
  notice,
}: {
  initialPurpose: LearningPurpose;
  initialBand: number;
  levels: LevelItem[];
  notice?: 'content_unavailable';
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Back/forward restores cached RSC props from the first render, so the URL
  // (kept in sync via replaceState) is the source of truth; props are fallback.
  const [urlSelection] = useState(() =>
    parseGoalPageSearchParams({
      purpose: searchParams.get('purpose') ?? undefined,
      band: searchParams.get('band') ?? undefined,
    }),
  );
  const [purpose, setPurpose] = useState<LearningPurpose>(
    urlSelection.purpose ?? initialPurpose,
  );
  // Q503: the levels come with at least one lesson; the others are not shown.
  const bands = availableBands(levels);
  const [band, setBand] = useState<number>(() =>
    offeredBand(bands, urlSelection.band ?? initialBand),
  );
  const [noticeDismissed, setNoticeDismissed] = useState(false);

  const updateSelection = (newPurpose: LearningPurpose, newBand: number) => {
    // Re-clicking the current choice is not a change; keep the notice.
    if (newPurpose === purpose && newBand === band) return;
    setPurpose(newPurpose);
    setBand(newBand);
    setNoticeDismissed(true);
    window.history.replaceState(
      null,
      '',
      `?purpose=${newPurpose}&band=${newBand}`,
    );
  };

  const handlePurposeChange = (newPurpose: LearningPurpose) => {
    updateSelection(newPurpose, band);
  };

  const handleBandChange = (newBand: number) => {
    updateSelection(purpose, newBand);
  };

  const purposeGroup = useRadioGroup({
    items: PURPOSE_IDS,
    onChange: handlePurposeChange,
  });

  const bandGroup = useRadioGroup({
    items: bands,
    onChange: handleBandChange,
  });

  const level = resolveLevelForBand(levels, band);
  const isLevelAvailable = level !== null;

  const handleContinue = () => {
    if (!isLevelAvailable) return;
    router.push(`/onboarding/plan?purpose=${purpose}&band=${band}`);
  };

  const levelInfo = LEVELS_INFO[band] ?? DEFAULT_LEVEL_INFO;
  const purposeLabel =
    PURPOSES.find((item) => item.id === purpose)?.label ?? 'Giao tiếp';

  return (
    <div className="w-public">
      {/* Nav web (chỉ từ 1024px; mẫu web/onboarding-goal.html + css/onboarding.css).
          Chrome mobile bên dưới giữ nguyên và được ẩn bằng `.m-only`. */}
      <header className="w-pubnav obw-nav w-only">
        {/* Q362: back always returns to the course step (replaces Q9). */}
        <Link className="icon-btn" href={BACK_HREF} aria-label="Quay lại">
          <svg className="icon" aria-hidden="true">
            <use href="#i-arrow-left" />
          </svg>
        </Link>
        <LearnerBrand href="/learn" />
        <div className="obw-steps">
          <ol aria-hidden="true">
            {STEP_MARKS.map((mark) => (
              <li
                key={mark}
                className={mark <= STEP_INDEX ? 'is-done' : undefined}
              />
            ))}
          </ol>
          <span
            aria-current="step"
            aria-label={`Bước ${STEP_INDEX} trên ${STEP_TOTAL}`}
          >
            {STEP_INDEX}/{STEP_TOTAL}
          </span>
        </div>
      </header>

      {/* `.obw-col` là hộp thường dưới 1024px nên bố cục mobile không đổi;
          từ 1024px nó là cột trái của `.w-grid--main-aside`, còn `.obw-summary`
          (chính là `.ob__footer` cũ) là panel tóm tắt dính bên phải. */}
      <main className="app ob w-wrap obw-body w-grid w-grid--main-aside">
        <div className="obw-col">
          <div className="ob__top m-only">
            <Link className="icon-btn" href={BACK_HREF} aria-label="Quay lại">
              <svg className="icon" aria-hidden="true">
                <use href="#i-arrow-left" />
              </svg>
            </Link>
            <div className="ob__dots" aria-hidden="true">
              {STEP_MARKS.map((mark) => (
                <i
                  key={mark}
                  className={mark === STEP_INDEX ? 'is-on' : undefined}
                />
              ))}
            </div>
            <p className="ob__step" aria-current="step">
              <span aria-hidden="true">
                {STEP_INDEX}/{STEP_TOTAL}
              </span>
              <span className="sr-only">
                {`Bước ${STEP_INDEX} trên ${STEP_TOTAL}`}
              </span>
            </p>
          </div>

          <h1 className="ob__title w-h1">Mục tiêu học tập của bạn là gì?</h1>
          <p className="ob__sub w-lead">
            {/* `{' '}` giữ đúng khoảng cách của mẫu khi bản web ẩn `<br>` (V2);
                trên mobile khoảng trắng cuối dòng bị CSS bỏ nên không xê dịch
                pixel. */}
            Chọn mục tiêu phù hợp để chúng tôi <br />
            đề xuất lộ trình tốt nhất
          </p>

          {notice === 'content_unavailable' && !noticeDismissed && (
            <div className="alert alert--error" role="alert">
              <svg className="icon icon--sm" aria-hidden="true">
                <use href="#i-alert-triangle" />
              </svg>
              <span>
                {ONBOARDING_ERROR_MESSAGES.goalContentUnavailableNotice}
              </span>
            </div>
          )}

          <h2 className="ob__h2 w-h3 obw-goals__title w-only" id="goal-title">
            Mục tiêu
          </h2>
          <div
            className="goal-grid obw-goals w-grid w-grid--4"
            role="radiogroup"
            aria-label="Mục tiêu học tập"
          >
            {PURPOSES.map((p, index) => {
              const isSelected = purpose === p.id;
              return (
                <button
                  key={p.id}
                  className="goal obw-goal"
                  data-pull=""
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => handlePurposeChange(p.id)}
                  onKeyDown={(e) => purposeGroup.handleKeyDown(e, index)}
                >
                  <svg className="goal__check" aria-hidden="true">
                    <use href="#i-check-circle" />
                  </svg>
                  <Icon name={p.icon} size={32} className="goal__icon" />
                  {p.label}
                </button>
              );
            })}
          </div>

          <h2 className="ob__h2 ob__section w-h3">
            Bạn muốn đạt trình độ HSK nào?
          </h2>
          <p className="ob__sub ob__sub--tight w-muted">Chọn cấp độ mục tiêu</p>
          <div
            className={`levels obw-levels${bands.length < 9 ? ' levels--few' : ''}`}
            role="radiogroup"
            aria-label="Cấp độ HSK mục tiêu"
            id="levels"
          >
            {bands.map((b, index) => {
              const isSelected = band === b;
              return (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => handleBandChange(b)}
                  onKeyDown={(e) => bandGroup.handleKeyDown(e, index)}
                >
                  {b}
                </button>
              );
            })}
          </div>

          <div
            className={
              isLevelAvailable
                ? 'level-info obw-info w-card'
                : 'alert alert--error'
            }
            aria-live="polite"
          >
            {isLevelAvailable ? (
              <>
                <svg className="icon" aria-hidden="true">
                  <use href="#i-star-fill" />
                </svg>
                <div>
                  <strong id="level-title">{levelInfo.title}</strong>
                  <p id="level-desc">
                    {/* `{' '}` giữ đúng khoảng cách của mẫu khi bản web ẩn
                        `<br>` (V2); khoảng trắng cuối dòng bị CSS bỏ trên
                        mobile nên không xê dịch pixel. */}
                    <span>{levelInfo.desc[0]}</span> <br />
                    <span>{levelInfo.desc[1]}</span>
                  </p>
                </div>
              </>
            ) : (
              <span id={LEVEL_ALERT_ID}>
                {ONBOARDING_ERROR_MESSAGES.levelUnavailableAlert(band)}
              </span>
            )}
          </div>
        </div>

        {/* Panel tóm tắt = `.ob__footer` của mobile (một nút "Tiếp tục" duy
            nhất trong DOM, Q78); phần chỉ có ở web bọc `.w-only`. */}
        <div className="ob__footer w-card obw-summary">
          <div className="obw-summary__panel w-only">
            <h2 className="w-h3" id="sum-title">
              Lựa chọn của bạn
            </h2>
            <dl className="obw-summary__list">
              <div>
                <dt>Mục tiêu</dt>
                <dd id="sum-goal">{purposeLabel}</dd>
              </div>
              <div>
                <dt>Trình độ mục tiêu</dt>
                <dd id="sum-level">{`HSK ${band}`}</dd>
              </div>
            </dl>
          </div>
          <button
            className="btn btn--primary btn--block lp2-btn"
            data-pull=""
            type="button"
            aria-disabled={!isLevelAvailable ? 'true' : undefined}
            aria-describedby={!isLevelAvailable ? LEVEL_ALERT_ID : undefined}
            onClick={handleContinue}
          >
            Tiếp tục
            <svg className="icon obw-cta__arrow w-only" aria-hidden="true">
              <use href="#i-arrow-right" />
            </svg>
          </button>
          <p className="obw-summary__note w-only">
            <svg className="icon" aria-hidden="true">
              <use href="#i-info" />
            </svg>
            Tiếp theo: chọn thời gian học mỗi ngày.
          </p>
        </div>
      </main>
    </div>
  );
}

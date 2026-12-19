'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import type { CourseSummary } from '@/features/learner-course/course-model';
import {
  createCourseTransport,
  type CourseTransport,
} from '@/features/learner-course/course-transport';
import { LearnerBrand } from '@/features/learner-shell/learner-brand';

import { useRadioGroup } from './use-radio-group';

/* Step indicator (Q362: the course screen is 1/5). */
const STEP_INDEX = 1;
const STEP_TOTAL = 5;
const STEP_MARKS = [1, 2, 3, 4, 5] as const;

const ERROR_ID = 'course-error';

/** ADR-009 Q-C4: the default course, preselected and tagged for newcomers. */
const DEFAULT_COURSE_CODE = 'HSK3_TOPIC';

/**
 * Q362 + ADR-009 §4 (GĐ5 M2.12c): every course that is not a topic course
 * (textbook, specialty) skips the goal screen with hidden hsk_exam/band 1.
 */
function skipsGoal(course: CourseSummary): boolean {
  return course.kind !== 'topic';
}

function nextHref(course: CourseSummary): string {
  return skipsGoal(course)
    ? `/onboarding/plan?purpose=hsk_exam&band=1&course=${encodeURIComponent(course.code)}`
    : '/onboarding/goal';
}

function nextStepLabel(course: CourseSummary): string {
  return skipsGoal(course)
    ? 'Chọn thời gian học mỗi ngày'
    : 'Chọn cấp HSK mục tiêu';
}

function mobileNote(course: CourseSummary): string {
  if (course.kind === 'textbook') {
    return 'Bước tiếp theo: chọn thời gian học mỗi ngày (khoá giáo trình không hỏi cấp HSK 3.0).';
  }
  return skipsGoal(course)
    ? 'Bước tiếp theo: chọn thời gian học mỗi ngày (khoá chuyên ngành không hỏi cấp HSK 3.0).'
    : 'Bước tiếp theo: chọn cấp HSK mục tiêu.';
}

function initialCode(courses: readonly CourseSummary[]): string | null {
  return (
    courses.find((c) => c.isCurrent)?.code ??
    courses.find((c) => c.code === DEFAULT_COURSE_CODE)?.code ??
    courses[0]?.code ??
    null
  );
}

export function OnboardingCourseForm({
  courses,
  transport = createCourseTransport(),
}: {
  courses: CourseSummary[];
  transport?: Pick<CourseTransport, 'setCurrent'>;
}) {
  const router = useRouter();
  const [code, setCode] = useState<string | null>(() => initialCode(courses));
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const codes = courses.map((c) => c.code);
  const group = useRadioGroup({ items: codes, onChange: setCode });
  const selected = courses.find((c) => c.code === code) ?? null;

  const handleContinue = async () => {
    if (!selected || pending) return;
    setPending(true);
    setFailed(false);
    const result = await transport.setCurrent(selected.code);
    if (result.ok) {
      router.push(nextHref(selected));
      return;
    }
    setPending(false);
    setFailed(true);
  };

  return (
    <div className="w-public">
      <header className="w-pubnav obw-nav w-only">
        <span className="icon-btn" aria-hidden="true" />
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

      <main className="app ob w-wrap obw-body w-grid w-grid--main-aside">
        <div className="obw-col">
          <div className="ob__top m-only">
            <span className="icon-btn" aria-hidden="true" />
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

          <h1 className="ob__title w-h1">Bạn muốn bắt đầu với khoá nào?</h1>
          <p className="ob__sub w-lead" id="pick-sub">
            Chọn một khoá để học trước. <span className="w-only">Bạn có</span>
            <span className="m-only">Có</span> thể theo thêm hoặc đổi khoá bất
            cứ lúc nào.
          </p>

          {courses.length === 0 ? (
            <div className="alert alert--error" role="alert">
              <svg className="icon icon--sm" aria-hidden="true">
                <use href="#i-alert-triangle" />
              </svg>
              <span>Chưa có khoá học nào mở. Vui lòng quay lại sau.</span>
            </div>
          ) : (
            <>
              <h2 className="w-h3 obw-pick__title w-only" id="pick-title">
                Khoá học
              </h2>
              <div
                className="ob-pick"
                role="radiogroup"
                aria-label="Khoá học"
                aria-describedby="pick-sub"
              >
                {courses.map((course, index) => {
                  const isSelected = course.code === code;
                  return (
                    <button
                      key={course.code}
                      className="ob-option"
                      data-pull=""
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      tabIndex={isSelected ? 0 : -1}
                      onClick={() => setCode(course.code)}
                      onKeyDown={(e) => group.handleKeyDown(e, index)}
                    >
                      <span className="ob-option__icon" aria-hidden="true">
                        <svg className="icon">
                          <use
                            href={
                              course.kind === 'textbook'
                                ? '#i-book'
                                : '#i-layers'
                            }
                          />
                        </svg>
                      </span>
                      <span className="ob-option__body">
                        {course.code === DEFAULT_COURSE_CODE && (
                          <span className="ob-rec">Gợi ý cho người mới</span>
                        )}
                        <b>{course.title}</b>
                        {course.description && (
                          <span className="ob-option__desc">
                            {course.description}
                          </span>
                        )}
                      </span>
                      <span className="ob-option__radio" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
              {selected && (
                <p className="ob-note m-only" aria-live="polite">
                  <svg className="icon" aria-hidden="true">
                    <use href="#i-info" />
                  </svg>
                  <span>{mobileNote(selected)}</span>
                </p>
              )}
            </>
          )}
        </div>

        {selected && (
          <div className="ob__footer w-card obw-summary">
            <div className="obw-summary__panel w-only">
              <h2 className="w-h3">Lựa chọn của bạn</h2>
              <dl className="obw-summary__list">
                <div>
                  <dt>Khoá</dt>
                  <dd>{selected.title}</dd>
                </div>
                <div>
                  <dt>Bước tiếp theo</dt>
                  <dd>{nextStepLabel(selected)}</dd>
                </div>
              </dl>
            </div>
            {failed && (
              <div className="alert alert--error" role="alert" id={ERROR_ID}>
                <svg className="icon icon--sm" aria-hidden="true">
                  <use href="#i-alert-triangle" />
                </svg>
                <span>Chưa chọn được khoá. Vui lòng thử lại.</span>
              </div>
            )}
            <button
              className="btn btn--primary btn--block lp2-btn ob-next"
              data-pull=""
              type="button"
              aria-disabled={pending ? 'true' : undefined}
              aria-busy={pending ? 'true' : undefined}
              aria-describedby={failed ? ERROR_ID : undefined}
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
              Chỉ khoá Chủ đề HSK 3.0 mới hỏi cấp HSK mục tiêu. Đổi khoá sau này
              không làm mất tiến độ.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

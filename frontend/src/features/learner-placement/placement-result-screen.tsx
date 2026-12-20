'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { goToConsent } from '@/lib/api/learner-session-failure';

import { PlacementHeroBadge } from './placement-hero-badge';
import { PLACEMENT_SKILL_LABELS, PLACEMENT_TEST_HREF } from './placement-model';
import { PlacementRadar } from './placement-radar';
import {
  CONFIDENCE_LABELS,
  CONFIDENCE_REASONS,
  applyLabel,
  placementDuration,
  placementReviewHref,
  recommendedLabel,
  recommendedRung,
  skillPercent,
  type PlacementResult,
} from './placement-result-model';
import {
  placementTransport,
  type PlacementFailure,
} from './placement-transport';

/** Names the new goal: the button only mentions it when it is higher. */
function goalChanged(rung: number | null): string {
  const now = rung === null ? '' : ` (hiện là HSK ${String(rung)})`;
  return `Mục tiêu của bạn vừa thay đổi${now}. Hãy xem lại rồi xác nhận lần nữa.`;
}
const CONFIRM_AGAIN = 'Chưa áp dụng được. Hãy xem lại rồi xác nhận lần nữa.';
const RELOAD_FAILED = 'Chưa tải lại được kết quả. Kiểm tra mạng rồi thử lại.';
const GOAL_REQUIRED = 'Bạn cần đặt mục tiêu học trước khi áp dụng kết quả.';
const NOT_COMPLETED = 'Bài này chưa hoàn thành nên chưa áp dụng được.';
// 404: placement off, the attempt gone, or the level no longer published.
const UNAVAILABLE =
  'Chưa áp dụng được: bài xếp trình độ hoặc cấp đề xuất hiện không khả dụng.';
const APPLY_FAILED = 'Chưa áp dụng được. Kiểm tra mạng rồi thử lại.';
const APPLY_REJECTED = 'Chưa áp dụng được kết quả này. Vui lòng tải lại trang.';
const NOT_APPLICABLE =
  'Bạn vừa chuyển sang khoá giáo trình nên chưa áp dụng được. Lộ trình hiện tại của bạn không thay đổi.';
const RATE_LIMITED = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.';

type Problem = {
  message: string;
  action: 'apply' | 'reload' | 'goal' | 'test' | null;
};

/**
 * M2.3b Pha B: the result screen (spec §4.4, §4.5, §5; mockups
 * web/placement-result.html and mobile/placement-result.html, without the
 * 12-week roadmap and scores out of 100, PO 03/12/2026). Nothing changes
 * until the learner confirms (#13).
 */
export function PlacementResultScreen({
  initialResult,
  initialGoalRung,
  textbook: initialTextbook,
}: {
  initialResult: PlacementResult;
  /** HSK rung of the active goal; null when there is none. */
  initialGoalRung: number | null;
  /** Q374: a textbook learner reads the result for reference only. */
  textbook: boolean;
}) {
  const router = useRouter();
  const [result, setResult] = useState(initialResult);
  const [textbook, setTextbook] = useState(initialTextbook);
  const [goalRung, setGoalRung] = useState(initialGoalRung);
  const [appliedElsewhere, setAppliedElsewhere] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const busyRef = useRef(false);
  // The confirming button, "Vào lộ trình" once applied, or the way home once
  // the result is only for reference.
  const mainRef = useRef<HTMLButtonElement & HTMLAnchorElement>(null);
  const [focusTick, setFocusTick] = useState(0);
  // A retry for the same goal resends the same key (§4.6).
  const keyRef = useRef<{ goalId: number | null; key: string } | null>(null);

  const label = recommendedLabel(result);
  const rung = recommendedRung(result);
  const applied = appliedElsewhere || result.applied.appliedAt !== null;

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

  // The button that had focus ("Thử lại", or apply itself) may be gone.
  useEffect(() => {
    if (focusTick > 0) mainRef.current?.focus();
  }, [focusTick]);

  /** Refused as stale: show the fresh result and let the learner confirm. */
  const reload = async () => {
    const fresh = await placementTransport.result(result.id);
    if (!fresh.ok) {
      if (!redirected(fresh)) {
        setProblem({ message: RELOAD_FAILED, action: 'reload' });
      }
      return;
    }
    setResult(fresh.data);
    const nextRung = fresh.data.currentGoal?.targetBand ?? null;
    setGoalRung(nextRung);
    const sameGoal =
      (fresh.data.currentGoal?.id ?? null) === (result.currentGoal?.id ?? null);
    setProblem({
      message: sameGoal ? CONFIRM_AGAIN : goalChanged(nextRung),
      action: null,
    });
    setFocusTick((tick) => tick + 1);
  };

  const apply = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    const goalId = result.currentGoal?.id ?? null;
    if (keyRef.current === null || keyRef.current.goalId !== goalId) {
      keyRef.current = { goalId, key: crypto.randomUUID() };
    }
    setPending(true);
    // A pending "Thử lại" stays mounted so it keeps the focus.
    setProblem((previous) => (previous?.action === 'apply' ? previous : null));
    const response = await placementTransport.apply(result.id, {
      idempotencyKey: keyRef.current.key,
      expectedGoalId: goalId,
    });
    if (response.ok) {
      // Stays locked until /learn, with the new plan, replaces this screen.
      router.replace('/learn');
      return;
    }
    if (redirected(response)) return;
    const { code, reason } = response;
    if (
      code === 'PLACEMENT_GOAL_CHANGED' ||
      code === 'IDEMPOTENCY_KEY_REUSED'
    ) {
      keyRef.current = null;
      await reload();
    } else if (code === 'PLACEMENT_ALREADY_APPLIED') {
      setAppliedElsewhere(true);
      setProblem(null);
      setFocusTick((tick) => tick + 1);
    } else if (code === 'PLACEMENT_NOT_APPLICABLE') {
      // Q384: the current course changed while this screen was open.
      setTextbook(true);
      setProblem({ message: NOT_APPLICABLE, action: null });
      setFocusTick((tick) => tick + 1);
    } else if (code === 'PLACEMENT_GOAL_REQUIRED') {
      setProblem({ message: GOAL_REQUIRED, action: 'goal' });
    } else if (code === 'PLACEMENT_NOT_COMPLETED') {
      setProblem({ message: NOT_COMPLETED, action: 'test' });
    } else if (reason === 'conflict') {
      // A.6: usually the recommended level has no ready lesson any more.
      setProblem({
        message: `Chưa áp dụng được: ${label} có thể chưa có bài học. Lộ trình hiện tại của bạn không thay đổi.`,
        action: null,
      });
    } else if (reason === 'unavailable') {
      setProblem({ message: UNAVAILABLE, action: null });
    } else if (reason === 'rejected') {
      setProblem({ message: APPLY_REJECTED, action: null });
    } else {
      setProblem({
        message: reason === 'rate_limited' ? RATE_LIMITED : APPLY_FAILED,
        action: 'apply',
      });
    }
    busyRef.current = false;
    setPending(false);
  };

  const retry = async () => {
    if (problem?.action === 'apply') return apply();
    if (busyRef.current) return;
    busyRef.current = true;
    setPending(true);
    await reload();
    busyRef.current = false;
    setPending(false);
  };

  return (
    <div className="app prx">
      <header className="prx-bar">
        <Link className="icon-btn" href="/learn" aria-label="Quay lại">
          <Icon name="arrow-left" size={24} />
        </Link>
        <p className="prx-bar__title w-only">Kết quả xếp trình độ</p>
        <Link className="prx-bar__again w-only" href={PLACEMENT_TEST_HREF}>
          Làm lại
          <Icon name="rotate-cw" size={16} />
        </Link>
      </header>

      <main className="prx-body">
        <section className="prx-hero" aria-labelledby="prx-title">
          <PlacementHeroBadge rung={rung} />
          <div className="prx-hero__body">
            <p className="prx-kicker w-only">Đã chấm xong bài xếp trình độ</p>
            <h1 className="prx-title" id="prx-title">
              {result.atLeast ? 'Bạn đạt ít nhất ' : 'Bạn nên bắt đầu từ '}
              <span className="prx-hsk">{label}</span>
            </h1>
            {!result.atLeast && rung !== null && rung < 9 ? (
              <p className="prx-lead">{`Cùng bứt phá lên HSK ${String(rung + 1)} nhé!`}</p>
            ) : null}
            <p className="prx-score">
              <b>{result.correctCount}</b>
              <span>{`/${String(result.answeredCount)} câu đúng`}</span>
              <span className="prx-dot" aria-hidden="true">
                ·
              </span>
              <span>{`Thời gian ${placementDuration(result.durationSeconds)}`}</span>
            </p>
            <p className={`prx-badge prx-badge--${result.confidence}`}>
              <Icon
                name={
                  result.confidence === 'sufficient' ? 'check-circle' : 'info'
                }
                size={16}
              />
              {CONFIDENCE_LABELS[result.confidence]}
            </p>
            {result.confidence === 'provisional' ? (
              <ul
                className="prx-reasons"
                aria-label="Vì sao đây là kết quả tạm"
              >
                {result.confidenceReasons.map((reason) => (
                  <li key={reason}>{CONFIDENCE_REASONS[reason]}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>

        <section className="prx-skills" aria-labelledby="prx-skills-title">
          <h2 className="prx-h2" id="prx-skills-title">
            Phân tích kỹ năng
          </h2>
          {/* Mobile mockup: radar; web mockup: one bar per skill. */}
          <div className="m-only">
            <PlacementRadar skills={result.skills} />
          </div>
          <ul className="prx-bars w-only">
            {result.skills.map((skill) => (
              <li key={skill.skill}>
                <span className="prx-bars__name">
                  {PLACEMENT_SKILL_LABELS[skill.skill]}
                </span>
                <span
                  className="progress"
                  role="img"
                  aria-label={`${PLACEMENT_SKILL_LABELS[skill.skill]}: ${String(skill.correct)} trên ${String(skill.answered)} câu đúng`}
                >
                  <span className={`pct-${String(skillPercent(skill))}`} />
                </span>
                <span className="prx-bars__value" aria-hidden="true">
                  {`${String(skill.correct)}/${String(skill.answered)}`}
                </span>
              </li>
            ))}
          </ul>
          <p className="prx-fine">
            Điểm kỹ năng dùng để gợi ý bài học, không phải điểm thi HSK.
          </p>
        </section>

        <div className="prx-actions">
          {applied ? (
            <>
              <p className="prx-note" role="status">
                <Icon name="check-circle" size={16} />
                Bạn đã áp dụng kết quả này.
              </p>
              <Link
                className="btn btn--primary prx-main lp2-btn"
                data-pull=""
                href="/learn"
                ref={mainRef}
              >
                Vào lộ trình
              </Link>
            </>
          ) : textbook ? (
            <p className="prx-note">
              <Icon name="info" size={16} />
              Bạn đang học khoá giáo trình nên kết quả này chỉ để tham khảo.
            </p>
          ) : (
            <button
              className="btn btn--primary prx-main lp2-btn"
              data-pull=""
              type="button"
              ref={mainRef}
              aria-disabled={pending ? 'true' : undefined}
              aria-busy={pending ? 'true' : undefined}
              onClick={() => void apply()}
            >
              {pending ? 'Đang áp dụng…' : applyLabel(result, goalRung)}
              <Icon name="arrow-right" />
            </button>
          )}

          {problem && !applied ? (
            <div className="alert alert--error prx-alert" role="alert">
              <Icon name="alert-triangle" size={16} />
              <span>{problem.message}</span>
              {problem.action === 'apply' || problem.action === 'reload' ? (
                <button
                  className="btn btn--outline prx-alert__action"
                  type="button"
                  aria-disabled={pending ? 'true' : undefined}
                  onClick={() => void retry()}
                >
                  Thử lại
                </button>
              ) : null}
              {problem.action === 'goal' ? (
                <Link
                  className="btn btn--outline prx-alert__action"
                  href={`/onboarding/goal?band=${String(rung ?? 1)}`}
                >
                  Đặt mục tiêu
                </Link>
              ) : null}
              {problem.action === 'test' ? (
                <Link
                  className="btn btn--outline prx-alert__action"
                  href={PLACEMENT_TEST_HREF}
                >
                  Mở bài kiểm tra
                </Link>
              ) : null}
            </div>
          ) : null}

          <Link
            className="btn btn--outline"
            href={placementReviewHref(result.id)}
          >
            Xem lại từng câu
          </Link>
          <Link className="btn btn--outline" href={PLACEMENT_TEST_HREF}>
            <Icon name="rotate-cw" />
            Làm lại
          </Link>
          {applied ? null : (
            <Link
              className="prx-later"
              href="/learn"
              ref={textbook ? mainRef : undefined}
            >
              {textbook ? 'Về trang chủ' : 'Để sau'}
            </Link>
          )}
        </div>

        <p className="prx-fine">
          Kết quả này chỉ là gợi ý ban đầu. Bạn có thể làm lại bài xếp trình độ
          trong Hồ sơ.
        </p>
      </main>
    </div>
  );
}

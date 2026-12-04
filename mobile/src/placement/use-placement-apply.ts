/**
 * The result and its confirmation (web placement-result-screen, spec §4.6 and §5): nothing changes
 * until the learner confirms, one apply is in flight at a time, and a retry for the same goal resends
 * the same key.
 */
import { useEffect, useRef, useState } from 'react';

import { requestJson } from '../api/client';
import { parseCourseList } from '../api/learning-contract';
import { parseLevels } from '../api/onboarding-contract';
import type { PlacementResult } from '../api/placement-result-contract';
import { getConsentGate } from '../auth/app-session';
import { resetTo } from '../auth/reset-stack';
import type { AuthSession } from '../auth/session';
import { useSession } from '../auth/session-context';
import { useRefocus } from '../learn/use-refocus';
import { useResource } from '../learn/use-resource';
import { applyPlacement, latestPlacementResult, placementFailure, placementResult, type PlacementFailure } from './placement-api';
import { newIdempotencyKey } from './placement-model';
import { goalRungOf, recommendedLabel } from './placement-result-model';

export type ShownResult = {
  result: PlacementResult;
  /** Q374: a textbook learner reads the result for reference only. */
  textbook: boolean;
  /** HSK rung of the active goal; null when there is none. */
  goalRung: number | null;
};

const CONFIRM_AGAIN = 'Chưa áp dụng được. Hãy xem lại rồi xác nhận lần nữa.';
const RELOAD_FAILED = 'Chưa tải lại được kết quả. Kiểm tra mạng rồi thử lại.';
const GOAL_REQUIRED = 'Bạn cần đặt mục tiêu học trước khi áp dụng kết quả.';
const NOT_COMPLETED = 'Bài này chưa hoàn thành nên chưa áp dụng được.';
// 404: placement off, the attempt gone, or the level no longer published.
const UNAVAILABLE = 'Chưa áp dụng được: bài xếp trình độ hoặc cấp đề xuất hiện không khả dụng.';
const APPLY_FAILED = 'Chưa áp dụng được. Kiểm tra mạng rồi thử lại.';
// The web says "tải lại trang"; there is no page to reload here.
const APPLY_REJECTED = 'Chưa áp dụng được kết quả này. Vui lòng thử lại sau.';
const NOT_APPLICABLE = 'Bạn vừa chuyển sang khoá giáo trình nên chưa áp dụng được. Lộ trình hiện tại của bạn không thay đổi.';
const RATE_LIMITED = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.';

/** Names the new goal: the button only mentions it when it is higher. */
const goalChanged = (rung: number | null) =>
  `Mục tiêu của bạn vừa thay đổi${rung === null ? '' : ` (hiện là HSK ${rung})`}. Hãy xem lại rồi xác nhận lần nữa.`;

export type ApplyProblem = { message: string; action: 'apply' | 'reload' | 'goal' | 'test' | null };

async function goalRung(session: AuthSession, goal: PlacementResult['currentGoal']): Promise<number | null> {
  // A goal without a band takes the rung of its level.
  const levels = goal && goal.targetBand === null ? await requestJson(session, '/levels', parseLevels) : [];
  return goalRungOf(goal, levels);
}

/** True when something else takes over: the root layout sends an ended session to sign-in, the consent screen opens over this one. */
const takenOver = ({ reason }: PlacementFailure) => reason === 'auth' || (reason === 'consent' && getConsentGate().onConsentRequired() === 'redirected');

/** A refusal that resending would not change. */
function refusal(code: string | null, reason: PlacementFailure['reason'], result: PlacementResult): ApplyProblem {
  if (code === 'PLACEMENT_GOAL_REQUIRED') return { message: GOAL_REQUIRED, action: 'goal' };
  if (code === 'PLACEMENT_NOT_COMPLETED') return { message: NOT_COMPLETED, action: 'test' };
  if (reason === 'unavailable') return { message: UNAVAILABLE, action: null };
  // A.6: a bare conflict usually means the recommended level has no ready lesson any more.
  const noLesson = `Chưa áp dụng được: ${recommendedLabel(result)} có thể chưa có bài học. Lộ trình hiện tại của bạn không thay đổi.`;
  return { message: reason === 'conflict' ? noLesson : APPLY_REJECTED, action: null };
}

/** `shown: null`: there is no result to show (none yet, or placement is off). */
async function loadResult(session: AuthSession): Promise<{ shown: ShownResult | null }> {
  const [result, courses] = await Promise.all([
    latestPlacementResult(session).catch((error: unknown) => {
      if (placementFailure(error).reason === 'unavailable') return null;
      throw error;
    }),
    requestJson(session, '/learning/courses', parseCourseList),
  ]);
  if (!result) return { shown: null };
  const textbook = courses.some((course) => course.isCurrent && course.kind === 'textbook');
  return { shown: { result, textbook, goalRung: await goalRung(session, result.currentGoal) } };
}

export function usePlacementApply() {
  const session = useSession();
  const { data, status, retry, discard, setData } = useResource(loadResult);
  // The attempt the backend called applied already.
  const [appliedElsewhere, setAppliedElsewhere] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<ApplyProblem | null>(null);
  // Bumped when the control with the screen reader's focus is gone.
  const [focusTick, setFocusTick] = useState(0);
  const busy = useRef(false);
  const alive = useRef(true);
  const keyRef = useRef<{ goalId: number | null; key: string } | null>(null);
  const shown = data?.shown ?? null;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (data && !data.shown) resetTo('/home');
  }, [data]);

  // Back from another screen: the goal or the course may have changed.
  useRefocus(() => {
    if (busy.current) return;
    setProblem(null);
    retry();
  });

  const patch = (next: Partial<ShownResult>) => setData((previous) => (previous?.shown ? { shown: { ...previous.shown, ...next } } : previous));

  const unlock = () => {
    busy.current = false;
    setPending(false);
  };

  const say = (next: ApplyProblem | null) => {
    setProblem(next);
    setFocusTick((tick) => tick + 1);
  };

  /** Refused as stale: show the fresh result and let the learner confirm. */
  const reload = async (previous: PlacementResult) => {
    let fresh: PlacementResult;
    let rung: number | null;
    try {
      fresh = await placementResult(session, previous.id);
      rung = await goalRung(session, fresh.currentGoal);
    } catch (error) {
      if (alive.current) setProblem(takenOver(placementFailure(error)) ? null : { message: RELOAD_FAILED, action: 'reload' });
      return;
    }
    if (!alive.current) return;
    // The banner's "Thử lại" may have started a read since: it would be older than this one.
    discard();
    patch({ result: fresh, goalRung: rung });
    const sameGoal = (fresh.currentGoal?.id ?? null) === (previous.currentGoal?.id ?? null);
    say({ message: sameGoal ? CONFIRM_AGAIN : goalChanged(rung), action: null });
  };

  const apply = async () => {
    if (!shown || busy.current) return;
    busy.current = true;
    // A read still on its way is older than what the apply is about to learn.
    discard();
    const { result } = shown;
    const retried = problem?.action === 'apply';
    const goalId = result.currentGoal?.id ?? null;
    if (keyRef.current === null || keyRef.current.goalId !== goalId) keyRef.current = { goalId, key: newIdempotencyKey() };
    setPending(true);
    // A pending "Thử lại" stays mounted so it keeps the focus.
    setProblem((previous) => (previous?.action === 'apply' ? previous : null));
    try {
      await applyPlacement(session, result.id, { idempotencyKey: keyRef.current.key, expectedGoalId: goalId });
    } catch (error) {
      if (!alive.current) return;
      const failure = placementFailure(error);
      const { code, reason } = failure;
      if (takenOver(failure)) {
        setProblem(null);
      } else if (code === 'PLACEMENT_GOAL_CHANGED' || code === 'IDEMPOTENCY_KEY_REUSED') {
        keyRef.current = null;
        await reload(result);
      } else if (code === 'PLACEMENT_ALREADY_APPLIED') {
        setAppliedElsewhere(result.id);
        say(null);
      } else if (code === 'PLACEMENT_NOT_APPLICABLE') {
        // Q384: the current course changed while this screen was open.
        patch({ textbook: true });
        say({ message: NOT_APPLICABLE, action: null });
      } else if (reason === 'rate_limited' || reason === 'retry' || reason === 'consent') {
        setProblem({ message: reason === 'rate_limited' ? RATE_LIMITED : APPLY_FAILED, action: 'apply' });
      } else {
        // No "Thử lại" any more: if it was the control pressed, the screen reader moves on.
        (retried ? say : setProblem)(refusal(code, reason, result));
      }
      unlock();
      return;
    }
    // Stays locked until home, with the new plan, replaces this screen.
    if (alive.current) resetTo('/home');
  };

  const tryAgain = async () => {
    if (problem?.action === 'apply') return apply();
    if (!shown || busy.current) return;
    busy.current = true;
    setPending(true);
    await reload(shown.result);
    unlock();
  };

  return {
    shown,
    status,
    reload: retry,
    applied: shown !== null && (appliedElsewhere === shown.result.id || shown.result.applied.appliedAt !== null),
    pending,
    problem,
    focusTick,
    apply,
    tryAgain,
  };
}

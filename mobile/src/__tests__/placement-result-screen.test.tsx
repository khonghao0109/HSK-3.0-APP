/** The placement result and apply (M7.7c Pha B; web placement-result-screen, spec §4.4, §4.5, §5, Q372, Q374, Q381, Q383, Q384). */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, BackHandler, Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PlacementResultScreen from '../app/onboarding/placement/result';
import { getConsentGate } from '../auth/app-session';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

let mockHistory = true;
const mockFocusEffects: (() => void)[] = [];
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canDismiss: () => false, canGoBack: () => mockHistory },
    useFocusEffect: (effect: () => (() => void) | undefined) =>
      useEffect(() => {
        mockFocusEffects.push(effect);
        const cleanup = effect();
        return () => {
          mockFocusEffects.splice(mockFocusEffects.indexOf(effect), 1);
          cleanup?.();
        };
      }, [effect]),
  };
});

const meta = { requestId: 'r', timestamp: '2026-12-04T00:00:00.000Z' };
const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ success: true, data, meta }), { status });
const fail = (status: number, code: string) =>
  new Response(JSON.stringify({ success: false, error: { code, message: code }, meta }), { status });

const base = {
  id: 7,
  status: 'completed',
  completedAt: '2026-12-04T05:00:00.000Z',
  durationSeconds: 760,
  recommendedLevel: { id: 3, code: 'HSK3', name: 'HSK 3' },
  recommendedBand: null as number | null,
  atLeast: false,
  confidence: 'sufficient',
  confidenceReasons: [] as string[],
  finishReason: 'converged',
  answeredCount: 9,
  correctCount: 6,
  skills: [
    { skill: 'reading', answered: 6, correct: 4 },
    { skill: 'writing', answered: 3, correct: 2 },
  ],
  applied: { appliedAt: null as string | null, learningPlanId: null as number | null },
  currentGoal: { id: 11, targetLevelId: 2, targetBand: 2 as number | null } as { id: number; targetLevelId: number; targetBand: number | null } | null,
};
const result = (over: Partial<typeof base> = {}) => ({ ...base, ...over });
const course = (kind: string, isCurrent: boolean) => ({
  kind,
  curriculumVersion: null,
  description: null,
  code: `${kind}-1`,
  title: kind,
  enrolled: isCurrent,
  isCurrent,
  progress: { completedLessons: 0, totalLessons: 4 },
});
const courses = (...list: object[]) => ({ courses: list });
const applied = { placementId: 7, goal: { id: 12 }, learningPlan: { id: 21 } };

type Reply = Response | Promise<Response> | Error;
/** One queue of replies per "METHOD path"; the last one repeats. */
let replies: Record<string, (() => Reply)[]>;
const calls: { call: string; body: unknown }[] = [];
const request = jest.fn(async (path: string, init?: RequestInit) => {
  const call = `${init?.method ?? 'GET'} ${path}`;
  calls.push({ call, body: init?.body === undefined ? undefined : JSON.parse(String(init.body)) });
  const queue = replies[call];
  if (!queue?.length) throw new Error(`unexpected ${call}`);
  const reply = (queue.length > 1 ? queue.shift()! : queue[0]!)();
  if (reply instanceof Error) throw reply;
  return (await reply).clone();
});
const LATEST = 'GET /onboarding/placements/latest-result';
const ONE = 'GET /onboarding/placements/7/result';
const COURSES = 'GET /learning/courses';
const LEVELS = 'GET /levels';
const APPLY = 'POST /onboarding/placements/7/apply';
const on = (call: string, ...answers: (() => Reply)[]) => (replies[call] = answers);
const bodies = (call: string) => calls.filter((item) => item.call === call).map((item) => item.body as Record<string, unknown>);
const writes = () => calls.filter((item) => !item.call.startsWith('GET '));
/** A reply the test releases itself. */
function held() {
  let release: (response: Response) => void = () => undefined;
  const promise = new Promise<Response>((resolve) => (release = resolve));
  return { reply: () => promise, release: (response: Response) => act(async () => release(response)) };
}

let backHandlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
const hardwareBack = () => backHandlers.at(-1)?.({ type: 'hardwareBackPress', timeStamp: 0 });
const announce = jest.fn();
const textSize = (fontScale: number) => Dimensions.set({ window: { width: 412, height: 915, scale: 3, fontScale } });
beforeEach(() => {
  jest.clearAllMocks();
  textSize(1);
  const gate = getConsentGate();
  gate.onConsentRequired();
  gate.closed('accepted');
  jest.mocked(router.push).mockClear();
  mockHistory = true;
  mockFocusEffects.length = 0;
  replies = {};
  calls.length = 0;
  backHandlers = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
    backHandlers.push(handler);
    return { remove: () => void (backHandlers = backHandlers.filter((other) => other !== handler)) };
  });
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(announce);
  on(LATEST, () => ok(result()));
  on(COURSES, () => ok(courses(course('topic', true))));
});
afterEach(() => jest.restoreAllMocks());

const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const show = async () => {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={{ request } as never}>
        <PlacementResultScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await act(async () => undefined);
};
const press = async (name: string) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await act(async () => undefined);
};
const replaced = () => jest.mocked(router.replace).mock.calls.map(([to]) => to);
const pushed = () => jest.mocked(router.push).mock.calls.map(([to]) => to);
const APPLY_LABEL = 'Bắt đầu học HSK 3';

describe('the placement result', () => {
  it('says the level, the right answers and the time, and reads the chart out', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Bạn nên bắt đầu từ HSK 3' })).toBeTruthy();
    expect(screen.getByText('Cùng bứt phá lên HSK 4 nhé!')).toBeTruthy();
    expect(screen.getByText('6/9 câu đúng')).toBeTruthy();
    expect(screen.getByText('Thời gian 12:40')).toBeTruthy();
    expect(screen.getByText('Đủ tin cậy')).toBeTruthy();
    expect(screen.queryByText('Kết quả tạm')).toBeNull();
    expect(screen.getByRole('header', { name: 'Phân tích kỹ năng' })).toBeTruthy();
    expect(screen.getByLabelText('Tỉ lệ đúng theo kỹ năng. Đọc hiểu 4/6 câu đúng, Viết 2/3 câu đúng.')).toBeTruthy();
    expect(screen.getByText('Điểm kỹ năng dùng để gợi ý bài học, không phải điểm thi HSK.')).toBeTruthy();
    expect(screen.getByText('Kết quả này chỉ là gợi ý ban đầu. Bạn có thể làm lại bài xếp trình độ trong Hồ sơ.')).toBeTruthy();
    // Reading it changes nothing (#13).
    expect(writes()).toEqual([]);
  });

  it('shows counts only: no mark out of 100, no 12-week roadmap (Q383)', async () => {
    await show();
    expect(screen.getByText('6/9 câu đúng')).toBeTruthy();
    const shown = JSON.stringify(screen.toJSON());
    expect(shown).not.toMatch(/\/100|12 tuần|Lộ trình gợi ý|Xem lộ trình/);
  });

  it('has one chart axis per skill asked, with its count (Q372)', async () => {
    await show();
    const shown = JSON.stringify(screen.toJSON());
    expect(shown).toContain('Đọc hiểu');
    expect(shown).toContain('4/6');
    expect(shown).not.toContain('Nghe hiểu');
    expect(shown).not.toContain('"Nói"');
  });

  it('writes the recommended level on the shield of the art', async () => {
    on(LATEST, () => ok(result({ recommendedLevel: { id: 7, code: 'HSK7_9', name: 'HSK 7–9' }, recommendedBand: 8 })));
    await show();
    expect(screen.getByRole('header', { name: 'Bạn nên bắt đầu từ HSK 8' })).toBeTruthy();
    // The SVG text on the art, not the heading.
    expect(JSON.stringify(screen.toJSON())).toContain('"content":"8"');
  });

  it('says why a result is provisional (Q381)', async () => {
    on(LATEST, () =>
      ok(result({ confidence: 'provisional', confidenceReasons: ['too_few_questions', 'ceiling_reached', 'not_converged', 'bank_exhausted'] })),
    );
    await show();
    expect(screen.getByText('Kết quả tạm')).toBeTruthy();
    expect(screen.getByLabelText(/^Vì sao đây là kết quả tạm\. /)).toBeTruthy();
    for (const reason of [
      'Bạn mới làm ít câu nên kết quả chưa chắc chắn.',
      'Bạn đã tới cấp cao nhất hiện có câu hỏi, nên trình độ thật có thể cao hơn.',
      'Các câu trả lời chưa ổn định quanh một cấp.',
      'Đã hết câu hỏi phù hợp trước khi xác định được cấp.',
    ]) {
      expect(screen.getByText(reason)).toBeTruthy();
    }
  });

  it('says "ít nhất" at the ceiling, without cheering for a next level', async () => {
    on(LATEST, () => ok(result({ atLeast: true })));
    await show();
    expect(screen.getByRole('header', { name: 'Bạn đạt ít nhất HSK 3' })).toBeTruthy();
    expect(screen.queryByText(/Cùng bứt phá/)).toBeNull();
  });

  it('offers the review, a new attempt and later', async () => {
    await show();
    await press('Xem lại từng câu');
    expect(pushed()).toEqual(['/onboarding/placement/review/7']);
    await press('Làm lại');
    expect(replaced()).toEqual(['/onboarding/placement/test']);
    await press('Để sau');
    expect(replaced()).toEqual(['/onboarding/placement/test', '/home']);
    expect(writes()).toEqual([]);
  });

  it('goes back where it came from, or home when nothing is underneath', async () => {
    await show();
    await press('Quay lại');
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(hardwareBack()).toBeFalsy();
    mockHistory = false;
    expect(hardwareBack()).toBe(true);
    await press('Quay lại');
    expect(replaced()).toEqual(['/home', '/home']);
  });

  it('sits in a safe area, top and bottom', async () => {
    await show();
    let node = screen.getByText('Đủ tin cậy').parent;
    while (node && !node.props.edges) node = node.parent;
    expect(node?.props.edges).toMatchObject({ top: 'additive', bottom: 'additive' });
  });

  it('goes home when there is no result yet', async () => {
    on(LATEST, () => ok(null));
    await show();
    expect(replaced()).toEqual(['/home']);
  });

  it('goes home when placement is switched off', async () => {
    on(LATEST, () => fail(404, 'PLACEMENT_DISABLED'));
    await show();
    expect(replaced()).toEqual(['/home']);
  });

  it('offers to load again offline, and still leads home', async () => {
    on(LATEST, () => new NetworkError(), () => ok(result()));
    await show();
    expect(screen.getByText('Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Về trang chủ' })).toBeTruthy();
    await press('Thử lại');
    expect(screen.getByRole('header', { name: 'Bạn nên bắt đầu từ HSK 3' })).toBeTruthy();
  });

  it('reads the result again when the screen comes back into view', async () => {
    await show();
    expect(bodies(LATEST)).toHaveLength(1);
    on(LATEST, () => ok(result({ applied: { appliedAt: meta.timestamp, learningPlanId: 21 } })));
    await act(async () => mockFocusEffects.forEach((effect) => effect()));
    expect(bodies(LATEST)).toHaveLength(2);
    expect(screen.getByText('Bạn đã áp dụng kết quả này.')).toBeTruthy();
  });
});

describe('applying the result', () => {
  it('sends the goal on screen with a new key, then opens the new plan', async () => {
    on(APPLY, () => ok(applied, 201));
    await show();
    await press(APPLY_LABEL);
    expect(bodies(APPLY)).toEqual([{ expectedGoalId: 11, idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/) }]);
    expect(replaced()).toEqual(['/home']);
  });

  it('says when the level is below the goal', async () => {
    on(LATEST, () => ok(result({ currentGoal: { id: 11, targetLevelId: 4, targetBand: 4 } })));
    await show();
    expect(screen.getByRole('button', { name: 'Học từ HSK 3 (thấp hơn mục tiêu HSK 4)' })).toBeTruthy();
  });

  it('reads a goal without a band from its level', async () => {
    on(LATEST, () => ok(result({ currentGoal: { id: 11, targetLevelId: 5, targetBand: null } })));
    on(LEVELS, () => ok([{ id: 5, code: 'HSK5', name: 'HSK 5', orderIndex: 5, minBand: 5, maxBand: 5 }]));
    await show();
    expect(screen.getByRole('button', { name: 'Học từ HSK 3 (thấp hơn mục tiêu HSK 5)' })).toBeTruthy();
  });

  it('applies a provisional result too', async () => {
    on(LATEST, () => ok(result({ confidence: 'provisional', confidenceReasons: ['too_few_questions'] })));
    on(APPLY, () => ok(applied, 201));
    await show();
    await press(APPLY_LABEL);
    expect(replaced()).toEqual(['/home']);
  });

  it('sends one request however fast it is pressed, and stays locked once applied', async () => {
    const reply = held();
    on(APPLY, reply.reply);
    await show();
    const button = screen.getByRole('button', { name: APPLY_LABEL });
    await act(async () => {
      void fireEvent.press(button);
      void fireEvent.press(button);
    });
    expect(screen.getByRole('button', { name: 'Đang áp dụng…' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Đang áp dụng…' }));
    await reply.release(ok(applied, 201));
    expect(bodies(APPLY)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Đang áp dụng…' })).toBeDisabled();
    expect(replaced()).toEqual(['/home']);
  });

  it('keeps the result offline or when throttled, and retries with the same key', async () => {
    const again = held();
    on(
      APPLY,
      () => new NetworkError(),
      () => fail(503, 'SERVICE_UNAVAILABLE'),
      () => fail(429, 'RATE_LIMITED'),
      again.reply,
    );
    await show();
    await press(APPLY_LABEL);
    expect(screen.getByText('Chưa áp dụng được. Kiểm tra mạng rồi thử lại.')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Bạn nên bắt đầu từ HSK 3' })).toBeTruthy();
    await press('Thử lại');
    await press('Thử lại');
    expect(screen.getByText('Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.')).toBeTruthy();
    await press('Thử lại');
    // Pending: "Thử lại" stays, and a second press sends nothing.
    await press('Thử lại');
    await again.release(ok(applied, 201));
    expect(bodies(APPLY)).toHaveLength(4);
    expect(new Set(bodies(APPLY).map((body) => JSON.stringify(body))).size).toBe(1);
    expect(replaced()).toEqual(['/home']);
  });

  it('shows the new goal after it changed, and confirms again with a new key', async () => {
    on(APPLY, () => fail(409, 'PLACEMENT_GOAL_CHANGED'), () => ok(applied, 201));
    on(ONE, () => ok(result({ currentGoal: { id: 15, targetLevelId: 5, targetBand: 5 } })));
    await show();
    await press(APPLY_LABEL);
    expect(screen.getByText('Mục tiêu của bạn vừa thay đổi (hiện là HSK 5). Hãy xem lại rồi xác nhận lần nữa.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(bodies(APPLY)).toHaveLength(1);
    await press('Học từ HSK 3 (thấp hơn mục tiêu HSK 5)');
    const [first, second] = bodies(APPLY);
    expect(second).toMatchObject({ expectedGoalId: 15 });
    expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
  });

  it('takes a new key after the backend saw it reused', async () => {
    on(APPLY, () => fail(409, 'IDEMPOTENCY_KEY_REUSED'), () => ok(applied, 201));
    on(ONE, () => ok(result()));
    await show();
    await press(APPLY_LABEL);
    expect(screen.getByText('Chưa áp dụng được. Hãy xem lại rồi xác nhận lần nữa.')).toBeTruthy();
    await press(APPLY_LABEL);
    const [first, second] = bodies(APPLY);
    expect(second?.idempotencyKey).not.toBe(first?.idempotencyKey);
  });

  it('reads the result again, not applies, when that re-read failed', async () => {
    on(APPLY, () => fail(409, 'PLACEMENT_GOAL_CHANGED'));
    on(ONE, () => new NetworkError(), () => ok(result({ currentGoal: { id: 15, targetLevelId: 5, targetBand: null } })));
    on(LEVELS, () => ok([{ id: 5, code: 'HSK5', name: 'HSK 5', orderIndex: 5, minBand: 5, maxBand: 5 }]));
    await show();
    await press(APPLY_LABEL);
    expect(screen.getByText('Chưa tải lại được kết quả. Kiểm tra mạng rồi thử lại.')).toBeTruthy();
    await press('Thử lại');
    expect(bodies(ONE)).toHaveLength(2);
    expect(bodies(APPLY)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Học từ HSK 3 (thấp hơn mục tiêu HSK 5)' })).toBeTruthy();
  });

  it.each([
    ['the apply', () => on(APPLY, () => new NetworkError()), 'Chưa áp dụng được. Kiểm tra mạng rồi thử lại.'],
    [
      'the re-read',
      () => {
        on(APPLY, () => fail(409, 'PLACEMENT_GOAL_CHANGED'));
        on(ONE, () => new NetworkError());
      },
      'Chưa tải lại được kết quả. Kiểm tra mạng rồi thử lại.',
    ],
  ])('reads a failure of %s out again when "Thử lại" fails the same way, keeping the focus on it', async (_name, arrange, text) => {
    const moved = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    arrange();
    await show();
    await press(APPLY_LABEL);
    moved.mockClear();
    await press('Thử lại');
    expect(announce.mock.calls.filter(([said]) => said === text)).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    expect(moved).not.toHaveBeenCalled();
  });

  it('sends a learner without a goal to the goal screen with the level filled in', async () => {
    on(LATEST, () => ok(result({ currentGoal: null })));
    on(APPLY, () => fail(409, 'PLACEMENT_GOAL_REQUIRED'));
    await show();
    await press(APPLY_LABEL);
    expect(bodies(APPLY)[0]).toMatchObject({ expectedGoalId: null });
    expect(screen.getByText('Bạn cần đặt mục tiêu học trước khi áp dụng kết quả.')).toBeTruthy();
    await press('Đặt mục tiêu');
    // The goal step is the onboarding one and replaces its way forward: no result may stay underneath.
    expect(replaced()).toEqual(['/onboarding/goal?band=3']);
    expect(pushed()).toEqual([]);
  });

  it('says it was applied already, and leads to the plan', async () => {
    on(APPLY, () => fail(409, 'PLACEMENT_ALREADY_APPLIED'));
    await show();
    await press(APPLY_LABEL);
    expect(screen.getByText('Bạn đã áp dụng kết quả này.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: APPLY_LABEL })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Để sau' })).toBeNull();
    await press('Vào lộ trình');
    expect(replaced()).toEqual(['/home']);
  });

  it('opens an applied result without any way to apply it again', async () => {
    on(LATEST, () => ok(result({ applied: { appliedAt: meta.timestamp, learningPlanId: 21 } })));
    on(COURSES, () => ok(courses(course('textbook', true))));
    await show();
    expect(screen.getByRole('button', { name: 'Vào lộ trình' })).toBeTruthy();
    expect(screen.queryByText('Bạn đang học khoá giáo trình nên kết quả này chỉ để tham khảo.')).toBeNull();
    expect(screen.queryByRole('button', { name: APPLY_LABEL })).toBeNull();
  });

  it('shows a textbook learner the result for reference only (Q374, Q384)', async () => {
    on(COURSES, () => ok(courses(course('textbook', true), course('topic', false))));
    await show();
    expect(screen.getByText('Bạn đang học khoá giáo trình nên kết quả này chỉ để tham khảo.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Bắt đầu học|Học từ/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Để sau' })).toBeNull();
    await press('Về trang chủ');
    expect(replaced()).toEqual(['/home']);
  });

  it('keeps the apply button for a textbook course that is not the current one', async () => {
    on(COURSES, () => ok(courses(course('textbook', false), course('topic', true))));
    await show();
    expect(screen.getByRole('button', { name: APPLY_LABEL })).toBeTruthy();
  });

  it('turns to reference only when the course changed meanwhile', async () => {
    on(APPLY, () => fail(409, 'PLACEMENT_NOT_APPLICABLE'));
    await show();
    await press(APPLY_LABEL);
    expect(screen.getByText('Bạn vừa chuyển sang khoá giáo trình nên chưa áp dụng được. Lộ trình hiện tại của bạn không thay đổi.')).toBeTruthy();
    expect(screen.getByText('Bạn đang học khoá giáo trình nên kết quả này chỉ để tham khảo.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: APPLY_LABEL })).toBeNull();
    expect(screen.getByRole('button', { name: 'Về trang chủ' })).toBeTruthy();
  });

  it.each([
    [409, 'CONFLICT', 'Chưa áp dụng được: HSK 3 có thể chưa có bài học. Lộ trình hiện tại của bạn không thay đổi.'],
    [404, 'NOT_FOUND', 'Chưa áp dụng được: bài xếp trình độ hoặc cấp đề xuất hiện không khả dụng.'],
    [400, 'BAD_REQUEST', 'Chưa áp dụng được kết quả này. Vui lòng thử lại sau.'],
  ])('explains %s %s without offering a blind retry', async (status, code, message) => {
    on(APPLY, () => fail(status, code));
    await show();
    await press(APPLY_LABEL);
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.getByRole('button', { name: APPLY_LABEL })).not.toBeDisabled();
  });

  it('opens the test for an attempt that is not completed', async () => {
    on(APPLY, () => fail(409, 'PLACEMENT_NOT_COMPLETED'));
    await show();
    await press(APPLY_LABEL);
    expect(screen.getByText('Bài này chưa hoàn thành nên chưa áp dụng được.')).toBeTruthy();
    await press('Mở bài kiểm tra');
    expect(replaced()).toEqual(['/onboarding/placement/test']);
  });

  it('waits for consent, then lets the learner confirm with the same key', async () => {
    on(APPLY, () => fail(403, 'CONSENT_REQUIRED'), () => ok(applied, 201));
    await show();
    await press(APPLY_LABEL);
    await act(async () => getConsentGate().closed('accepted'));
    expect(bodies(APPLY)).toHaveLength(1);
    await press(APPLY_LABEL);
    const [first, second] = bodies(APPLY);
    expect(second).toEqual(first);
  });

  it('opens consent when the re-read after a refusal needs it, instead of blaming the network', async () => {
    on(APPLY, () => fail(409, 'PLACEMENT_GOAL_CHANGED'));
    on(ONE, () => new NetworkError(), () => fail(403, 'CONSENT_REQUIRED'));
    await show();
    await press(APPLY_LABEL);
    await press('Thử lại');
    expect(pushed()).toEqual(['/consent']);
    expect(screen.queryByText('Chưa tải lại được kết quả. Kiểm tra mạng rồi thử lại.')).toBeNull();
  });

  it('keeps the review shut while applying: a late answer must not pull the learner off it', async () => {
    const reply = held();
    on(APPLY, reply.reply);
    await show();
    await press(APPLY_LABEL);
    expect(screen.getByRole('button', { name: 'Xem lại từng câu' })).toBeDisabled();
    await reply.release(fail(500, 'INTERNAL'));
    expect(screen.getByRole('button', { name: 'Xem lại từng câu' })).not.toBeDisabled();
  });

  it('offers to apply a newer attempt after an older one turned out applied', async () => {
    on(APPLY, () => fail(409, 'PLACEMENT_ALREADY_APPLIED'));
    await show();
    await press(APPLY_LABEL);
    on(LATEST, () => ok(result({ id: 8 })));
    await act(async () => mockFocusEffects.forEach((effect) => effect()));
    expect(screen.getByRole('button', { name: APPLY_LABEL })).toBeTruthy();
    expect(screen.queryByText('Bạn đã áp dụng kết quả này.')).toBeNull();
  });

  it('does not let a read that started earlier undo what the apply reply said', async () => {
    on(APPLY, () => fail(409, 'PLACEMENT_NOT_APPLICABLE'));
    await show();
    const old = held();
    on(LATEST, old.reply);
    await act(async () => mockFocusEffects.forEach((effect) => effect()));
    await press(APPLY_LABEL);
    await old.release(ok(result()));
    expect(screen.queryByRole('button', { name: APPLY_LABEL })).toBeNull();
    expect(screen.getByText('Bạn đang học khoá giáo trình nên kết quả này chỉ để tham khảo.')).toBeTruthy();
  });

  it('drops a read started during the apply once the fresher result is in', async () => {
    await show();
    on(LATEST, () => new NetworkError());
    await act(async () => mockFocusEffects.forEach((effect) => effect()));
    const reply = held();
    const old = held();
    on(APPLY, reply.reply);
    on(ONE, () => ok(result({ currentGoal: { id: 15, targetLevelId: 5, targetBand: 5 } })));
    await press(APPLY_LABEL);
    // The banner of the failed refocus read can still be pressed.
    on(LATEST, old.reply);
    await press('Thử lại');
    await reply.release(fail(409, 'PLACEMENT_GOAL_CHANGED'));
    await old.release(ok(result()));
    expect(screen.getByRole('button', { name: 'Học từ HSK 3 (thấp hơn mục tiêu HSK 5)' })).toBeTruthy();
  });

  it('tells the screen reader when an apply turns out applied already, but not on opening an applied result', async () => {
    on(APPLY, () => fail(409, 'PLACEMENT_ALREADY_APPLIED'));
    await show();
    await press(APPLY_LABEL);
    expect(announce).toHaveBeenCalledWith('Bạn đã áp dụng kết quả này.');
    await screen.unmount();
    announce.mockClear();
    on(LATEST, () => ok(result({ applied: { appliedAt: meta.timestamp, learningPlanId: 21 } })));
    await show();
    expect(announce).not.toHaveBeenCalled();
  });

  it('moves the screen reader on when the pressed "Thử lại" goes away', async () => {
    const moved = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => undefined);
    on(APPLY, () => new NetworkError(), () => fail(409, 'PLACEMENT_GOAL_REQUIRED'));
    await show();
    moved.mockClear();
    await press(APPLY_LABEL);
    // "Thử lại" appeared; the press was on a button that is still there.
    expect(moved).not.toHaveBeenCalled();
    await press('Thử lại');
    expect(moved).toHaveBeenCalledTimes(1);
  });
});

describe('the skills of the result (MB-09, Q524)', () => {
  const bars = () => screen.getAllByTestId('progress-fill', { includeHiddenElements: true }).map((bar) => StyleSheet.flatten(bar.props.style).transform);

  it.each([1, 1.6])('draws one bar per skill with the right answers of those asked, at text size %s', async (scale) => {
    textSize(scale);
    await show();
    expect(bars()).toEqual([[{ scaleX: 0.67 }], [{ scaleX: 0.67 }]]);
    const all = { includeHiddenElements: true };
    expect([screen.getByText('4/6 câu đúng', all), screen.getByText('2/3 câu đúng', all)]).toHaveLength(2);
    expect(screen.getByLabelText('Tỉ lệ đúng theo kỹ năng. Đọc hiểu 4/6 câu đúng, Viết 2/3 câu đúng.')).toBeTruthy();
  });

  it('draws an empty bar for a skill nobody asked about', async () => {
    on(LATEST, () => ok(result({ skills: [...base.skills, { skill: 'listening', answered: 0, correct: 0 }] })));
    await show();
    expect(bars()[2]).toEqual([{ scaleX: 0 }]);
  });
});

describe('the back button of the result', () => {
  it('sits over the art, at the top left, large enough to press', async () => {
    await show();
    const back = screen.getByRole('button', { name: 'Quay lại' });
    expect(StyleSheet.flatten(back.props.style)).toMatchObject({ position: 'absolute', left: 6, top: 14, width: 44, height: 44 });
    expect(within(back.parent!).getByTestId('placement-hero-rung', { includeHiddenElements: true })).toBeTruthy();
  });
});

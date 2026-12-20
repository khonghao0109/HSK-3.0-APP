import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlacementResult } from './placement-result-model';
import { PlacementResultScreen } from './placement-result-screen';

const replace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
}));

const goToConsent = vi.fn();
vi.mock('@/lib/api/learner-session-failure', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  goToConsent: () => goToConsent(),
}));

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Sent = { method: string; url: string; body: Record<string, unknown> };
type Reply = Response | 'offline';

function bff(...replies: Reply[]) {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    sent.push({
      method: init?.method ?? 'GET',
      url: String(input),
      body:
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : {},
    });
    const reply = replies.shift();
    if (reply === undefined) throw new Error(`unexpected ${String(input)}`);
    if (reply === 'offline') throw new TypeError('network');
    return reply;
  });
  return sent;
}

const ok = (data: unknown) => Response.json({ success: true, data });
const fail = (status: number, code?: string) =>
  Response.json(
    { success: false, error: { kind: 'x', message: 'x', code } },
    { status },
  );
const applied = () =>
  ok({ placementId: 7, goal: { id: 13 }, learningPlan: { id: 44 } });

function result(extra: Partial<PlacementResult> = {}): PlacementResult {
  return {
    id: 7,
    status: 'completed',
    completedAt: '2026-12-03T10:12:40.000Z',
    durationSeconds: 760,
    recommendedLevel: { id: 2, code: 'HSK2', name: 'HSK 2' },
    recommendedBand: null,
    atLeast: false,
    confidence: 'sufficient',
    confidenceReasons: [],
    finishReason: 'converged',
    answeredCount: 8,
    correctCount: 5,
    skills: [
      { skill: 'reading', answered: 6, correct: 4 },
      { skill: 'writing', answered: 2, correct: 1 },
    ],
    applied: { appliedAt: null, learningPlanId: null },
    currentGoal: { id: 12, targetLevelId: 2, targetBand: 2 },
    ...extra,
  };
}

function show(extra: Partial<PlacementResult> = {}, textbook = false) {
  return render(
    <PlacementResultScreen
      initialResult={result(extra)}
      initialGoalRung={extra.currentGoal === null ? null : 2}
      textbook={textbook}
    />,
  );
}

const applyButton = () =>
  screen.getByRole('button', { name: /Bắt đầu học HSK 2/ });

beforeEach(() => {
  replace.mockReset();
  goToConsent.mockReset();
});

describe('PlacementResultScreen: what the result says', () => {
  it('shows the level, counts and time, with no score out of 100 or weekly plan', () => {
    show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Bạn nên bắt đầu từ HSK 2',
    );
    const text = document.body.textContent ?? '';
    expect(text).toContain('5/8 câu đúng');
    expect(text).toContain('Thời gian 12:40');
    expect(text).toContain('Cùng bứt phá lên HSK 3 nhé!');
    expect(text).not.toMatch(/\/100|12 tuần|Xem lộ trình/);
    expect(screen.getByText('Đủ tin cậy')).toBeInTheDocument();
    expect(screen.queryByText('Kết quả tạm')).toBeNull();
  });

  it('writes the recommended level on the hero badge, not the HSK 3 drawn in the mockup art', () => {
    const badge = () => document.querySelector('.prx-hero__art');
    const first = show({
      recommendedLevel: { id: 1, code: 'HSK1', name: 'HSK 1' },
    });
    expect(badge()?.textContent).toBe('HSK1');
    // Decorative: the heading already says the level.
    expect(badge()).toHaveAttribute('aria-hidden', 'true');
    first.unmount();
    show({
      recommendedLevel: { id: 7, code: 'HSK7_9', name: 'HSK 7-9' },
      recommendedBand: 8,
    });
    expect(badge()?.textContent).toBe('HSK8');
  });

  it('draws the hero art in the colours of the theme, not as a cream picture (Q548)', () => {
    show();
    const art = document.querySelector('.prx-hero__art')!;
    expect(art.querySelector('image')).toBeNull();
    expect(art.outerHTML).not.toMatch(/#[0-9a-f]{3,6}"/iu);
  });

  it('labels a provisional result and explains every reason in Vietnamese', () => {
    show({
      confidence: 'provisional',
      confidenceReasons: [
        'too_few_questions',
        'ceiling_reached',
        'not_converged',
        'bank_exhausted',
      ],
    });
    expect(screen.getByText('Kết quả tạm')).toBeInTheDocument();
    expect(screen.queryByText('Đủ tin cậy')).toBeNull();
    const reasons = screen.getByRole('list', {
      name: 'Vì sao đây là kết quả tạm',
    });
    expect(
      within(reasons)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Bạn mới làm ít câu nên kết quả chưa chắc chắn.',
      'Bạn đã tới cấp cao nhất hiện có câu hỏi, nên trình độ thật có thể cao hơn.',
      'Các câu trả lời chưa ổn định quanh một cấp.',
      'Đã hết câu hỏi phù hợp trước khi xác định được cấp.',
    ]);
  });

  it('says "at least" at the ceiling and uses the band of HSK 7–9', () => {
    const first = show({ atLeast: true });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Bạn đạt ít nhất HSK 2',
    );
    expect(document.body.textContent).not.toContain('Cùng bứt phá');
    first.unmount();
    show({
      recommendedLevel: { id: 7, code: 'HSK7_9', name: 'HSK 7-9' },
      recommendedBand: 8,
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Bạn nên bắt đầu từ HSK 8',
    );
  });

  it('draws only the asked skills, in the radar and in the bars', () => {
    const { container } = show();
    const radar = screen.getByRole('img', {
      name: 'Tỉ lệ đúng theo kỹ năng',
    });
    expect(radar.querySelector('title')).toHaveTextContent(
      'Tỉ lệ đúng theo kỹ năng',
    );
    expect(radar.querySelector('desc')).toHaveTextContent(
      'Đọc hiểu 4/6 câu đúng, Viết 1/2 câu đúng.',
    );
    expect(radar).toHaveAccessibleDescription(
      'Đọc hiểu 4/6 câu đúng, Viết 1/2 câu đúng.',
    );
    expect(
      screen.getByRole('img', { name: 'Đọc hiểu: 4 trên 6 câu đúng' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Viết: 1 trên 2 câu đúng' }),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Nghe|Từ vựng|Nói/);
    // CSP (G3c): geometry only through SVG attributes and classes.
    expect(container.querySelectorAll('[style]')).toHaveLength(0);
  });

  it.each([1, 3, 4])('draws a radar of %i skills', (count) => {
    const skills = (['listening', 'reading', 'writing', 'speaking'] as const)
      .slice(0, count)
      .map((skill) => ({ skill, answered: 2, correct: 1 }));
    const { container } = show({ skills });
    const radar = screen.getByRole('img', {
      name: 'Tỉ lệ đúng theo kỹ năng',
    });
    expect(radar.querySelectorAll('circle.prx-radar__dot')).toHaveLength(count);
    expect(radar.querySelector('desc')?.textContent?.split(', ')).toHaveLength(
      count,
    );
    expect(container.innerHTML).not.toContain('NaN');
  });

  it('links to the review, a new attempt and /learn without any request', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    show();
    expect(
      screen.getByRole('link', { name: 'Xem lại từng câu' }),
    ).toHaveAttribute('href', '/onboarding/placement/review/7');
    for (const link of screen.getAllByRole('link', { name: /Làm lại/ })) {
      expect(link).toHaveAttribute('href', '/onboarding/placement/test');
    }
    expect(screen.getByRole('link', { name: 'Để sau' })).toHaveAttribute(
      'href',
      '/learn',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('PlacementResultScreen: apply (#13, Q379, Q381)', () => {
  it('sends the goal the screen showed and goes to /learn', async () => {
    const user = userEvent.setup();
    const sent = bff(applied());
    show();
    await user.click(applyButton());
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/learn'));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      method: 'POST',
      url: '/api/learner/onboarding/placements/7/apply',
      body: { expectedGoalId: 12 },
    });
    expect(sent[0]?.body.idempotencyKey).toMatch(UUID);
  });

  it('says when the level is below the target, and still applies a provisional one', async () => {
    const user = userEvent.setup();
    const sent = bff(applied());
    render(
      <PlacementResultScreen
        initialResult={result({
          confidence: 'provisional',
          confidenceReasons: ['not_converged'],
        })}
        initialGoalRung={3}
        textbook={false}
      />,
    );
    await user.click(
      screen.getByRole('button', {
        name: 'Học từ HSK 2 (thấp hơn mục tiêu HSK 3)',
      }),
    );
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/learn'));
    expect(sent).toHaveLength(1);
  });

  it('sends once while a request is pending, from apply or from "Thử lại"', async () => {
    const user = userEvent.setup();
    const releases: Array<(response: Response) => void> = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          releases.push(resolve);
        }),
    );
    show();
    await user.click(applyButton());
    await user.click(screen.getByRole('button', { name: /Đang áp dụng/ }));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    releases[0]?.(fail(503));
    const retry = await screen.findByRole('button', { name: 'Thử lại' });
    await user.click(retry);
    await user.click(retry);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    releases[1]?.(applied());
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/learn'));
  });

  it('retries offline, 5xx and 429 with the same idempotency key', async () => {
    const user = userEvent.setup();
    const sent = bff('offline', fail(503), fail(429), applied());
    show();
    await user.click(applyButton());
    for (const message of [/Kiểm tra mạng/, /Kiểm tra mạng/, /quá nhanh/]) {
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent(message),
      );
      await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    }
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/learn'));
    expect(sent).toHaveLength(4);
    for (const call of sent) expect(call.body).toEqual(sent[0]?.body);
  });

  it('reloads the goal after GOAL_CHANGED and asks to confirm again with a new key', async () => {
    const user = userEvent.setup();
    const sent = bff(
      fail(409, 'PLACEMENT_GOAL_CHANGED'),
      ok(result({ currentGoal: { id: 31, targetLevelId: 3, targetBand: 3 } })),
      applied(),
    );
    show();
    await user.click(applyButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Mục tiêu của bạn vừa thay đổi (hiện là HSK 3)',
    );
    expect(sent[1]).toMatchObject({
      method: 'GET',
      url: '/api/learner/onboarding/placements/7/result',
    });
    expect(replace).not.toHaveBeenCalled();
    const confirm = screen.getByRole('button', {
      name: 'Học từ HSK 2 (thấp hơn mục tiêu HSK 3)',
    });
    expect(confirm).toHaveFocus();
    await user.click(confirm);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/learn'));
    expect(sent[2]?.body.expectedGoalId).toBe(31);
    expect(sent[2]?.body.idempotencyKey).not.toBe(sent[0]?.body.idempotencyKey);
  });

  it('drops a refused key (IDEMPOTENCY_KEY_REUSED), reloads and uses a new one', async () => {
    const user = userEvent.setup();
    const sent = bff(
      fail(409, 'IDEMPOTENCY_KEY_REUSED'),
      ok(result()),
      applied(),
    );
    show();
    await user.click(applyButton());
    // The goal is the same one, so the screen must not claim it changed.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Chưa áp dụng được. Hãy xem lại rồi xác nhận lần nữa.',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent('vừa thay đổi');
    expect(sent[1]?.method).toBe('GET');
    await user.click(applyButton());
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/learn'));
    expect(sent[2]?.body.idempotencyKey).not.toBe(sent[0]?.body.idempotencyKey);
  });

  it('retries the goal reload when it fails after GOAL_CHANGED', async () => {
    const user = userEvent.setup();
    const sent = bff(
      fail(409, 'PLACEMENT_GOAL_CHANGED'),
      'offline',
      ok(result({ currentGoal: { id: 31, targetLevelId: 2, targetBand: 2 } })),
    );
    show();
    await user.click(applyButton());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Chưa tải lại được kết quả.');
    await user.click(within(alert).getByRole('button', { name: 'Thử lại' }));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Mục tiêu của bạn vừa thay đổi',
      ),
    );
    expect(applyButton()).toHaveFocus();
    expect(sent.map((call) => call.method)).toEqual(['POST', 'GET', 'GET']);
  });

  it('sends a learner without a goal to the goal screen with the level prefilled', async () => {
    const user = userEvent.setup();
    const sent = bff(fail(409, 'PLACEMENT_GOAL_REQUIRED'));
    show({ currentGoal: null });
    await user.click(applyButton());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Bạn cần đặt mục tiêu học');
    expect(
      within(alert).getByRole('link', { name: 'Đặt mục tiêu' }),
    ).toHaveAttribute('href', '/onboarding/goal?band=2');
    expect(sent[0]?.body.expectedGoalId).toBeNull();
  });

  it('shows an already applied result as applied, from the answer or from the server', async () => {
    const user = userEvent.setup();
    bff(fail(409, 'PLACEMENT_ALREADY_APPLIED'));
    const first = show();
    await user.click(applyButton());
    expect(
      await screen.findByText('Bạn đã áp dụng kết quả này.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bắt đầu học/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Vào lộ trình' })).toHaveAttribute(
      'href',
      '/learn',
    );
    expect(screen.getByRole('link', { name: 'Vào lộ trình' })).toHaveFocus();
    first.unmount();

    show({
      applied: { appliedAt: '2026-12-03T10:20:00.000Z', learningPlanId: 44 },
    });
    expect(screen.getByText('Bạn đã áp dụng kết quả này.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bắt đầu học/ })).toBeNull();
  });

  it('explains the other refusals without offering a blind retry', async () => {
    const user = userEvent.setup();
    for (const [reply, message] of [
      [fail(409), /HSK 2 có thể chưa có bài học/],
      [fail(409, 'PLACEMENT_NOT_COMPLETED'), /chưa hoàn thành/],
      [fail(404), /hiện không khả dụng/],
      [fail(400), /Vui lòng tải lại trang/],
    ] as const) {
      bff(reply);
      const rendered = show();
      await user.click(applyButton());
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent(message);
      expect(
        within(alert).queryByRole('button', { name: 'Thử lại' }),
      ).toBeNull();
      expect(replace).not.toHaveBeenCalled();
      rendered.unmount();
    }
  });

  it('turns into the reference-only screen when the learner moved to a textbook course (Q384)', async () => {
    const user = userEvent.setup();
    const sent = bff(fail(409, 'PLACEMENT_NOT_APPLICABLE'));
    show();
    await user.click(applyButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Bạn vừa chuyển sang khoá giáo trình nên chưa áp dụng được. Lộ trình hiện tại của bạn không thay đổi.',
    );
    expect(screen.queryByRole('button', { name: /HSK 2|Thử lại/ })).toBeNull();
    expect(screen.getByText(/chỉ để tham khảo/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Để sau' })).toBeNull();
    // The button that had focus is gone.
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveFocus();
    expect(sent).toHaveLength(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it('links an unfinished attempt back to the test', async () => {
    const user = userEvent.setup();
    bff(fail(409, 'PLACEMENT_NOT_COMPLETED'));
    show();
    await user.click(applyButton());
    expect(
      within(await screen.findByRole('alert')).getByRole('link', {
        name: 'Mở bài kiểm tra',
      }),
    ).toHaveAttribute('href', '/onboarding/placement/test');
  });

  it('sends a signed-out learner to sign-in and a stale consent to /consent', async () => {
    const user = userEvent.setup();
    bff(fail(401));
    const first = show();
    await user.click(applyButton());
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
    first.unmount();

    bff(
      new Response(JSON.stringify({ success: false }), {
        status: 403,
        headers: { 'x-hsk-consent': 'required' },
      }),
    );
    show();
    await user.click(applyButton());
    await waitFor(() => expect(goToConsent).toHaveBeenCalled());
  });

  it('hides apply on a textbook course: the result is for reference (Q374)', () => {
    show({}, true);
    expect(screen.queryByRole('button', { name: /HSK 2/ })).toBeNull();
    expect(screen.getByText(/chỉ để tham khảo/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Để sau' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Về trang chủ' })).toHaveAttribute(
      'href',
      '/learn',
    );
    expect(
      screen.getByRole('link', { name: 'Xem lại từng câu' }),
    ).toBeInTheDocument();
  });
});

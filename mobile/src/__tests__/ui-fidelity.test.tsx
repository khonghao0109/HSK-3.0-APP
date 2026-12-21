import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ComponentType } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OnboardingCourseScreen from '../app/onboarding/course';
import OnboardingPlanScreen from '../app/onboarding/plan';
import HomeScreen from '../app/home';
import LearnPathScreen from '../app/learn';
import CoursesScreen from '../app/courses/index';
import CourseDetailScreen from '../app/courses/[code]';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const meta = { requestId: 'r', timestamp: '2026-12-03T00:00:00.000Z' };
const ok = (data: unknown) => new Response(JSON.stringify({ success: true, data, meta }), { status: 200 });
const course = (code: string, kind: string, title: string, extra: object = {}) => ({
  kind,
  curriculumVersion: kind === 'textbook' ? 'HSK_2_0' : 'HSK_3_0',
  description: `Mô tả ${title}`,
  code,
  title,
  enrolled: false,
  isCurrent: false,
  progress: { completedLessons: 0, totalLessons: 4 },
  ...extra,
});
const courses = [course('HSK3_TOPIC', 'topic', 'Chủ đề HSK 3.0'), course('K4', 'textbook', 'Giáo trình K4')];

function session(handler: (path: string) => unknown): AuthSession {
  return {
    getStatus: () => 'signed-in',
    subscribe: () => () => undefined,
    restore: jest.fn(),
    login: jest.fn(),
    register: jest.fn(),
    request: jest.fn(async (path: string) => ok(handler(path))),
    logout: jest.fn(),
  };
}
const metrics = { frame: { x: 0, y: 0, width: 440, height: 956 }, insets: { top: 59, left: 0, right: 0, bottom: 34 } };
const show = (Screen: ComponentType, handler: (path: string) => unknown) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session(handler)}>
        <Screen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never);

// Values from docs/ui_reference/mobile/css/course.css (.mc-option, .mc-rec, .mc-note).
describe('onboarding course matches the mockup (M7.7b-UI)', () => {
  it('draws the picked card, icon tile, recommendation pill and mint note like .mc-*', async () => {
    await show(OnboardingCourseScreen, () => ({ courses }));
    // Q548: the mark of the chosen card, as the web's: a 2px jade edge on the faint mint.
    const marks = (await screen.findAllByTestId('choice-mark')).map(flat);
    expect(marks.map((mark) => mark.opacity)).toEqual([1, 0]);
    expect(marks[0]).toMatchObject({ borderWidth: 2, borderColor: '#067a60', backgroundColor: '#e3f2ec' });
    expect(flat(screen.getByRole('radio', { name: 'Giáo trình K4' }))).toMatchObject({ borderWidth: 1, backgroundColor: '#ffffff' });
    expect(screen.getAllByTestId('course-icon').map(flat)).toEqual(['#ffffff', '#e3f2ec'].map((backgroundColor) => expect.objectContaining({ width: 44, height: 44, borderRadius: 12, backgroundColor })));
    expect(flat(screen.getByTestId('course-rec'))).toMatchObject({ backgroundColor: '#fff4d6', borderRadius: 999 });
    expect(flat(screen.getByText('Gợi ý cho người mới')).color).toBe('#7a5300');
    expect(flat(screen.getByTestId('ob-note'))).toMatchObject({ backgroundColor: '#edf7f3', borderWidth: 1, borderRadius: 12 });
  });
});

// Values from docs/ui_reference/mobile/css/m01.css (.minute, .remind, .tip).
describe('onboarding plan matches the mockup (M7.7b-UI)', () => {
  it('draws the minute cards, reminder card, tip box and a token-coloured switch', async () => {
    await show(OnboardingPlanScreen, () => null);
    await screen.findByRole('radio', { name: '15 phút, Cân bằng' });
    const values = screen.getAllByTestId('minute-value').map(flat);
    expect(values.map((v) => v.fontSize)).toEqual([45.6, 45.6, 45.6]);
    // Picked 15 is jade, 30 "Tăng tốc" is always red, 10 stays navy.
    expect(values.map((v) => v.color)).toEqual(['#0b1c46', '#067a60', '#b4431f']);
    expect(flat(screen.getAllByTestId('minute-label')[0])).toMatchObject({ marginTop: 12, fontSize: 13, color: '#51606a' });
    expect(flat(screen.getByTestId('plan-remind'))).toMatchObject({ borderWidth: 1, borderRadius: 14, backgroundColor: '#ffffff' });
    expect(flat(screen.getByTestId('plan-tip'))).toMatchObject({ backgroundColor: '#edf7f3', borderRadius: 14, paddingVertical: 22 });
    const toggle = screen.getByRole('switch', { name: 'Nhận nhắc nhở học tập' });
    expect(toggle.props.thumbTintColor ?? toggle.props.thumbColor).toBe('#ffffff');
  });
});

const home = (minutesToday: number) => ({
  nextStep: 'ready',
  greetingName: null,
  dailyGoal: { targetMinutes: 15, minutesToday },
  streakDays: 0,
  continueLesson: null,
  currentCourse: null,
});
const overview = (dueToday: number) => ({
  timezone: 'Asia/Ho_Chi_Minh',
  dueToday,
  upcoming: { tomorrow: 0, days3: 0, days7: 0 },
  retention7d: null,
  calendar: [],
  recentSessions: [],
});
const homeApi = (minutes: number, due: number | 'fail') => (path: string) => {
  if (path === '/review/overview') {
    if (due === 'fail') throw new Error('offline');
    return overview(due);
  }
  return home(minutes);
};

// home-course.html + the web's gauge (conic arc of minutesToday/target from 225°).
describe('home matches the mockup (M7.7b-UI)', () => {
  it('draws no arc at 0/15 and a 60% arc at 9/15', async () => {
    await show(HomeScreen, homeApi(0, 0));
    expect((await screen.findByTestId('gauge-arc')).props.strokeDasharray).toEqual([0, expect.any(Number)]);
    await show(HomeScreen, homeApi(9, 0));
    const arc = await screen.findByTestId('gauge-arc');
    const [on, rest] = arc.props.strokeDasharray as number[];
    expect(on / (on + rest)).toBeCloseTo(0.6, 5);
  });

  it('grows the goal ring with the text, so that the number never leaves it', async () => {
    const textSize = (fontScale: number) => act(async () => Dimensions.set({ window: { width: 402, height: 874, scale: 3, fontScale } }));
    const ring = async (fontScale: number) => {
      await textSize(fontScale);
      const { unmount } = await show(HomeScreen, homeApi(15, 0));
      const { width, height } = flat(await screen.findByTestId('goal-gauge'));
      const limits = ['15/15', 'phút'].map((text) => screen.getByText(text).props.maxFontSizeMultiplier as number);
      await unmount();
      return { width, height, limits };
    };
    expect(await ring(1)).toMatchObject({ width: 72, height: 72 });
    const { width, height, limits } = await ring(3.1);
    // The same room per letter as at the usual size, and still inside half the narrowest phone.
    for (const limit of limits) expect((width as number) / 72).toBeCloseTo(limit, 5);
    expect(height).toBe(width);
    expect(width).toBeLessThanOrEqual(125);
    await textSize(1);
  });

  it('says how many cards are due, without a red badge (Q440, MB-31)', async () => {
    await show(HomeScreen, homeApi(0, 3));
    const card = await screen.findByRole('button', { name: 'Ôn tập: 3 thẻ đến hạn ôn' });
    expect(flat(card)).toMatchObject({ borderWidth: 1, borderRadius: 14, backgroundColor: '#ffffff' });
    expect(within(card).getByText('3 thẻ đến hạn ôn')).toBeTruthy();
    expect(within(card).queryByText('3')).toBeNull();
  });

  it('opens the review tab from that card (M7.7c Pha D)', async () => {
    const { router } = jest.requireMock<{ router: { replace: jest.Mock } }>('expo-router');
    await show(HomeScreen, homeApi(0, 3));
    router.replace.mockClear();
    await fireEvent.press(await screen.findByRole('button', { name: 'Ôn tập: 3 thẻ đến hạn ôn' }));
    expect(router.replace).toHaveBeenCalledWith('/review');
  });

  it('says "Không có thẻ đến hạn" when nothing is due, like the web', async () => {
    await show(HomeScreen, homeApi(0, 0));
    expect(await screen.findByText('Không có thẻ đến hạn')).toBeTruthy();
  });

  it('puts Khám phá inside a card', async () => {
    await show(HomeScreen, homeApi(0, 0));
    expect(flat(await screen.findByTestId('home-explore'))).toMatchObject({
      borderWidth: 1,
      borderRadius: 14,
      backgroundColor: '#ffffff',
      paddingVertical: 8,
      paddingHorizontal: 4,
    });
  });

  it('lays the 9 Khám phá tiles out 3 by 3, in their order, with no tile alone on a row (PO 21/12)', async () => {
    await show(HomeScreen, homeApi(0, 0));
    const tiles = within(await screen.findByTestId('home-explore')).getAllByRole('button');
    expect(tiles.map((tile) => tile.props.accessibilityLabel)).toEqual(['Thi thử', 'Video', 'Phát âm', 'Đọc hiểu', 'Tài liệu', 'Trợ lý AI', 'Hội thoại', 'Nhận diện chữ', 'Hỗ trợ']);
    const widths = tiles.map((tile) => flat(tile).width);
    expect(new Set(widths)).toEqual(new Set(['33.333333%']));
    const perRow = Math.floor(100 / parseFloat(widths[0] as string));
    expect(perRow).toBe(3);
    expect(tiles.length % perRow).toBe(0);
  });
});

const pathData = {
  nextStep: 'ready',
  goal: { learningPurpose: 'hsk_exam', targetLevelCode: 'HSK1', targetBand: 1 },
  levels: ['HSK1', 'HSK2'].map((code, i) => ({
    id: i + 1,
    code,
    name: code,
    orderIndex: i + 1,
    lessonCount: 1,
    completedCount: 0,
    lessons: [{ state: 'current', id: i + 1, title: `Bài ${code}`, slug: `b${i}`, position: 1, completionPercent: 0 }],
  })),
  nextLesson: { lessonId: 1, title: 'Bài HSK1', slug: 'b0', levelCode: 'HSK1', position: 1 },
};

// path.html + m02.css (.path-tab, .path-next, .path-next__btn; 44pt overrides at the end).
describe('learning path matches the mockup (M7.7b-UI)', () => {
  it('sizes the level tabs and the next-lesson bar like .path-*', async () => {
    await show(LearnPathScreen, (path) => (path === '/learning/path' ? pathData : { courses: [] }));
    const on = await screen.findByRole('tab', { name: 'HSK 1' });
    const off = screen.getByRole('tab', { name: 'HSK 2' });
    expect(flat(on)).toMatchObject({ paddingHorizontal: 11, minHeight: 44 });
    expect(flat(off)).toMatchObject({ paddingHorizontal: 6, minHeight: 44 });
    expect(flat(screen.getByText('HSK 2')).fontSize).toBe(11);
    const bar = flat(screen.getByLabelText('Bài tiếp theo'));
    expect(bar).toMatchObject({ backgroundColor: '#edf7f3', borderColor: '#d5e8e0', minHeight: 52 });
    expect(flat(screen.getByText('Bài tiếp theo')).fontSize).toBe(11);
    expect(flat(screen.getByRole('button', { name: 'Bắt đầu bài Bài HSK1' }))).toMatchObject({ width: 105, minHeight: 44, gap: 16 });
  });
});

// courses.html + course.css (.mc-kind, .mc-ver, .mc-status, .mc-card, .mc-actions, .mc-note).
describe('courses match the mockup (M7.7b-UI)', () => {
  const list = [
    course('HSK3_TOPIC', 'topic', 'Chủ đề HSK 3.0'),
    course('K4', 'textbook', 'Giáo trình K4', { enrolled: true, isCurrent: true }),
    course('BIZ', 'specialty', 'Thương mại', { enrolled: true }),
  ];
  it('draws pill chips, a mint note and one action row per card', async () => {
    await show(CoursesScreen, () => ({ courses: list }));
    await screen.findByText('Chọn khoá để học');
    expect(flat(screen.getByTestId('courses-note'))).toMatchObject({ backgroundColor: '#edf7f3', borderWidth: 1, borderRadius: 12 });
    expect(flat(screen.getAllByTestId('course-kind')[0])).toMatchObject({ backgroundColor: '#e3f2ec', borderRadius: 999, minHeight: 24 });
    expect(flat(screen.getAllByTestId('course-ver')[0])).toMatchObject({ borderWidth: 1, borderColor: '#cfe5dc', borderRadius: 999 });
    expect(flat(screen.getByTestId('status-current'))).toMatchObject({ backgroundColor: '#067a60', marginLeft: 'auto' });
    expect(flat(screen.getByTestId('status-following'))).toMatchObject({ borderColor: '#028e6a', backgroundColor: '#effaf6' });
    const rows = screen.getAllByTestId('course-actions').map(flat);
    expect(rows[0]).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, paddingTop: 10 });
    expect(flat(screen.getByRole('button', { name: 'Theo dõi' }))).toMatchObject({ minHeight: 44, backgroundColor: '#ffffff', borderColor: '#d5e8e0' });
    expect(flat(screen.getAllByTestId('course-card')[1])).toMatchObject({ borderWidth: 2, borderColor: '#028e6a' });
  });
});

const detail = (isCurrent: boolean) => ({
  ...course('K4', 'textbook', 'Giáo trình K4', { enrolled: true, isCurrent }),
  units: [
    {
      gradeNumber: 1,
      volume: null,
      levelCode: null,
      orderIndex: 1,
      title: 'Cấp 1',
      lessons: [
        { state: 'current', id: 1, title: 'Bài một', slug: 'b1', position: 1, completionPercent: 0 },
        { state: 'locked', id: 2, title: 'Bài hai', slug: 'b2', position: 2, completionPercent: 0 },
      ],
    },
  ],
});

// course-detail.html + course.css (.mc-summary, .mc-rule, .mc-unit__head, .path-next).
describe('course detail matches the mockup (M7.7b-UI)', () => {
  it('puts meta, title, progress and the unlock rule in one summary card, next lesson in the bottom bar', async () => {
    await show(CourseDetailScreen, () => detail(true));
    const summary = await screen.findByTestId('course-summary');
    expect(flat(summary)).toMatchObject({ gap: 8, padding: 14, borderRadius: 14, borderWidth: 1, backgroundColor: '#ffffff' });
    expect(screen.queryByText('Cách mở bài')).toBeNull();
    expect(flat(screen.getByTestId('course-rule'))).toMatchObject({ fontSize: 13, color: '#51606a' });
    expect(screen.getByText('Cấp 1 · Bài một')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Học tiếp bài Bài một' })).toBeTruthy();
    expect(flat(screen.getByRole('button', { name: /^Cấp 1, 2 bài/ }))).toMatchObject({ minHeight: 60, paddingVertical: 10 });
  });

  it('offers "Học khoá này" inside the summary when the course is not current, with no bottom bar', async () => {
    await show(CourseDetailScreen, () => detail(false));
    await screen.findByTestId('course-summary');
    expect(screen.getByRole('button', { name: 'Học khoá này' })).toBeTruthy();
    expect(screen.queryByLabelText('Bài tiếp theo')).toBeNull();
  });
});

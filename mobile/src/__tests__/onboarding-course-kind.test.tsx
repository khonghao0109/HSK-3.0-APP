import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import OnboardingCourseScreen from '../app/onboarding/course';
import type { AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';

jest.mock('expo-router', () => ({
  router: {
    replace: jest.fn(),
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
  },
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const meta = { requestId: 'r', timestamp: '2026-12-11T00:00:00.000Z' };
const ok = (data: unknown) =>
  new Response(JSON.stringify({ success: true, data, meta }), { status: 200 });
const course = (code: string, kind: string, title: string) => ({
  kind,
  curriculumVersion: kind === 'textbook' ? 'HSK_2_0' : 'HSK_3_0',
  description: `Mô tả ${title}`,
  code,
  title,
  enrolled: false,
  isCurrent: false,
  progress: { completedLessons: 0, totalLessons: 4 },
});
const courses = [
  course('HSK3_TOPIC', 'topic', 'Chủ đề HSK 3.0'),
  course('K4', 'textbook', 'Giáo trình K4'),
  course('BIZ', 'specialty', 'Tiếng Trung thương mại'),
];

function session(): AuthSession {
  return {
    getStatus: () => 'signed-in',
    subscribe: () => () => undefined,
    restore: jest.fn(),
    login: jest.fn(),
    register: jest.fn(),
    request: jest.fn(async (path: string) =>
      ok(
        path.endsWith('/learning/courses')
          ? { courses }
          : {
              status: 'active',
              leftAt: null,
              courseCode: 'X',
              isCurrent: true,
              enrolledAt: meta.timestamp,
            },
      ),
    ),
    logout: jest.fn(),
  };
}
const metrics = {
  frame: { x: 0, y: 0, width: 440, height: 956 },
  insets: { top: 59, left: 0, right: 0, bottom: 34 },
};

async function pickAndContinue(title: string) {
  const view = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session()}>
        <OnboardingCourseScreen />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await fireEvent.press(await view.findByRole('radio', { name: title }));
  await fireEvent.press(view.getByRole('button', { name: 'Tiếp tục' }));
  return view;
}

// GĐ5-CLOSE F6: like the web (Q362, ADR-009 §4) every course that is not a topic course skips the goal screen.
describe('onboarding course step: which courses skip the goal screen (F6)', () => {
  beforeEach(() => jest.mocked(router.replace).mockClear());

  it('sends a specialty course straight to the plan, with its own note', async () => {
    const view = await pickAndContinue('Tiếng Trung thương mại');
    expect(
      view.getByText(
        'Bước tiếp theo: chọn thời gian học mỗi ngày (khoá chuyên ngành không hỏi cấp HSK 3.0).',
      ),
    ).toBeTruthy();
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        '/onboarding/plan?purpose=hsk_exam&band=1&course=BIZ',
      ),
    );
  });

  it('still sends a textbook course to the plan', async () => {
    await pickAndContinue('Giáo trình K4');
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(
        '/onboarding/plan?purpose=hsk_exam&band=1&course=K4',
      ),
    );
  });

  it('still sends a topic course to the goal screen', async () => {
    await pickAndContinue('Chủ đề HSK 3.0');
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/onboarding/goal'),
    );
  });
});

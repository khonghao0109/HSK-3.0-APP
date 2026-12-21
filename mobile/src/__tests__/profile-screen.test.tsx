/** Hồ sơ (M7.7c Pha G): the web profile page below 1024px, block by block (frontend learn/profile/page.tsx). */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, DeviceEventEmitter, ScrollView, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import PrivacyScreen from '../app/privacy';
import ProfileTab from '../app/profile';
import TermsScreen from '../app/terms';
import { getConsentGate } from '../auth/app-session';
import { NetworkError, REFRESH_STORAGE_KEY, type AuthSession } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { CONSENTS, consentPath, DELETION, EMAIL, exportItem, EXPORTS, fail, fakeSession, HOME, ME, ok, PASSWORD, profileServer, signedInSession } from '../../test-support/profile-fixtures';

jest.mock('expo-notifications', () => ({
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
}));
const mockFocusEffects: (() => void)[] = [];
const mockParams: { section?: string } = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canDismiss: () => true, canGoBack: () => true },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (effect: () => void) =>
      useEffect(() => {
        mockFocusEffects.push(effect);
        effect();
      }, [effect]),
  };
});

beforeEach(() => {
  // The app-wide gate keeps state between tests: close whatever a previous test opened.
  const gate = getConsentGate();
  gate.onConsentRequired();
  gate.closed('accepted');
  jest.clearAllMocks();
  mockFocusEffects.length = 0;
  delete mockParams.section;
});

const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const flush = () => act(async () => undefined);
const show = async (session: AuthSession) => {
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={session}>
        <ProfileTab />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await flush();
};
const showServer = async (...given: Parameters<typeof profileServer>) => {
  const server = profileServer(...given);
  const session = fakeSession(server.request);
  await show(session);
  return { server, session };
};
const press = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole('button', { name }));
  await flush();
};
/** Where each text first stands in the tree, top to bottom. */
const placeOf = (...texts: string[]) => {
  const tree = JSON.stringify(screen.toJSON());
  return texts.map((text) => tree.indexOf(JSON.stringify(text)));
};
const ascending = (places: number[]) => places.every((place, index) => place >= 0 && (index === 0 || place > places[index - 1]));

// M7.3 (Q487): the row of mobile/profile.html, opening "Nhắc học"; hidden without a goal, as the web's F3.
describe('Hồ sơ: Tùy chọn thông báo', () => {
  it('opens the notification options, after Xếp trình độ and before Quyền riêng tư & dữ liệu', async () => {
    await showServer();
    expect(ascending(placeOf('Xếp trình độ', 'Tùy chọn thông báo', 'Quyền riêng tư & dữ liệu'))).toBe(true);
    await press('Tùy chọn thông báo. Chọn loại thông báo');
    expect(router.push).toHaveBeenCalledWith('/notifications');
  });

  it('is not there without a goal', async () => {
    await showServer(undefined, { goal: null });
    expect(screen.queryByText('Tùy chọn thông báo')).toBeNull();
  });

  it('Đăng xuất tells the server the app stopped reminding, before the session ends (Q485)', async () => {
    const { server, session } = await showServer();
    await press('Đăng xuất');
    const told = server.request.mock.calls.findIndex(([path]) => path === '/users/me/reminder-device');
    expect(server.calls[told]?.body).toEqual({ active: false });
    expect(server.request.mock.invocationCallOrder[told]).toBeLessThan(jest.mocked(session.logout).mock.invocationCallOrder[0]);
  });
});

describe('Hồ sơ: opened from "Hỗ trợ" (Q530)', () => {
  const layout = (y: number) => fireEvent(screen.getByTestId('support-section'), 'layout', { nativeEvent: { layout: { x: 0, y, width: 372, height: 80 } } });

  it('stays at "Yêu cầu hỗ trợ của bạn" while the blocks above load, until the learner touches the page', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    mockParams.section = 'yeu-cau-ho-tro';
    await showServer();
    await layout(400);
    await layout(900);
    expect(scrollTo.mock.calls.map(([to]) => to)).toEqual([{ y: 384, animated: false }, { y: 884, animated: false }]);
    await fireEvent(screen.getByTestId('profile-body'), 'touchStart');
    await layout(950);
    expect(scrollTo).toHaveBeenCalledTimes(2);
    scrollTo.mockRestore();
  });

  it('asks again once the page has grown: Android had stopped it at the end of the shorter one', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    const frame = jest.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((next) => {
      next(0);
      return 0;
    });
    const grown = () => fireEvent(screen.getByTestId('profile-body'), 'contentSizeChange', 412, 2400);
    mockParams.section = 'yeu-cau-ho-tro';
    await showServer();
    await layout(900);
    scrollTo.mockClear();
    await grown();
    expect(scrollTo.mock.calls).toEqual([[{ y: 884, animated: false }]]);
    await fireEvent(screen.getByTestId('profile-body'), 'touchStart');
    await grown();
    expect(scrollTo).toHaveBeenCalledTimes(1);
    frame.mockRestore();
    scrollTo.mockRestore();
  });

  it('lets go of the page once it has had time to load: what changes later, with no touch (a screen reader), does not pull it back', async () => {
    jest.useFakeTimers();
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    mockParams.section = 'yeu-cau-ho-tro';
    await showServer();
    await layout(400);
    await act(async () => void jest.advanceTimersByTime(2900));
    await layout(900);
    expect(scrollTo).toHaveBeenCalledTimes(2);
    await act(async () => void jest.advanceTimersByTime(200));
    await layout(1300);
    await fireEvent(screen.getByTestId('profile-body'), 'contentSizeChange', 412, 2600);
    await act(async () => void jest.advanceTimersByTime(100));
    expect(scrollTo).toHaveBeenCalledTimes(2);
    scrollTo.mockRestore();
    jest.useRealTimers();
  });

  it('starts at the top from the tab bar', async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await showServer();
    await layout(900);
    expect(scrollTo).not.toHaveBeenCalled();
    scrollTo.mockRestore();
  });
});

describe('Hồ sơ: account', () => {
  it('shows the name and the email, then Đăng xuất, then Xếp trình độ, then Quyền riêng tư & dữ liệu', async () => {
    await showServer();
    expect(screen.getByRole('header', { name: 'Hồ sơ' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Quyền riêng tư & dữ liệu' })).toBeTruthy();
    expect(ascending(placeOf('Tên', 'Minh Anh', 'Email', EMAIL, 'Đăng xuất', 'Xếp trình độ', 'Quyền riêng tư & dữ liệu'))).toBe(true);
    expect(screen.queryByText('Sắp có')).toBeNull();
  });

  it('says so when the learner has no display name', async () => {
    await showServer(undefined, { name: null });
    expect(screen.getByText('Chưa có tên hiển thị')).toBeTruthy();
  });

  it.each([
    ['503', () => fail(503, 'SERVICE_UNAVAILABLE')],
    ['offline', () => new NetworkError()],
  ])('says the name could not be read on %s, and keeps the email and Đăng xuất', async (_name, reply) => {
    await showServer((call) => (call.path === HOME ? reply() : undefined));
    expect(screen.getByText('Không tải được tên hiển thị.')).toBeTruthy();
    expect(screen.getByText(EMAIL)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeTruthy();
  });

  it('shows a loading line for the email, not an empty card, while it is on its way', async () => {
    await showServer((call) => (call.path === ME ? new Promise<Response>(() => undefined) : undefined));
    expect(screen.getAllByRole('progressbar', { name: 'Đang tải nội dung' }).length).toBeGreaterThan(0);
    expect(screen.getByText('Minh Anh')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeTruthy();
  });

  it.each([
    ['500', () => fail(500, 'INTERNAL'), 'Không tải được nội dung. Vui lòng thử lại.'],
    ['offline', () => new NetworkError(), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
  ])('offers to read the email again on %s, with the name still there', async (_name, reply, text) => {
    let broken = true;
    await showServer((call) => (call.path === ME && broken ? reply() : undefined));
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText('Minh Anh')).toBeTruthy();
    broken = false;
    await press('Thử lại');
    expect(screen.getByText(EMAIL)).toBeTruthy();
    expect(screen.queryByText(text)).toBeNull();
  });

  it('signs out and starts a fresh stack on welcome', async () => {
    const { session } = await showServer();
    await press('Đăng xuất');
    expect(session.logout).toHaveBeenCalledTimes(1);
    expect(jest.mocked(router.dismissAll)).toHaveBeenCalled();
    expect(jest.mocked(router.replace).mock.calls).toEqual([['/welcome']]);
  });
});

const ANALYTICS = 'Phân tích sản phẩm';
const MARKETING = 'Tin tức và ưu đãi';
const PRONUNCIATION = 'Chấm phát âm bằng bản ghi';
const PRONUNCIATION_HINT = 'Gửi bản ghi tới máy chủ để chấm thanh điệu, không lưu bản ghi và kết quả. Tắt thì máy chủ không nhận bản ghi của bạn nữa.';
const UNAVAILABLE = 'Chưa tải được lựa chọn của bạn. Thử lại sau ít phút.';
const refocus = async () => {
  await act(async () => mockFocusEffects.forEach((effect) => effect()));
  await flush();
};

describe('Hồ sơ: optional consent switches (Q361)', () => {
  it('shows one labelled, described switch per optional consent, from the server state', async () => {
    await showServer(undefined, { analytics: true });
    expect(screen.getByRole('switch', { name: ANALYTICS, checked: true })).toBeTruthy();
    expect(screen.getByRole('switch', { name: MARKETING, checked: false })).toBeTruthy();
    expect(screen.getByText('Cho phép ghi lại các thao tác trong ứng dụng (ẩn danh hoá) để chúng tôi cải thiện bài học. Tắt bất cứ lúc nào.')).toBeTruthy();
    expect(screen.getByText('Nhận tin về tính năng mới và ưu đãi qua email')).toBeTruthy();
    expect(ascending(placeOf('Quyền riêng tư & dữ liệu', ANALYTICS, MARKETING))).toBe(true);
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
  });

  it.each([
    ['500', () => fail(500, 'INTERNAL')],
    ['offline', () => new NetworkError()],
  ])('says so instead of guessed switches when the state cannot be read (%s)', async (_name, reply) => {
    await showServer((call) => (call.path === CONSENTS ? reply() : undefined));
    expect(screen.getByText(UNAVAILABLE)).toBeTruthy();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
  });

  it('reads the state again when the tab comes back into view', async () => {
    let broken = true;
    const { server } = await showServer((call) => (call.path === CONSENTS && broken ? fail(503, 'SERVICE_UNAVAILABLE') : undefined));
    broken = false;
    server.state.marketing = true;
    await refocus();
    expect(screen.getByRole('switch', { name: MARKETING, checked: true })).toBeTruthy();
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
  });
});

const flip = async (name: string, to: boolean) => {
  await fireEvent(screen.getByRole('switch', { name }), 'valueChange', to);
  await flush();
};
/** A reply the test lets go when it wants. */
const held = () => {
  let release: (reply: Response) => void = () => undefined;
  const reply = new Promise<Response>((resolve) => (release = resolve));
  return { reply, release: (given: Response) => act(async () => release(given)) };
};
const puts = (server: ReturnType<typeof profileServer>, type: string) => server.of('PUT', consentPath(type));

describe('Hồ sơ: changing an optional consent', () => {
  it('saves the choice and keeps it', async () => {
    const { server } = await showServer();
    await flip(ANALYTICS, true);
    expect(puts(server, 'analytics').map((call) => call.body)).toEqual([{ granted: true }]);
    expect(server.state.analytics).toBe(true);
    expect(screen.getByRole('switch', { name: ANALYTICS, checked: true })).toBeTruthy();
    expect(screen.getByRole('switch', { name: MARKETING, checked: false })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('turns the pronunciation consent on, and off again (M7.2)', async () => {
    const { server } = await showServer();
    await flip(PRONUNCIATION, true);
    expect(screen.getByRole('switch', { name: PRONUNCIATION, checked: true, busy: false })).toBeTruthy();
    await flip(PRONUNCIATION, false);
    expect(screen.getByRole('switch', { name: PRONUNCIATION, checked: false, busy: false })).toBeTruthy();
    expect(puts(server, 'pronunciation').map((call) => call.body)).toEqual([{ granted: true }, { granted: false }]);
  });

  it('does not read the state again over a pronunciation choice still being saved', async () => {
    const save = held();
    const { server } = await showServer((call) => (call.method === 'PUT' ? save.reply : undefined));
    const reads = server.of('GET', CONSENTS).length;
    await flip(PRONUNCIATION, true);
    await refocus();
    expect(server.of('GET', CONSENTS)).toHaveLength(reads);
    await save.release(ok({ type: 'pronunciation', granted: true }));
    expect(screen.getByRole('switch', { name: PRONUNCIATION, checked: true })).toBeTruthy();
  });

  it.each([
    ['503', () => fail(503, 'SERVICE_UNAVAILABLE'), 'Chưa lưu được lựa chọn. Thử lại sau ít phút.'],
    ['429', () => fail(429, 'TOO_MANY_REQUESTS'), 'Bạn đổi lựa chọn quá nhanh. Thử lại sau một phút.'],
    ['offline', () => new NetworkError(), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
  ])('leaves the switch at the server value and says why beside it when the write is refused (%s)', async (_name, reply, text) => {
    const { server } = await showServer((call) => (call.method === 'PUT' ? reply() : undefined), { marketing: true });
    await flip(ANALYTICS, true);
    expect(puts(server, 'analytics')).toHaveLength(1);
    expect(screen.getByRole('switch', { name: ANALYTICS, checked: false })).toBeTruthy();
    expect(screen.getByRole('alert')).toHaveTextContent(text);
    // The other way round too: a switch the server has on stays on.
    await flip(MARKETING, false);
    expect(screen.getByRole('switch', { name: MARKETING, checked: true })).toBeTruthy();
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(server.state).toMatchObject({ analytics: false, marketing: true });
  });

  it('puts the switch back without a sentence when the session has ended (the session screen takes over)', async () => {
    await showServer((call) => (call.method === 'PUT' ? fail(401, 'UNAUTHORIZED') : undefined));
    await flip(ANALYTICS, true);
    expect(screen.getByRole('switch', { name: ANALYTICS, checked: false })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the choice at once, marks the switch busy, and drops a second tap while saving', async () => {
    const save = held();
    const { server } = await showServer((call) => (call.method === 'PUT' ? save.reply : undefined));
    await flip(ANALYTICS, true);
    expect(screen.getByRole('switch', { name: ANALYTICS, checked: true, busy: true })).toBeTruthy();
    await flip(ANALYTICS, false);
    expect(puts(server, 'analytics')).toHaveLength(1);
    await save.release(ok({ type: 'analytics', granted: true }));
    expect(screen.getByRole('switch', { name: ANALYTICS, checked: true, busy: false })).toBeTruthy();
  });

  it('saves the other switch while one is still saving', async () => {
    const save = held();
    const { server } = await showServer((call) => (call.path === consentPath('analytics') ? save.reply : undefined));
    await flip(ANALYTICS, true);
    await flip(MARKETING, true);
    expect(puts(server, 'marketing').map((call) => call.body)).toEqual([{ granted: true }]);
    await save.release(fail(503, 'SERVICE_UNAVAILABLE'));
    expect(screen.getByRole('switch', { name: ANALYTICS, checked: false })).toBeTruthy();
    expect(screen.getByRole('switch', { name: MARKETING, checked: true })).toBeTruthy();
  });

  it('takes the sentence away on the next change of that switch', async () => {
    let refuse = true;
    await showServer((call) => (call.method === 'PUT' && refuse ? fail(503, 'SERVICE_UNAVAILABLE') : undefined));
    await flip(ANALYTICS, true);
    expect(screen.getByRole('alert')).toBeTruthy();
    refuse = false;
    await flip(ANALYTICS, true);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('switch', { name: ANALYTICS, checked: true })).toBeTruthy();
  });

  it('does not let a reload that started before the write undo the choice', async () => {
    const read = held();
    let slow = false;
    const { server } = await showServer((call) => (call.path === CONSENTS && slow ? read.reply : undefined));
    slow = true;
    await refocus();
    await flip(ANALYTICS, true);
    await read.release(ok({ documents: [], optional: [{ type: 'analytics', granted: false }, { type: 'marketing', granted: false }] }));
    expect(server.state.analytics).toBe(true);
    expect(screen.getByRole('switch', { name: ANALYTICS, checked: true })).toBeTruthy();
  });
});

describe('Hồ sơ: policy and terms (PO 07/12)', () => {
  it('lists the two documents after the switches, and each row opens its screen', async () => {
    await showServer();
    expect(ascending(placeOf(MARKETING, 'Quyền riêng tư', 'Xem chính sách bảo mật', 'Điều khoản sử dụng', 'Xem điều khoản sử dụng'))).toBe(true);
    await press('Quyền riêng tư. Xem chính sách bảo mật');
    await press('Điều khoản sử dụng. Xem điều khoản sử dụng');
    expect(jest.mocked(router.push).mock.calls).toEqual([['/privacy'], ['/terms']]);
  });

  // The full text of both: legal-screen.test.tsx (M2.1f).
  it.each([
    ['privacy', PrivacyScreen, 'Bảo mật', 'Chính sách bảo mật'],
    ['terms', TermsScreen, 'Điều khoản', 'Điều khoản sử dụng'],
  ])('the %s screen is the web page below 1024px, and goes back', async (_name, Screen, bar, title) => {
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <Screen />
      </SafeAreaProvider>,
    );
    expect(screen.getAllByRole('header').map((header) => header.props.children).slice(0, 2)).toEqual([bar, title]);
    expect(screen.queryByText('Nội dung đang được cập nhật.')).toBeNull();
    await press('Quay lại');
    expect(jest.mocked(router.back)).toHaveBeenCalledTimes(1);
  });
});

const EXPORT_ROW = 'Xuất dữ liệu. Tải về dữ liệu cá nhân dạng JSON';
const DELETE_ROW = 'Xoá tài khoản. Xoá vĩnh viễn tài khoản và dữ liệu học';
const LIST_FAILED = 'Không tải được nội dung. Vui lòng thử lại.';
const OFFLINE = 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.';

describe('Hồ sơ: data exports', () => {
  it('labels a waiting, a ready, an expired and a failed export, and offers no download (PO 07/12)', async () => {
    await showServer(undefined, {
      exports: [
        exportItem(4),
        exportItem(3, { status: 'completed', createdAt: '2026-12-05T02:00:00.000Z', downloadable: true, outputExpiresAt: '2026-12-08T07:30:00.000Z' }),
        exportItem(2, { status: 'completed', createdAt: '2026-12-03T02:00:00.000Z' }),
        exportItem(1, { status: 'failed', createdAt: '2026-12-01T02:00:00.000Z' }),
      ],
    });
    expect(
      ascending(
        placeOf(
          'Xem điều khoản sử dụng',
          'Xuất dữ liệu',
          'Yêu cầu 09:00 7/12/26',
          'Đang chuẩn bị',
          'Yêu cầu 09:00 5/12/26',
          'Sẵn sàng · tải trước 14:30 8/12/26',
          'Yêu cầu 09:00 3/12/26',
          'Đã hết hạn',
          'Yêu cầu 09:00 1/12/26',
          'Không tạo được',
          'Xoá tài khoản',
        ),
      ),
    ).toBe(true);
    expect(screen.queryByText('Tải về')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Tải về/ })).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows no list and no sentence when there is no export yet', async () => {
    await showServer();
    expect(screen.queryByText(/^Yêu cầu (?!hỗ trợ)/)).toBeNull();
    expect(screen.queryByText(LIST_FAILED)).toBeNull();
    expect(screen.getByRole('button', { name: EXPORT_ROW })).toBeTruthy();
    expect(screen.getByRole('button', { name: DELETE_ROW })).toBeTruthy();
  });

  it.each([
    ['500', () => fail(500, 'INTERNAL'), LIST_FAILED],
    ['offline', () => new NetworkError(), OFFLINE],
  ])('says the list could not be read on %s, and reads it again when the tab comes back', async (_name, reply, text) => {
    let broken = true;
    await showServer((call) => (call.path === EXPORTS && broken ? reply() : undefined), { exports: [exportItem(1)] });
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(/^Yêu cầu (?!hỗ trợ)/)).toBeNull();
    broken = false;
    await refocus();
    expect(screen.getByText('Đang chuẩn bị')).toBeTruthy();
    expect(screen.queryByText(text)).toBeNull();
  });
});

describe('Hồ sơ: one block that fails leaves the others on screen', () => {
  const blocks: Record<string, () => unknown> = {
    [ME]: () => screen.getByText(EMAIL),
    [HOME]: () => screen.getByText('Minh Anh'),
    [CONSENTS]: () => screen.getByRole('switch', { name: ANALYTICS }),
    [EXPORTS]: () => screen.getByText('Đang chuẩn bị'),
  };
  const always = () => {
    expect(screen.getByRole('header', { name: 'Hồ sơ' })).toBeTruthy();
    expect(screen.getByText('Tên')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Đăng xuất' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Xếp trình độ' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Quyền riêng tư & dữ liệu' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Quyền riêng tư. Xem chính sách bảo mật' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Điều khoản sử dụng. Xem điều khoản sử dụng' })).toBeTruthy();
    expect(screen.getByRole('button', { name: EXPORT_ROW })).toBeTruthy();
    expect(screen.getByRole('button', { name: DELETE_ROW })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Hồ sơ' })).toBeTruthy();
  };
  const failures: [string, () => Response | Error][] = [
    ['500', () => fail(500, 'INTERNAL')],
    ['offline', () => new NetworkError()],
    ['a body that is not the contract', () => ok({ nothing: 'expected' })],
  ];

  it.each(Object.keys(blocks).flatMap((path) => failures.map(([name, reply]): [string, string, () => Response | Error] => [path, name, reply])))(
    '%s failing with %s',
    async (path, _name, reply) => {
      await showServer((call) => (call.path === path ? reply() : undefined), { exports: [exportItem(1)] });
      always();
      for (const [other, find] of Object.entries(blocks)) {
        if (other === path) expect(find).toThrow();
        else expect(find()).toBeTruthy();
      }
    },
  );

  it('every read failing at once', async () => {
    await showServer((call) => (call.method === 'GET' && !call.path.startsWith('/onboarding') ? fail(503, 'SERVICE_UNAVAILABLE') : undefined));
    always();
  });
});

const EXPORT_BODY = 'Chúng tôi sẽ chuẩn bị một tệp JSON gồm hồ sơ, tiến độ học, lịch sử thi thử và cài đặt của bạn. Khi tệp sẵn sàng, bạn tải về trên bản web trong 24 giờ.';
const REQUESTED = 'Đã gửi yêu cầu. Khi tệp sẵn sàng, bạn tải về trên bản web.';
const exportDialog = () => screen.queryByTestId('profile-export-dialog');
const posts = (server: ReturnType<typeof profileServer>, path: string) => server.of('POST', path);

describe('Hồ sơ: asking for a data export', () => {
  it('asks first: the row sends nothing, and Huỷ closes the dialog without a request', async () => {
    const { server } = await showServer();
    await press(EXPORT_ROW);
    const dialog = within(screen.getByTestId('profile-export-dialog'));
    expect(screen.getByTestId('profile-export-dialog').props.accessibilityViewIsModal).toBe(true);
    expect(dialog.getByRole('header', { name: 'Yêu cầu xuất dữ liệu' })).toBeTruthy();
    expect(dialog.getByText(EXPORT_BODY)).toBeTruthy();
    expect(dialog.queryByTestId('profile-delete-icon', { includeHiddenElements: true })).toBeNull();
    expect(dialog.getAllByRole('button').map((button) => button.props.accessibilityLabel)).toEqual(['Huỷ', 'Gửi yêu cầu']);
    await press('Huỷ');
    expect(exportDialog()).toBeNull();
    expect(posts(server, EXPORTS)).toHaveLength(0);
    expect(screen.queryByText(REQUESTED)).toBeNull();
  });

  it('sends one request, closes, says so and shows the export waiting', async () => {
    const { server } = await showServer();
    await press(EXPORT_ROW);
    await press('Gửi yêu cầu');
    expect(posts(server, EXPORTS)).toHaveLength(1);
    expect(exportDialog()).toBeNull();
    expect(screen.getByText(REQUESTED)).toBeTruthy();
    expect(screen.getByText('Đang chuẩn bị')).toBeTruthy();
    expect(server.of('GET', EXPORTS)).toHaveLength(2);
  });

  it('sends exactly one POST when Gửi yêu cầu is tapped twice before the reply', async () => {
    const reply = held();
    const { server } = await showServer((call) => (call.method === 'POST' && call.path === EXPORTS ? reply.reply : undefined));
    await press(EXPORT_ROW);
    const confirm = screen.getByRole('button', { name: 'Gửi yêu cầu' });
    // Both taps reach the handler of the same frame, before any state it sets is on screen.
    const tap = confirm.props.onClick as (event: object) => void;
    await act(async () => {
      tap({});
      tap({});
    });
    await flush();
    expect(screen.getByRole('button', { name: 'Gửi yêu cầu', busy: true })).toBeTruthy();
    await press('Gửi yêu cầu');
    expect(posts(server, EXPORTS)).toHaveLength(1);
    await reply.release(ok({ exportId: 1, status: 'requested' }, 202));
    expect(posts(server, EXPORTS)).toHaveLength(1);
    expect(exportDialog()).toBeNull();
  });

  it.each([
    ['the 24-hour limit', () => fail(429, 'EXPORT_RATE_LIMITED'), 'Bạn đã yêu cầu xuất dữ liệu trong 24 giờ qua. Hãy tải tệp đã có trên bản web hoặc thử lại sau.'],
    ['too many requests', () => fail(429, 'TOO_MANY_REQUESTS'), 'Chưa gửi được yêu cầu. Thử lại sau ít phút.'],
    ['a server failure', () => fail(500, 'INTERNAL'), 'Chưa gửi được yêu cầu. Thử lại sau ít phút.'],
    ['no network', () => new NetworkError(), OFFLINE],
  ])('closes and explains %s', async (_name, reply, text) => {
    const { server } = await showServer((call) => (call.method === 'POST' ? reply() : undefined));
    await press(EXPORT_ROW);
    await press('Gửi yêu cầu');
    expect(exportDialog()).toBeNull();
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(REQUESTED)).toBeNull();
    // Nothing was created, so the list is not read again.
    expect(server.of('GET', EXPORTS)).toHaveLength(1);
    // The next try is not blocked by the one that failed.
    await press(EXPORT_ROW);
    await press('Gửi yêu cầu');
    expect(posts(server, EXPORTS)).toHaveLength(2);
  });

  it('takes any 2xx as accepted, whatever its body says (web PRP:183-185)', async () => {
    const { server } = await showServer((call) => (call.method === 'POST' && call.path === EXPORTS ? ok({}, 202) : undefined));
    await press(EXPORT_ROW);
    await press('Gửi yêu cầu');
    expect(exportDialog()).toBeNull();
    expect(screen.getByText(REQUESTED)).toBeTruthy();
    expect(server.of('GET', EXPORTS)).toHaveLength(2);
  });

  it('keeps the sentence about a request that failed when the list is read again', async () => {
    await showServer((call) => (call.method === 'POST' ? new NetworkError() : undefined));
    await press(EXPORT_ROW);
    await press('Gửi yêu cầu');
    expect(screen.getByText(OFFLINE)).toBeTruthy();
    await refocus();
    expect(screen.getByText(OFFLINE)).toBeTruthy();
  });

  it('a list read that was overtaken and fails afterwards does not replace the confirmation', async () => {
    let lose: (error: Error) => void = () => undefined;
    const overtaken = new Promise<Response>((_resolve, reject) => (lose = reject));
    let reads = 0;
    await showServer((call) => (call.method === 'GET' && call.path === EXPORTS && ++reads === 2 ? overtaken : undefined));
    await refocus();
    await press(EXPORT_ROW);
    await press('Gửi yêu cầu');
    expect(screen.getByText(REQUESTED)).toBeTruthy();
    expect(screen.getByText('Đang chuẩn bị')).toBeTruthy();
    await act(async () => lose(new NetworkError()));
    await flush();
    expect(screen.getByText(REQUESTED)).toBeTruthy();
    expect(screen.queryByText(OFFLINE)).toBeNull();
  });
});

const PASSWORD_LABEL = 'Nhập mật khẩu hiện tại để xác nhận';
const DELETE_BODY = 'Tài khoản của bạn sẽ được lên lịch xoá sau 7 ngày. Sau thời điểm đó, hồ sơ và tiến độ học sẽ bị xoá vĩnh viễn. Bạn có thể huỷ bằng cách đăng nhập lại trong 7 ngày.';
const deleteDialog = () => within(screen.getByTestId('profile-delete-dialog'));
const field = () => screen.getByLabelText(PASSWORD_LABEL);
const type = async (text: string) => {
  await fireEvent.changeText(field(), text);
};
const confirmDeletion = async () => {
  await fireEvent.press(deleteDialog().getByRole('button', { name: 'Xoá tài khoản' }));
  await flush();
};

describe('Hồ sơ: deleting the account asks first', () => {
  it('sends nothing until the password is entered and the dialog is confirmed; cancelling sends nothing', async () => {
    const { server, session } = await showServer();
    await press(DELETE_ROW);
    expect(screen.getByTestId('profile-delete-dialog').props.accessibilityViewIsModal).toBe(true);
    expect(deleteDialog().getByRole('header', { name: 'Xoá tài khoản?' })).toBeTruthy();
    expect(deleteDialog().getByText(DELETE_BODY)).toBeTruthy();
    // The web's trash tile above the title (PRP:356-358): decoration only, not read out.
    expect(deleteDialog().getByTestId('profile-delete-icon', { includeHiddenElements: true })).toBeTruthy();
    expect(deleteDialog().queryByTestId('profile-delete-icon')).toBeNull();
    expect(deleteDialog().getAllByRole('button').map((button) => button.props.accessibilityLabel)).toEqual(['Hiện mật khẩu', 'Huỷ', 'Xoá tài khoản']);
    expect(posts(server, DELETION)).toHaveLength(0);

    // No password: the web's sentence, and still no request.
    await confirmDeletion();
    expect(deleteDialog().getByRole('alert')).toHaveTextContent('Nhập mật khẩu hiện tại để xác nhận.');
    expect(posts(server, DELETION)).toHaveLength(0);

    // A password typed, then Huỷ: nothing is sent and nothing of it is kept.
    await type(PASSWORD);
    await press('Huỷ');
    expect(screen.queryByTestId('profile-delete-dialog')).toBeNull();
    expect(posts(server, DELETION)).toHaveLength(0);
    await press(DELETE_ROW);
    expect(field().props.value).toBe('');
    expect(deleteDialog().queryByRole('alert')).toBeNull();

    // Android Back on the dialog is Huỷ too.
    await type(PASSWORD);
    await act(async () => void screen.container.queryAll((node) => node.type === 'Modal' && node.props.visible)[0]?.props.onRequestClose());
    expect(screen.queryByTestId('profile-delete-dialog')).toBeNull();
    expect(posts(server, DELETION)).toHaveLength(0);
    expect(session.logout).not.toHaveBeenCalled();
    expect(jest.mocked(router.replace)).not.toHaveBeenCalled();
  });

  it('hides the password until the learner asks to see it', async () => {
    await showServer();
    await press(DELETE_ROW);
    expect(field().props.secureTextEntry).toBe(true);
    await press('Hiện mật khẩu');
    expect(field().props.secureTextEntry).toBe(false);
    expect(deleteDialog().getByRole('button', { name: 'Ẩn mật khẩu' })).toBeTruthy();
  });

  it('sends the password as typed, and only the password', async () => {
    const { server } = await showServer((call) => (call.path === DELETION ? fail(400, 'INVALID_PASSWORD') : undefined));
    await press(DELETE_ROW);
    await type(` ${PASSWORD} `);
    await confirmDeletion();
    expect(posts(server, DELETION).map((call) => call.body)).toEqual([{ password: ` ${PASSWORD} ` }]);
  });

  it.each([
    ['a wrong password', () => fail(400, 'INVALID_PASSWORD'), 'Mật khẩu không đúng.'],
    ['the last admin', () => fail(409, 'LAST_ADMIN_REQUIRED'), 'Bạn là quản trị viên cuối cùng nên chưa thể xoá tài khoản. Hãy chỉ định thêm một quản trị viên khác trước.'],
    ['too many tries', () => fail(429, 'TOO_MANY_REQUESTS'), 'Bạn đã thử quá nhiều lần. Thử lại sau 15 phút.'],
    ['a server failure', () => fail(500, 'INTERNAL'), 'Chưa gửi được yêu cầu xoá. Thử lại sau ít phút.'],
    ['no network', () => new NetworkError(), OFFLINE],
  ])('keeps the dialog, the session and what was typed, and explains %s under the field', async (_name, reply, text) => {
    let refuse = true;
    const { server, session } = await showServer((call) => (call.path === DELETION && refuse ? reply() : undefined));
    await press(DELETE_ROW);
    await type(PASSWORD);
    await confirmDeletion();
    expect(deleteDialog().getByRole('alert')).toHaveTextContent(text);
    expect(field().props.value).toBe(PASSWORD);
    expect(session.logout).not.toHaveBeenCalled();
    expect(jest.mocked(router.replace)).not.toHaveBeenCalled();
    // The learner can try again from the same dialog.
    refuse = false;
    await confirmDeletion();
    expect(posts(server, DELETION)).toHaveLength(2);
  });

  it('sends exactly one request when Xoá tài khoản is tapped twice before the reply', async () => {
    const reply = held();
    const { server } = await showServer((call) => (call.path === DELETION ? reply.reply : undefined));
    await press(DELETE_ROW);
    await type(PASSWORD);
    const confirm = deleteDialog().getByRole('button', { name: 'Xoá tài khoản' });
    const tap = confirm.props.onClick as (event: object) => void;
    await act(async () => {
      tap({});
      tap({});
    });
    expect(deleteDialog().getByRole('button', { name: 'Xoá tài khoản', busy: true })).toBeTruthy();
    await confirmDeletion();
    expect(posts(server, DELETION)).toHaveLength(1);
    await reply.release(fail(500, 'INTERNAL'));
  });

  it('Return on the keyboard is the same door as the button: no password sends nothing, two Returns send one request', async () => {
    const reply = held();
    const { server } = await showServer((call) => (call.path === DELETION ? reply.reply : undefined));
    await press(DELETE_ROW);
    const submit = async () => {
      await fireEvent(field(), 'submitEditing', { nativeEvent: { text: '' } });
      await flush();
    };
    await submit();
    expect(deleteDialog().getByRole('alert')).toHaveTextContent('Nhập mật khẩu hiện tại để xác nhận.');
    expect(posts(server, DELETION)).toHaveLength(0);
    await type(PASSWORD);
    await submit();
    await submit();
    expect(posts(server, DELETION).map((call) => call.body)).toEqual([{ password: PASSWORD }]);
    await reply.release(fail(500, 'INTERNAL'));
  });

  it('an export reply that arrives after Huỷ leaves the delete dialog, and what was typed in it, alone', async () => {
    const reply = held();
    await showServer((call) => (call.method === 'POST' && call.path === EXPORTS ? reply.reply : undefined));
    await press(EXPORT_ROW);
    await press('Gửi yêu cầu');
    await press('Huỷ');
    await press(DELETE_ROW);
    await type(PASSWORD);
    await reply.release(ok({ exportId: 1, status: 'requested' }, 202));
    expect(screen.queryByTestId('profile-delete-dialog')).not.toBeNull();
    expect(field().props.value).toBe(PASSWORD);
  });
});

describe('Hồ sơ: after the account is scheduled for deletion', () => {
  it('signs out at once, then starts a fresh stack on welcome, with no message', async () => {
    const order: string[] = [];
    const server = profileServer();
    const session = fakeSession(server.request);
    jest.mocked(session.logout).mockImplementation(async () => void order.push('logout'));
    jest.mocked(router.dismissAll).mockImplementation(() => void order.push('dismissAll'));
    jest.mocked(router.replace).mockImplementation((to) => void order.push(`replace ${String(to)}`));
    await show(session);
    await press(DELETE_ROW);
    await type(PASSWORD);
    await confirmDeletion();
    expect(posts(server, DELETION).map((call) => call.body)).toEqual([{ password: PASSWORD }]);
    expect(order).toEqual(['logout', 'dismissAll', 'replace /welcome']);
    // The password is gone from the field the moment the server accepts.
    expect(screen.queryByDisplayValue(PASSWORD)).toBeNull();
    // A tap that lands before the screen is gone sends nothing more.
    await confirmDeletion();
    expect(posts(server, DELETION)).toHaveLength(1);
  });

  it('leaves the real session signed out with nothing stored, and never "expired" (the server has revoked it)', async () => {
    const server = profileServer();
    const { session, storage, sent } = await signedInSession(server);
    const seen: string[] = [];
    session.subscribe(() => seen.push(session.getStatus()));
    await show(session);
    expect([...storage.items.keys()]).toEqual([REFRESH_STORAGE_KEY]);
    await press(DELETE_ROW);
    await type(PASSWORD);
    await confirmDeletion();

    expect(session.getStatus()).toBe('signed-out');
    expect(seen).toEqual(['signed-out']);
    expect(storage.items.size).toBe(0);
    expect(jest.mocked(router.replace).mock.calls).toEqual([['/welcome']]);
    // Nothing is asked of the server with the dead token, except the sign-out itself.
    const after = sent.slice(sent.findIndex((call) => call.path === DELETION) + 1).map((call) => call.path);
    expect(after).toEqual(['/auth/logout']);
    // Coming back to the tab before it is gone does not wake the session either.
    await refocus();
    expect(session.getStatus()).toBe('signed-out');
    expect(sent.slice(-1)[0].path).toBe('/auth/logout');
  });

  it('still goes to welcome when the stored refresh token cannot be deleted', async () => {
    const server = profileServer();
    const { session, storage } = await signedInSession(server);
    jest.spyOn(storage, 'deleteItem').mockRejectedValue(new Error('keychain unavailable'));
    await show(session);
    await press(DELETE_ROW);
    await type(PASSWORD);
    await confirmDeletion();

    expect(posts(server, DELETION)).toHaveLength(1);
    expect(session.getStatus()).toBe('signed-out');
    expect(jest.mocked(router.dismissAll)).toHaveBeenCalled();
    expect(jest.mocked(router.replace).mock.calls).toEqual([['/welcome']]);
  });
});

/** Everything a value says, whether it is text, an error or an object. */
const written = (value: unknown): string => {
  try {
    return `${String(value)} ${JSON.stringify(value)}`;
  } catch {
    return String(value);
  }
};

describe('Hồ sơ: nothing private reaches a log or the storage (R19)', () => {
  it('load, switch, export and delete write nothing to the console, and only the refresh token is stored', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) => jest.spyOn(console, method).mockImplementation(() => undefined));
    try {
      const server = profileServer((call) => (call.path === DELETION && (call.body as { password: string }).password !== PASSWORD ? fail(400, 'INVALID_PASSWORD') : undefined));
      const { session, storage, accessToken, refreshToken } = await signedInSession(server);
      const stored = jest.spyOn(storage, 'setItem');
      await show(session);
      // Signed in: the refresh token and its expiry, nothing about who the learner is.
      const kept = written([...storage.items]);
      expect([...storage.items.keys()]).toEqual([REFRESH_STORAGE_KEY]);
      for (const secret of [accessToken, EMAIL, PASSWORD]) expect(kept).not.toContain(secret);
      await flip(ANALYTICS, true);
      await press(EXPORT_ROW);
      await press('Gửi yêu cầu');
      await press(DELETE_ROW);
      await type(`${PASSWORD}-sai`);
      await confirmDeletion();
      await type(PASSWORD);
      await confirmDeletion();
      expect(posts(server, EXPORTS)).toHaveLength(1);
      expect(posts(server, DELETION)).toHaveLength(2);
      expect(session.getStatus()).toBe('signed-out');

      const logged = spies.flatMap((spy) => spy.mock.calls).map((args) => args.map(written).join(' ')).join('\n');
      for (const secret of [accessToken, refreshToken, EMAIL, PASSWORD]) expect(logged).not.toContain(secret);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();

      // The screen itself stores nothing, and signing out empties the storage.
      expect(stored).not.toHaveBeenCalled();
      expect(storage.items.size).toBe(0);
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
  });
});

describe('Hồ sơ: accessibility', () => {
  const height = (node: { props: { style?: unknown } }) => {
    const style = StyleSheet.flatten(node.props.style as object) as { minHeight?: number; height?: number };
    return style.minHeight ?? style.height ?? 0;
  };

  it('every switch says what it is, its name, what it does and whether it is on, and its whole line is a 44-high target', async () => {
    const { server } = await showServer(undefined, { marketing: true });
    const switches = screen.getAllByRole('switch');
    expect(switches.map((node) => [node.props.accessibilityLabel, node.props.accessibilityHint, node.props.accessibilityState.checked])).toEqual([
      [ANALYTICS, 'Cho phép ghi lại các thao tác trong ứng dụng (ẩn danh hoá) để chúng tôi cải thiện bài học. Tắt bất cứ lúc nào.', false],
      [MARKETING, 'Nhận tin về tính năng mới và ưu đãi qua email', true],
      [PRONUNCIATION, PRONUNCIATION_HINT, false],
    ]);
    // The line around the switch takes the finger: the Android switch has no hitSlop and is under 44 high.
    const lines = switches.map((node) => node.parent ?? node);
    for (const line of lines) expect(height(line)).toBeGreaterThanOrEqual(44);
    await fireEvent.press(lines[0]);
    await flush();
    expect(puts(server, 'analytics').map((call) => call.body)).toEqual([{ granted: true }]);
    await fireEvent.press(lines[1]);
    await flush();
    expect(puts(server, 'marketing').map((call) => call.body)).toEqual([{ granted: false }]);
    // Still one switch each for the screen reader: the line itself is not an element.
    expect(screen.getAllByRole('switch')).toHaveLength(3);
    expect(lines.map((line) => line.props.accessible)).toEqual([false, false, false]);
  });

  it('the delete dialog makes room for the keyboard on iOS, so the alert and both buttons stay in reach', async () => {
    await showServer();
    await press(DELETE_ROW);
    const avoiding = () => screen.getByTestId('profile-delete-dialog').parent?.parent ?? screen.getByTestId('profile-delete-dialog');
    await fireEvent(avoiding(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 412, height: 915 } }, persist: () => undefined });
    await act(async () => {
      DeviceEventEmitter.emit('keyboardWillShow', { duration: 0, easing: 'keyboard', endCoordinates: { screenX: 0, screenY: 615, width: 412, height: 300 } });
    });
    await flush();
    expect(StyleSheet.flatten(avoiding().props.style)).toMatchObject({ paddingBottom: 300 });
  });

  it('a dialog stays clear of the status bar when it grows, and never adds the bottom inset (on Android it holds the keyboard)', async () => {
    await showServer();
    await press(DELETE_ROW);
    const scrim = screen.getByTestId('profile-delete-dialog').parent;
    expect(StyleSheet.flatten(scrim?.props.style)).toMatchObject({ paddingTop: 16 + metrics.insets.top, padding: 16 });
    expect(StyleSheet.flatten(scrim?.props.style).paddingBottom).toBeUndefined();
  });

  it('every button of the screen and of both dialogs is at least 44 high', async () => {
    await showServer(undefined, { exports: [exportItem(1)] });
    const all = () => screen.getAllByRole('button').map((button) => [button.props.accessibilityLabel, height(button) >= 44]);
    expect(all().filter(([, tall]) => !tall)).toEqual([]);
    await press(EXPORT_ROW);
    expect(all().filter(([, tall]) => !tall)).toEqual([]);
    await press('Huỷ');
    await press(DELETE_ROW);
    expect(all().filter(([, tall]) => !tall)).toEqual([]);
    expect(all().length).toBeGreaterThanOrEqual(8);
  });

  it('with the keyboard open, the first tap on a dialog button reaches the button', async () => {
    await showServer();
    expect(screen.getByTestId('profile-body').props.keyboardShouldPersistTaps).toBe('handled');
  });

  it('survives large text: the tab scrolls, each dialog scrolls and its buttons wrap', async () => {
    await showServer();
    const body = screen.getByTestId('profile-body');
    expect(body.type).toBe('RCTScrollView');
    expect(within(body).getByRole('button', { name: DELETE_ROW })).toBeTruthy();
    for (const [row, id, cancel] of [[EXPORT_ROW, 'profile-export-dialog', 'Huỷ'], [DELETE_ROW, 'profile-delete-dialog', 'Huỷ']]) {
      await press(row);
      const dialog = screen.getByTestId(id);
      expect(dialog.children[0]).toMatchObject({ type: 'RCTScrollView' });
      expect(StyleSheet.flatten(dialog.props.style)).toMatchObject({ maxHeight: '100%' });
      expect(StyleSheet.flatten(within(dialog).getByRole('button', { name: cancel }).parent?.props.style)).toMatchObject({ flexWrap: 'wrap' });
      await press(cancel);
    }
  });

  it('announces what happened: the export line and a refused deletion are read out, with no live region', async () => {
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
    try {
      await showServer((call) => (call.path === DELETION ? fail(400, 'INVALID_PASSWORD') : undefined));
      await press(EXPORT_ROW);
      await press('Gửi yêu cầu');
      expect(screen.getByText(REQUESTED).props.accessibilityLiveRegion).toBeUndefined();
      expect(say).toHaveBeenCalledWith(REQUESTED);
      await press(DELETE_ROW);
      await type(PASSWORD);
      await confirmDeletion();
      const alert = deleteDialog().getByRole('alert');
      expect(alert.props.accessibilityLiveRegion).toBeUndefined();
      expect(say).toHaveBeenLastCalledWith(expect.any(String));
      expect(alert).toHaveTextContent(say.mock.calls.at(-1)![0]);
      expect(field().props.accessibilityLabel).toBe(PASSWORD_LABEL);
    } finally {
      say.mockRestore();
    }
  });
});

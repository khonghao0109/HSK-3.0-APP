/** Hồ sơ: the AI tutor switch and "Xoá lịch sử chat AI" (M7.4d3 Pha A; chat-spec §1.2, §1.3, §8). */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ProfileTab from '../app/profile';
import { getConsentGate } from '../auth/app-session';
import { NetworkError } from '../auth/session';
import { SessionProvider } from '../auth/session-context';
import { available } from '../../test-support/ai-fixtures';
import { fail, fakeSession, ok, profileServer, type ProfileCall } from '../../test-support/profile-fixtures';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissAll: jest.fn(), canDismiss: () => true, canGoBack: () => true },
    useLocalSearchParams: () => ({}),
    useFocusEffect: (effect: () => void) => useEffect(() => effect(), [effect]),
  };
});

beforeEach(() => {
  const gate = getConsentGate();
  gate.onConsentRequired();
  gate.closed('accepted');
  jest.clearAllMocks();
});

const STATUS = '/ai/status';
const SETTINGS = '/ai/settings';
const HISTORY = '/ai/conversations';
const TUTOR = 'Giảng viên AI';
const CLEAR = /^Xoá lịch sử chat AI/;
const metrics = { frame: { x: 0, y: 0, width: 412, height: 915 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const flush = () => act(async () => undefined);

type Reply = Response | Error | Promise<Response> | undefined;
/** The account server plus the AI routes: `ai` answers them, or the default below does. */
const show = async (status: () => Reply, ai: (call: ProfileCall) => Reply = () => undefined) => {
  const server = profileServer((call) => {
    if (!call.path.startsWith('/ai/')) return undefined;
    const given = ai(call);
    if (given) return given;
    if (call.path === STATUS) return status();
    if (call.method === 'PUT' && call.path === SETTINGS) return ok(call.body);
    if (call.method === 'DELETE' && call.path === HISTORY) return ok(null);
    return undefined;
  });
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <SessionProvider session={fakeSession(server.request)}>
        <ProfileTab />
      </SessionProvider>
    </SafeAreaProvider>,
  );
  await flush();
  await flush();
  return server;
};
const tutor = () => screen.getByRole('switch', { name: TUTOR });

describe('Hồ sơ: nothing about AI unless the account has the chat (§1.3)', () => {
  it.each([
    ['`available: false`', () => ok({ available: false })],
    ['a status that cannot be read', () => fail(500, 'INTERNAL_ERROR')],
    ['no network', () => new NetworkError()],
  ])('with %s there is no switch, no delete row and no word about AI', async (_name, status) => {
    await show(status);
    expect(screen.getByRole('switch', { name: 'Phân tích sản phẩm' })).toBeTruthy();
    expect(screen.queryByRole('switch', { name: TUTOR })).toBeNull();
    expect(screen.queryByRole('button', { name: CLEAR })).toBeNull();
    expect(screen.queryByText(/\bAI\b|[Tt]rợ lý|Giảng viên/)).toBeNull();
  });

  it('with history left after the access went, only "Xoá lịch sử chat AI" is there', async () => {
    await show(() => ok({ available: false, hasHistory: true }));
    expect(screen.queryByRole('switch', { name: TUTOR })).toBeNull();
    expect(screen.getByRole('button', { name: CLEAR })).toBeTruthy();
  });
});

describe('Hồ sơ: the AI tutor switch', () => {
  it('shows what the server has, with its hint, and the delete row', async () => {
    await show(() => ok(available({ tutorEnabled: false })));
    expect(tutor().props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByText('Cho phép trợ lý dùng số liệu học đã khử định danh của bạn để nhận xét tiến độ. Tắt bất cứ lúc nào.')).toBeTruthy();
    expect(screen.getByRole('button', { name: CLEAR })).toBeTruthy();
  });

  it('writes the change once while it is on its way, and shows what the server kept', async () => {
    let answer: (response: Response) => void = () => undefined;
    const server = await show(() => ok(available()), (call) => (call.method === 'PUT' ? new Promise<Response>((resolve) => (answer = resolve)) : undefined));
    expect(tutor().props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent(tutor(), 'valueChange', false);
    await fireEvent(tutor(), 'valueChange', true);
    expect(server.of('PUT', SETTINGS).map((call) => call.body)).toEqual([{ tutorEnabled: false }]);
    expect(tutor().props.accessibilityState).toMatchObject({ checked: false, busy: true });
    await act(async () => answer(ok({ tutorEnabled: false })));
    expect(tutor().props.accessibilityState).toMatchObject({ checked: false, busy: false });
  });

  it.each([
    ['a refusal', () => fail(500, 'INTERNAL_ERROR'), 'Chưa lưu được lựa chọn. Thử lại sau ít phút.'],
    ['no network', () => new NetworkError(), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
  ])('goes back to the server value after %s, and says so', async (_name, reply, sentence) => {
    // Offline, the status cannot be read either: the switch and its sentence must stay.
    let failing = false;
    const server = await show(
      () => (failing ? reply() : ok(available())),
      (call) => (call.method === 'PUT' ? reply() : undefined),
    );
    failing = true;
    await fireEvent(tutor(), 'valueChange', false);
    await flush();
    await flush();
    expect(tutor().props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByRole('alert')).toHaveTextContent(sentence);
    expect(server.of('GET', STATUS)).toHaveLength(1);
  });

  it('a chat that went away meanwhile (404) takes the switch with it', async () => {
    let gone = false;
    await show(
      () => ok(gone ? { available: false } : available()),
      (call) => (call.method === 'PUT' ? ((gone = true), fail(404, 'AI_CHAT_NOT_AVAILABLE')) : undefined),
    );
    await fireEvent(tutor(), 'valueChange', false);
    await flush();
    await flush();
    expect(screen.queryByRole('switch', { name: TUTOR })).toBeNull();
  });
});

describe('Hồ sơ: deleting the whole chat history asks first', () => {
  const dialog = () => within(screen.getByTestId('profile-ai-clear-dialog'));

  it('sends nothing until the dialog is confirmed; "Huỷ" sends nothing', async () => {
    const server = await show(() => ok(available()));
    await fireEvent.press(screen.getByRole('button', { name: CLEAR }));
    expect(dialog().getByRole('header', { name: 'Xoá lịch sử chat AI?' })).toBeTruthy();
    expect(dialog().getByText('Mọi cuộc trò chuyện với trợ lý sẽ bị xoá vĩnh viễn. Không thể khôi phục.')).toBeTruthy();
    expect(server.of('DELETE', HISTORY)).toHaveLength(0);
    await fireEvent.press(dialog().getByRole('button', { name: 'Huỷ' }));
    expect(screen.queryByTestId('profile-ai-clear-dialog')).toBeNull();
    expect(server.of('DELETE', HISTORY)).toHaveLength(0);
  });

  it('"Xoá lịch sử" deletes once, says so, and reads the status again', async () => {
    let history = true;
    const server = await show(() => ok({ available: false, ...(history ? { hasHistory: true } : {}) }));
    await fireEvent.press(screen.getByRole('button', { name: CLEAR }));
    history = false;
    await fireEvent.press(dialog().getByRole('button', { name: 'Xoá lịch sử' }));
    await flush();
    await flush();
    expect(server.of('DELETE', HISTORY)).toHaveLength(1);
    expect(screen.getByText('Đã xoá lịch sử chat AI.')).toBeTruthy();
    expect(server.of('GET', STATUS)).toHaveLength(2);
    // Nothing is left to delete, so the row goes; the sentence stays.
    expect(screen.queryByRole('button', { name: CLEAR })).toBeNull();
  });

  it('says so when the delete fails, and keeps the row', async () => {
    await show(() => ok(available()), (call) => (call.method === 'DELETE' ? fail(500, 'INTERNAL_ERROR') : undefined));
    await fireEvent.press(screen.getByRole('button', { name: CLEAR }));
    await fireEvent.press(dialog().getByRole('button', { name: 'Xoá lịch sử' }));
    await flush();
    expect(screen.getByText('Chưa xoá được lịch sử. Thử lại sau ít phút.')).toBeTruthy();
    expect(screen.getByRole('button', { name: CLEAR })).toBeTruthy();
  });
});

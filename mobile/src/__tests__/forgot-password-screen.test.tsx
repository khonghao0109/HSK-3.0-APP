/** Quên mật khẩu (Q530; mobile/forgot-password.html, copy of the web's forgot-password-form.tsx). */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import ForgotPasswordScreen from '../app/forgot-password';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissTo: jest.fn(), canGoBack: jest.fn(() => true) },
}));
jest.mock('../config', () => ({ getApiBaseUrl: () => 'https://api.test' }));

const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>();
beforeEach(() => {
  jest.clearAllMocks();
  fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 204 }));
  globalThis.fetch = fetchMock as typeof fetch;
});

const show = () => render(<ForgotPasswordScreen />);
const submit = async (email: string) => {
  await fireEvent.changeText(screen.getByLabelText('Email'), email);
  await act(async () => void fireEvent.press(screen.getByRole('button', { name: 'Gửi liên kết' })));
};
const SENT = 'Kiểm tra email của bạn';

it.each(['', '   ', 'khong-phai-email'])('refuses %j without a request', async (email) => {
  await show();
  await submit(email);
  expect(screen.getByRole('alert')).toHaveTextContent('Vui lòng nhập email hợp lệ.');
  expect(fetchMock).not.toHaveBeenCalled();
});

it('sends the canonical email, then says to open the link in the email', async () => {
  await show();
  expect(screen.getByText('Nhập email đã đăng ký. Chúng tôi sẽ gửi liên kết để bạn đặt mật khẩu mới.')).toBeTruthy();
  await submit('  Ban@HanLo.VN ');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe('https://api.test/api/v1/auth/password-reset/request');
  expect(init.method).toBe('POST');
  expect(JSON.parse(String(init.body))).toEqual({ email: 'ban@hanlo.vn' });

  expect(screen.getByRole('header', { name: SENT })).toBeTruthy();
  // Neutral: "if", never whether the account exists.
  expect(
    screen.getByText('Nếu ban@hanlo.vn có tài khoản Hán Lộ, chúng tôi đã gửi liên kết đặt lại mật khẩu. Liên kết có hiệu lực trong 30 phút.'),
  ).toBeTruthy();
  expect(screen.getByText('Mở liên kết trong email để đặt mật khẩu mới.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Về đăng nhập' }));
  expect(router.dismissTo).toHaveBeenCalledWith('/sign-in');
});

it.each([
  ['429', () => Promise.resolve(new Response('{}', { status: 429 })), 'Bạn thao tác quá nhanh. Đợi một lát rồi thử lại.'],
  ['500', () => Promise.resolve(new Response('{}', { status: 500 })), 'Không thực hiện được lúc này. Vui lòng thử lại.'],
  ['no network', () => Promise.reject(new TypeError('Network request failed')), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
])('keeps the form with a sentence on %s, and can send again', async (_name, reply, sentence) => {
  fetchMock.mockImplementationOnce(reply);
  await show();
  await submit('a@b.vn');
  expect(screen.getByRole('alert')).toHaveTextContent(sentence);
  expect(screen.queryByText(SENT)).toBeNull();
  await submit('a@b.vn');
  expect(screen.getByRole('header', { name: SENT })).toBeTruthy();
});

it('sends one request when the button is tapped twice', async () => {
  await show();
  await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.vn');
  const button = screen.getByRole('button', { name: 'Gửi liên kết' });
  await act(async () => {
    void fireEvent.press(button);
    void fireEvent.press(button);
  });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

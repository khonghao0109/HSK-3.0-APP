import { loginErrorMessage, registerErrorMessage, requestErrorMessage } from '../auth/auth-messages';
import { ApiError, NetworkError } from '../auth/session';

describe('auth error copy', () => {
  it.each([
    [new ApiError(401, 'UNAUTHORIZED'), 'Email hoặc mật khẩu không đúng.'],
    [new ApiError(403, 'FORBIDDEN'), 'Tài khoản tạm khoá do đăng nhập sai nhiều lần. Vui lòng thử lại sau.'],
    [new ApiError(429, 'TOO_MANY_REQUESTS'), 'Bạn thao tác quá nhanh. Đợi một lát rồi thử lại.'],
    [new NetworkError(), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
    [new ApiError(500, null), 'Không thực hiện được lúc này. Vui lòng thử lại.'],
  ])('login %#', (error, message) => {
    expect(loginErrorMessage(error)).toBe(message);
  });

  it.each([
    [new ApiError(409, 'CONFLICT'), 'Email này đã được đăng ký.'],
    [new ApiError(400, 'BAD_REQUEST', 'Password is too weak.'), 'Mật khẩu quá dễ đoán. Hãy chọn mật khẩu khác.'],
    [new ApiError(400, 'LEGAL_CONSENT_REQUIRED'), 'Điều khoản hoặc chính sách bảo mật vừa được cập nhật. Mở lại màn đăng ký để xem bản mới.'],
    [new ApiError(400, 'LEGAL_DOCUMENT_MISMATCH'), 'Điều khoản hoặc chính sách bảo mật vừa được cập nhật. Mở lại màn đăng ký để xem bản mới.'],
    [new ApiError(429, 'TOO_MANY_REQUESTS'), 'Bạn thao tác quá nhanh. Đợi một lát rồi thử lại.'],
    [new ApiError(400, 'REQUEST_VALIDATION_FAILED'), 'Không thực hiện được lúc này. Vui lòng thử lại.'],
  ])('register %#', (error, message) => {
    expect(registerErrorMessage(error)).toBe(message);
  });

  it('explains 403 CONSENT_REQUIRED without retrying', () => {
    expect(requestErrorMessage(new ApiError(403, 'CONSENT_REQUIRED'))).toBe(
      'Bạn cần đồng ý với Điều khoản và Chính sách bảo mật mới để tiếp tục. Màn đồng ý sẽ có trong bản cập nhật tới.',
    );
  });
});

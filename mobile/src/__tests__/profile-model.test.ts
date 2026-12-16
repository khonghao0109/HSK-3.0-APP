/** Hồ sơ (M7.7c Pha G): the web's export state texts, its date format and which sentence each failure gets. */
import { ApiError, NetworkError } from '../auth/session';
import { deletionError, exportError, exportState, switchError, when } from '../profile/profile-model';

const item = { id: 1, status: 'completed', createdAt: '2026-12-07T00:00:00.000Z', completedAt: null, outputExpiresAt: null, downloadable: true };

describe('when (web privacy-rights-panel: vi-VN short date and time in Vietnam time)', () => {
  it.each([
    ['2026-12-08T07:30:00.000Z', '14:30 8/12/26'],
    // Past midnight in Vietnam: the day moves and the hour is 00, not 24.
    ['2026-01-31T17:05:00.000Z', '00:05 1/2/26'],
  ])('writes %s as %s', (iso, text) => {
    expect(when(iso)).toBe(text);
  });

  it('leaves a date it cannot read as it came', () => {
    expect(when('sớm thôi')).toBe('sớm thôi');
  });
});

describe('exportState', () => {
  it.each([
    [{ ...item, status: 'requested', downloadable: false }, 'Đang chuẩn bị'],
    [{ ...item, status: 'processing', downloadable: false }, 'Đang chuẩn bị'],
    [{ ...item }, 'Sẵn sàng'],
    [{ ...item, outputExpiresAt: '2026-12-08T07:30:00.000Z' }, 'Sẵn sàng · tải trước 14:30 8/12/26'],
    [{ ...item, downloadable: false }, 'Đã hết hạn'],
    [{ ...item, status: 'failed', downloadable: false }, 'Không tạo được'],
  ])('%j reads %s', (given, text) => {
    expect(exportState(given)).toBe(text);
  });
});

describe('failures', () => {
  it.each([
    [new ApiError(429, 'TOO_MANY_REQUESTS'), 'Bạn đổi lựa chọn quá nhanh. Thử lại sau một phút.'],
    [new ApiError(503, null), 'Chưa lưu được lựa chọn. Thử lại sau ít phút.'],
    [new NetworkError(), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
    // The session screen takes over: no sentence beside the switch (web sends the learner to sign-in).
    [new ApiError(401, 'UNAUTHORIZED'), null],
  ])('a consent write that fails with %p says %p', (error, text) => {
    expect(switchError(error)).toBe(text);
  });

  it.each([
    [new ApiError(429, 'EXPORT_RATE_LIMITED'), 'Bạn đã yêu cầu xuất dữ liệu trong 24 giờ qua. Hãy tải tệp đã có trên bản web hoặc thử lại sau.'],
    [new ApiError(429, 'TOO_MANY_REQUESTS'), 'Chưa gửi được yêu cầu. Thử lại sau ít phút.'],
    [new ApiError(404, 'NOT_FOUND'), 'Chưa gửi được yêu cầu. Thử lại sau ít phút.'],
    [new NetworkError(), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
  ])('an export request that fails with %p says %p', (error, text) => {
    expect(exportError(error)).toBe(text);
  });

  it.each([
    [new ApiError(400, 'INVALID_PASSWORD'), 'Mật khẩu không đúng.'],
    [new ApiError(409, 'LAST_ADMIN_REQUIRED'), 'Bạn là quản trị viên cuối cùng nên chưa thể xoá tài khoản. Hãy chỉ định thêm một quản trị viên khác trước.'],
    [new ApiError(429, 'TOO_MANY_REQUESTS'), 'Bạn đã thử quá nhiều lần. Thử lại sau 15 phút.'],
    [new ApiError(500, null), 'Chưa gửi được yêu cầu xoá. Thử lại sau ít phút.'],
    [new NetworkError(), 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.'],
  ])('a deletion that fails with %p says %p', (error, text) => {
    expect(deletionError(error)).toBe(text);
  });
});

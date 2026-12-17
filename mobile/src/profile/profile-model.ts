/**
 * Hồ sơ (M7.7c Pha G): every sentence is the web's, copied as written, except the four marked Q400
 * (the app has no "Tải về" button and no page to reload). PAGE = frontend `learn/profile/page.tsx`,
 * SW = `optional-consent-switches.tsx`, PRP = `privacy-rights-panel.tsx`, LOB = `learner-logout-button.tsx`.
 */
import type { DataExportItem, OptionalConsentType } from '../api/privacy-contract';
import { STATE_TEXT } from '../learn/load-text';
import { ApiError, NetworkError } from '../auth/session';

export const PROFILE = {
  title: 'Hồ sơ', // PAGE:96
  name: 'Tên', // PAGE:105
  nameFailed: 'Không tải được tên hiển thị.', // PAGE:108
  noName: 'Chưa có tên hiển thị', // PAGE:109
  email: 'Email', // PAGE:113
  signOut: 'Đăng xuất', // LOB:50
  signingOut: 'Đang đăng xuất…', // LOB:50
  privacyTitle: 'Quyền riêng tư & dữ liệu', // PAGE:126
  savedWords: 'Sổ từ', // Q481, not the web's
  savedWordsHelper: 'Các từ bạn đã lưu để ôn', // Q481, not the web's
} as const;

/** Q361 (PO 26/11), SW:18-34. Order is the web's; `pronunciation` is M7.2, its copy a draft for the PO. */
export const CONSENT_SWITCHES: readonly { type: OptionalConsentType; name: string; hint: string }[] = [
  {
    type: 'analytics',
    name: 'Phân tích sản phẩm',
    hint: 'Cho phép ghi lại các thao tác trong ứng dụng (ẩn danh hoá) để chúng tôi cải thiện bài học. Tắt bất cứ lúc nào.',
  },
  { type: 'marketing', name: 'Tin tức và ưu đãi', hint: 'Nhận tin về tính năng mới và ưu đãi qua email' },
  {
    type: 'pronunciation',
    name: 'Chấm phát âm bằng bản ghi',
    hint: 'Gửi bản ghi tới máy chủ để chấm thanh điệu, không lưu bản ghi và kết quả. Tắt thì máy chủ không nhận bản ghi của bạn nữa.',
  },
];

// SW:36-41; `unavailable` is Q400, not the web's.
const SWITCH_COPY = {
  failed: 'Chưa lưu được lựa chọn. Thử lại sau ít phút.',
  limited: 'Bạn đổi lựa chọn quá nhanh. Thử lại sau một phút.',
  unavailable: 'Chưa tải được lựa chọn của bạn. Thử lại sau ít phút.',
} as const;
export const SWITCHES_UNAVAILABLE = SWITCH_COPY.unavailable;

/** Rows of Hồ sơ and the app bar of the two legal screens (`legal-screen.tsx`). */
export const LEGAL = {
  privacy: { row: 'Quyền riêng tư', helper: 'Xem chính sách bảo mật', bar: 'Bảo mật' }, // PAGE:135-136
  terms: { row: 'Điều khoản sử dụng', helper: 'Xem điều khoản sử dụng', bar: 'Điều khoản' }, // PAGE:147-148
  back: 'Quay lại', // learner-back-button.tsx:9
} as const;

export const RIGHTS = {
  exportRow: 'Xuất dữ liệu', // PRP:261
  exportHelper: 'Tải về dữ liệu cá nhân dạng JSON', // PRP:262
  exportTitle: 'Yêu cầu xuất dữ liệu', // PRP:319
  exportBody:
    'Chúng tôi sẽ chuẩn bị một tệp JSON gồm hồ sơ, tiến độ học, lịch sử thi thử và cài đặt của bạn. Khi tệp sẵn sàng, bạn tải về trên bản web trong 24 giờ.', // Q400, not the web's
  cancel: 'Huỷ', // PRP:331, 404
  exportConfirm: 'Gửi yêu cầu', // PRP:339
  deleteRow: 'Xoá tài khoản', // PRP:303; also the dialog's button, PRP:411
  deleteHelper: 'Xoá vĩnh viễn tài khoản và dữ liệu học', // PRP:304
  deleteTitle: 'Xoá tài khoản?', // PRP:359
  deleteBody:
    'Tài khoản của bạn sẽ được lên lịch xoá sau 7 ngày. Sau thời điểm đó, hồ sơ và tiến độ học sẽ bị xoá vĩnh viễn. Bạn có thể huỷ bằng cách đăng nhập lại trong 7 ngày.', // PRP:361-363
  passwordLabel: 'Nhập mật khẩu hiện tại để xác nhận', // PRP:367
  // PRP:26-38; `exportRequested` and `exportLimited` are Q400, not the web's.
  exportRequested: 'Đã gửi yêu cầu. Khi tệp sẵn sàng, bạn tải về trên bản web.',
  exportLimited: 'Bạn đã yêu cầu xuất dữ liệu trong 24 giờ qua. Hãy tải tệp đã có trên bản web hoặc thử lại sau.',
  exportFailed: 'Chưa gửi được yêu cầu. Thử lại sau ít phút.',
  listFailed: STATE_TEXT.error,
  network: STATE_TEXT.offline,
  passwordMissing: 'Nhập mật khẩu hiện tại để xác nhận.',
  passwordWrong: 'Mật khẩu không đúng.',
  deleteLimited: 'Bạn đã thử quá nhiều lần. Thử lại sau 15 phút.',
  deleteFailed: 'Chưa gửi được yêu cầu xoá. Thử lại sau ít phút.',
  lastAdmin: 'Bạn là quản trị viên cuối cùng nên chưa thể xoá tài khoản. Hãy chỉ định thêm một quản trị viên khác trước.',
} as const;

const VIETNAM = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  day: 'numeric',
  month: 'numeric',
  year: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/**
 * PRP:41-50 writes `vi-VN` short date + short time ("14:30 8/12/26"). Built from parts so that
 * Hermes gives the same text as the browser.
 */
export function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = VIETNAM.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? '';
  // `Number`: en-GB pads the day and month whatever is asked; the web writes them bare.
  return `${part('hour')}:${part('minute')} ${Number(part('day'))}/${Number(part('month'))}/${part('year')}`;
}

/** PRP:53-61. */
export function exportState(item: DataExportItem): string {
  if (item.status === 'completed') {
    return item.downloadable ? `Sẵn sàng${item.outputExpiresAt ? ` · tải trước ${when(item.outputExpiresAt)}` : ''}` : 'Đã hết hạn';
  }
  return item.status === 'failed' ? 'Không tạo được' : 'Đang chuẩn bị';
}

export const exportTitle = (item: DataExportItem) => `Yêu cầu ${when(item.createdAt)}`; // PRP:273

const status = (error: unknown) => (error instanceof ApiError ? error.status : null);
const code = (error: unknown) => (error instanceof ApiError ? error.code : null);

/** SW:78-93. `null` on 401: the session screen takes over, as the web goes to sign-in without a sentence. */
export function switchError(error: unknown): string | null {
  if (error instanceof NetworkError) return RIGHTS.network;
  if (status(error) === 401) return null;
  return status(error) === 429 ? SWITCH_COPY.limited : SWITCH_COPY.failed;
}

/** PRP:186-196. */
export function exportError(error: unknown): string {
  if (error instanceof NetworkError) return RIGHTS.network;
  return status(error) === 429 && code(error) === 'EXPORT_RATE_LIMITED' ? RIGHTS.exportLimited : RIGHTS.exportFailed;
}

/** PRP:222-233, in the web's order. */
export function deletionError(error: unknown): string {
  if (error instanceof NetworkError) return RIGHTS.network;
  if (code(error) === 'INVALID_PASSWORD') return RIGHTS.passwordWrong;
  if (code(error) === 'LAST_ADMIN_REQUIRED') return RIGHTS.lastAdmin;
  return status(error) === 429 ? RIGHTS.deleteLimited : RIGHTS.deleteFailed;
}

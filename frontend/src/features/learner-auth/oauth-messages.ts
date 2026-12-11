/**
 * M2.1e: sentences for `?oauth=<code>` on the sign-in/sign-up pages (Q449–Q451).
 * New copy, awaiting PO review. No Zod here: client components import it.
 */
export const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  OAUTH_ACCOUNT_NOT_FOUND:
    'Tài khoản Google/Facebook này chưa có trên Hán Lộ. Hãy tạo tài khoản trước.',
  OAUTH_EMAIL_IN_USE: 'Email này đã có tài khoản. Hãy đăng nhập bằng mật khẩu.',
  OAUTH_EMAIL_REQUIRED:
    'Facebook chưa cho Hán Lộ xem email của bạn. Hãy cho phép xem email, hoặc đăng ký bằng email.',
  OAUTH_PROVIDER_DENIED: 'Bạn đã huỷ đăng nhập.',
  OAUTH_ACCOUNT_NOT_ALLOWED:
    'Tài khoản này không đăng nhập được bằng Google hoặc Facebook.',
  ACCOUNT_INACTIVE: 'Tài khoản này không còn hoạt động.',
  ACCOUNT_LOCKED: 'Tài khoản đang tạm khoá. Vui lòng thử lại sau.',
  LEGAL_DOCUMENT_MISMATCH:
    'Điều khoản vừa được cập nhật. Hãy tải lại trang và đồng ý lại.',
  LEGAL_CONSENT_REQUIRED:
    'Điều khoản vừa được cập nhật. Hãy tải lại trang và đồng ý lại.',
};

export const OAUTH_GENERIC_ERROR =
  'Đăng nhập không thành công. Vui lòng thử lại.';

export const OAUTH_START_FAILED =
  'Không mở được trang đăng nhập. Vui lòng thử lại.';

export const OAUTH_CONSENT_FIRST =
  'Hãy đánh dấu đồng ý Điều khoản và Chính sách trước.';

export function oauthErrorMessage(code: string | undefined): string | null {
  if (!code) return null;
  return OAUTH_ERROR_MESSAGES[code] ?? OAUTH_GENERIC_ERROR;
}

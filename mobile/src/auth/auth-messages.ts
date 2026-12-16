/**
 * Vietnamese copy for auth errors, same wording as the web learner screens
 * (frontend/src/features/learner-auth/learner-auth-messages.ts); not imported from
 * the web app (Pha A keeps `mobile/` standalone, Q368).
 */
import { STATE_TEXT } from '../learn/load-text';
import { ApiError, NetworkError } from './session';

export const AUTH_MESSAGES = {
  invalidCredentials: 'Email hoặc mật khẩu không đúng.',
  accountLocked: 'Tài khoản tạm khoá do đăng nhập sai nhiều lần. Vui lòng thử lại sau.',
  emailTaken: 'Email này đã được đăng ký.',
  weakPassword: 'Mật khẩu quá dễ đoán. Hãy chọn mật khẩu khác.',
  legalDocumentsOutdated:
    'Điều khoản hoặc chính sách bảo mật vừa được cập nhật. Mở lại màn đăng ký để xem bản mới.',
  consentRequired:
    'Bạn cần đồng ý với Điều khoản và Chính sách bảo mật mới để tiếp tục. Màn đồng ý sẽ có trong bản cập nhật tới.',
  rateLimited: 'Bạn thao tác quá nhanh. Đợi một lát rồi thử lại.',
  generic: 'Không thực hiện được lúc này. Vui lòng thử lại.',
  network: STATE_TEXT.offline,
  invalidEmail: 'Vui lòng nhập email hợp lệ.',
  shortPassword: 'Mật khẩu cần ít nhất 6 ký tự.',
  shortNewPassword: 'Mật khẩu cần ít nhất 8 ký tự.',
  acceptLegal: 'Vui lòng đồng ý với Điều khoản sử dụng và Chính sách bảo mật.',
} as const;

function common(error: unknown): string {
  if (error instanceof NetworkError) return AUTH_MESSAGES.network;
  if (error instanceof ApiError && error.status === 429) return AUTH_MESSAGES.rateLimited;
  return AUTH_MESSAGES.generic;
}

export function loginErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return AUTH_MESSAGES.invalidCredentials;
    if (error.status === 403) return AUTH_MESSAGES.accountLocked;
  }
  return common(error);
}

export function registerErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 409) return AUTH_MESSAGES.emailTaken;
    if (error.code === 'LEGAL_CONSENT_REQUIRED' || error.code === 'LEGAL_DOCUMENT_MISMATCH') {
      return AUTH_MESSAGES.legalDocumentsOutdated;
    }
    if (error.status === 400 && error.serverMessage === 'Password is too weak.') {
      return AUTH_MESSAGES.weakPassword;
    }
  }
  return common(error);
}

/** Authenticated requests after sign-in (M7.7a placeholder screen). */
export function requestErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'CONSENT_REQUIRED') {
    return AUTH_MESSAGES.consentRequired;
  }
  return common(error);
}

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;
export const isValidEmail = (email: string) => EMAIL_PATTERN.test(email.trim());

import * as ExpoLinking from 'expo-linking';
import { Linking } from 'react-native';

import type { AcceptedDocument } from '../api/auth-contract';
import { ApiError, type AuthSession, type OAuthProvider } from './session';

/** M2.1e copy, same sentences as the web (awaiting PO review). */
export const OAUTH_COMING_SOON = 'Tính năng sắp ra mắt.';
export const OAUTH_CONSENT_FIRST = 'Hãy đánh dấu đồng ý Điều khoản và Chính sách trước.';
export const OAUTH_START_FAILED = 'Không mở được trang đăng nhập. Vui lòng thử lại.';
export const OAUTH_EXCHANGE_FAILED = 'Đăng nhập không thành công. Vui lòng thử lại.';

/** `hanlo://auth/oauth?error=<code>` from the server's failure page; same sentences as the web. */
const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  OAUTH_ACCOUNT_NOT_FOUND: 'Tài khoản Google/Facebook này chưa có trên Hán Lộ. Hãy tạo tài khoản trước.',
  OAUTH_EMAIL_IN_USE: 'Email này đã có tài khoản. Hãy đăng nhập bằng mật khẩu.',
  OAUTH_EMAIL_REQUIRED:
    'Facebook chưa cho Hán Lộ xem email của bạn. Hãy cho phép xem email, hoặc đăng ký bằng email.',
  OAUTH_PROVIDER_DENIED: 'Bạn đã huỷ đăng nhập.',
  OAUTH_ACCOUNT_NOT_ALLOWED: 'Tài khoản này không đăng nhập được bằng Google hoặc Facebook.',
  ACCOUNT_INACTIVE: 'Tài khoản này không còn hoạt động.',
  ACCOUNT_LOCKED: 'Tài khoản đang tạm khoá. Vui lòng thử lại sau.',
};

export function oauthErrorMessage(code: string | undefined): string {
  return (code && OAUTH_ERROR_MESSAGES[code]) || OAUTH_EXCHANGE_FAILED;
}

/** Deep link the server sends the browser back to (`hanlo://auth/oauth`, or Expo Go's URL in dev). */
export function oauthReturnUrl(): string {
  return ExpoLinking.createURL('auth/oauth');
}

/**
 * Q452: opens the system browser on the provider page (no SDK, no WebView).
 * Returns a sentence to show, or null when the browser opened. Sign-up needs
 * the consent checkbox first (Q451).
 */
export async function startOAuth(
  session: AuthSession,
  provider: OAuthProvider,
  options: {
    intent: 'signin' | 'signup';
    consented?: boolean;
    acceptedDocuments?: AcceptedDocument[];
    openUrl?: (url: string) => Promise<unknown>;
  },
): Promise<string | null> {
  if (!session.beginOAuth) return OAUTH_COMING_SOON;
  if (options.intent === 'signup' && !options.consented) return OAUTH_CONSENT_FIRST;
  try {
    const url = await session.beginOAuth({
      provider,
      intent: options.intent,
      returnUrl: oauthReturnUrl(),
      acceptedDocuments: options.acceptedDocuments,
    });
    await (options.openUrl ?? ((target: string) => Linking.openURL(target)))(url);
    return null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return OAUTH_COMING_SOON;
    return OAUTH_START_FAILED;
  }
}

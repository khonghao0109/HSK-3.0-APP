import { ApiError, NetworkError, normalizeEmail } from '../auth/session';
import type { PasswordResetRequestBody } from './auth-contract';
import { fetchWithTimeout } from './timeout';

/** Public `POST /auth/password-reset/request`: 204 without a body, whether or not the account exists. */
export async function requestPasswordReset(baseUrl: string, email: string): Promise<void> {
  const body: PasswordResetRequestBody = { email: normalizeEmail(email) };
  const response = await fetchWithTimeout(fetch, `${baseUrl}/api/v1/auth/password-reset/request`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new NetworkError();
  });
  if (response.status !== 204) throw new ApiError(response.status, null);
}

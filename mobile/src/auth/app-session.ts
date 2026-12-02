import { getApiBaseUrl } from '../config';
import { secureTokenStorage } from './secure-token-storage';
import { createAuthSession, type AuthSession } from './session';

let appSession: AuthSession | null = null;

/** The one session of the running app; throws at start-up when the API URL breaks R19. */
export function getAppSession(): AuthSession {
  appSession ??= createAuthSession({
    baseUrl: getApiBaseUrl(),
    fetchFn: (input, init) => fetch(input, init),
    storage: secureTokenStorage,
  });
  return appSession;
}

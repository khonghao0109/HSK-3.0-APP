import { router } from 'expo-router';

import { createConsentGate, type ConsentGate } from './consent-gate';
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

let appConsentGate: ConsentGate | null = null;

/** App-wide gate so every screen's 403 CONSENT_REQUIRED leads to one consent screen at most. */
export function getConsentGate(): ConsentGate {
  appConsentGate ??= createConsentGate(() => router.push('/consent'));
  return appConsentGate;
}

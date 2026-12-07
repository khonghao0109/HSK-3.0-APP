import { fetch as expoFetch } from 'expo/fetch';
import { router } from 'expo-router';

import { isConsentRequired } from '../api/client';

import { createConsentGate, type ConsentGate } from './consent-gate';
import { getApiBaseUrl } from '../config';
import { secureTokenStorage } from './secure-token-storage';
import { createAuthSession, type AuthSession } from './session';

let appSession: AuthSession | null = null;

/** The one session of the running app; throws at start-up when the API URL breaks R19. */
export function getAppSession(): AuthSession {
  appSession ??= createAuthSession({
    baseUrl: getApiBaseUrl(),
    // expo/fetch by name (Expo's runtime also installs it as the global one): the AI chat reads its answer while it arrives.
    fetchFn: (input, init) => expoFetch(input, init),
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

/** A write refused for a missing consent opens the consent screen; the learner then retries. */
export function askConsentIfRequired(error: unknown) {
  if (isConsentRequired(error)) getConsentGate().onConsentRequired();
}

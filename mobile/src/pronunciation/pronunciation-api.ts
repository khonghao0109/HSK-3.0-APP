/** Sends one take to have its tones checked (api.md A.17); the server keeps neither the take nor the result (Q528). */
import { File } from 'expo-file-system';

import { requestJson } from '../api/client';
import { parseOptionalConsent } from '../api/privacy-contract';
import { parsePronunciationAssessment } from '../api/pronunciation-contract';
import type { AuthSession } from '../auth/session';

const PATH = '/pronunciation/assessments';
type Requester = Pick<AuthSession, 'request'>;
/** The phone's FormData also takes a file as a plain object, which the web's type leaves out. */
type PhoneForm = { append(name: string, value: string | { uri: string; name: string; type: string; bytes: () => Promise<Uint8Array> }): void };

export function assessPronunciation(session: Requester, wordId: number, uri: string, signal?: AbortSignal) {
  const body = new FormData();
  const form: PhoneForm = body;
  form.append('wordId', String(wordId));
  // `bytes`: expo/fetch, the session's fetch, refuses React Native's bare `{ uri }` part. Read anew for the retry after a 401.
  form.append('audio', { uri, name: 'take.m4a', type: 'audio/mp4', bytes: () => new File(uri).bytes() });
  // No Content-Type: fetch writes it with the form's boundary. `requestJson` only reads the answer here.
  const request = () => session.request(PATH, { method: 'POST', body, signal });
  return requestJson({ request }, PATH, parsePronunciationAssessment);
}

/** Never given up when the screen closes: a withdrawal must reach the server. */
export const savePronunciationConsent = (session: Requester, granted: boolean) =>
  requestJson(session, '/users/me/consents/optional/pronunciation', parseOptionalConsent, { method: 'PUT', body: { granted } });

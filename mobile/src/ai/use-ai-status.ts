import { useResource } from '../learn/use-resource';
import { readStatus } from './ai-api';

/**
 * `GET /ai/status` (chat-spec §1.3). `ai` is the status only while the last read succeeded: a read
 * that fails hides everything about AI, it never leaves an older answer on screen. Not through the
 * consent gate for that reason: a 403 CONSENT_REQUIRED is a failed read like any other, and the
 * screen's own reads open the consent screen.
 */
export function useAiStatus() {
  const { data, status, retry } = useResource(readStatus, { consentGate: false });
  return { ai: status === 'ready' ? data : null, loading: status === 'loading', failed: status === 'offline' ? ('offline' as const) : ('error' as const), reload: retry };
}

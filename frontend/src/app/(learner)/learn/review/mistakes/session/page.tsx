import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { readAiAvailable } from '@/features/learner-ai/ai-status-server';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { loadMistakeSession } from '@/features/learner-mistakes/mistakes-session-loader';
import type { SessionItem } from '@/features/learner-mistakes/mistakes-session-model';
import {
  MistakesSession,
  MistakesSessionError,
} from '@/features/learner-mistakes/mistakes-session';
import { parseSessionParams } from '@/features/learner-mistakes/mistakes-values';
import { isAuthFailure } from '@/lib/api/api-error';
import { redirectIfConsentRequired } from '@/lib/api/learner-session-failure';
import { statusFromError } from '@/features/auth/session-route-handlers';

import '@/features/learner-mistakes/learner-mistakes.css';

export const metadata: Metadata = {
  title: 'Ôn câu sai',
};

/**
 * Ôn câu sai (M3.6 Pha 2b): the queue and each public exercise are read on
 * the server; answers go through the exercise-attempt BFF.
 */
export default async function MistakesSessionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');
  const params = parseSessionParams(await searchParams);

  let items: SessionItem[];
  try {
    items = await loadMistakeSession(session.token, params);
  } catch (error: unknown) {
    redirectIfConsentRequired(error, '/learn/review/mistakes');
    if (isAuthFailure(error)) redirect('/sign-in');
    return <MistakesSessionError status={statusFromError(error)} />;
  }
  return <MistakesSession items={items} askAi={await readAiAvailable()} />;
}

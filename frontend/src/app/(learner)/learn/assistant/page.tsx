import { notFound, redirect } from 'next/navigation';

import { readAiAvailable } from '@/features/learner-ai/ai-status-server';
import { AssistantPanel } from '@/features/learner-ai/assistant-panel';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';

export default async function AssistantPage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');
  if (!(await readAiAvailable())) notFound();
  return <AssistantPanel conversationId={null} />;
}

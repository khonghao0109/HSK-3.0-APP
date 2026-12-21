import { redirect } from 'next/navigation';

import { readAiStatus } from '@/features/learner-ai/ai-status-server';
import { AssistantLocked } from '@/features/learner-ai/assistant-locked';
import { AssistantPanel } from '@/features/learner-ai/assistant-panel';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';

export default async function AssistantPage() {
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');
  const status = await readAiStatus();
  // Q560: an unread status is an error (Thử lại in learn/error.tsx), not a 404.
  if (!status) throw new Error('AI status unavailable');
  if (!status.available) return <AssistantLocked />;
  return <AssistantPanel conversationId={null} />;
}

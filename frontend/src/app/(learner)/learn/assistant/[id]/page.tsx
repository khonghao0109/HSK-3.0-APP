import { notFound, redirect } from 'next/navigation';

import { readAiAvailable } from '@/features/learner-ai/ai-status-server';
import { AssistantPanel } from '@/features/learner-ai/assistant-panel';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';

export default async function AssistantConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (id !== 'new' && !/^[1-9]\d{0,8}$/u.test(id)) notFound();
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');
  if (!(await readAiAvailable())) notFound();
  return <AssistantPanel conversationId={id === 'new' ? id : Number(id)} />;
}

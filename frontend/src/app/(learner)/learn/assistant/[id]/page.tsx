import { notFound, redirect } from 'next/navigation';

import { parseAsk } from '@/features/learner-ai/ai-ask';
import { readAiStatus } from '@/features/learner-ai/ai-status-server';
import { AssistantPanel } from '@/features/learner-ai/assistant-panel';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';

export default async function AssistantConversationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (id !== 'new' && !/^[1-9]\d{0,8}$/u.test(id)) notFound();
  // "Hỏi AI" opens only a new chat; a prop, since replaceState drops the query.
  const ask = id === 'new' ? parseAsk(await searchParams) : undefined;
  if (ask === null) notFound();
  const session = await getServerLearnerSession();
  if (session.state !== 'learner' || !session.token) redirect('/sign-in');
  // Q560: without AI access every chat address shows the locked page.
  const status = await readAiStatus();
  if (!status) throw new Error('AI status unavailable');
  if (!status.available) redirect('/learn/assistant');
  return (
    <AssistantPanel conversationId={id === 'new' ? id : Number(id)} ask={ask} />
  );
}

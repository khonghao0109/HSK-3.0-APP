import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { loadAiRuntime } from '@/features/admin-ai/admin-ai-service';
import type { AiRuntime } from '@/features/admin-ai/admin-ai-values';
import { AiKillSwitch } from '@/features/admin-ai/ai-kill-switch';
import { getServerAdminSession } from '@/features/auth/server-session';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { BackendRequestError } from '@/lib/api/api-error';

// Dialog and live-region classes (uo-*) are shared with the users screen.
import '../admin-users.css';
import '../admin-ai.css';

export const metadata: Metadata = { title: 'AI Ops' };

export default async function AdminAiPage() {
  const session = await getServerAdminSession();
  if (session.state === 'unauthenticated' || !session.token)
    redirectToSessionLogin();
  if (session.state === 'forbidden') redirect('/forbidden');

  let runtime: AiRuntime | null = null;
  try {
    runtime = await loadAiRuntime(session.token);
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // The layout's role check can be stale on client navigation (users page).
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    // Any other failure: the component shows the read error, never a guess.
  }

  return (
    <div className="adm-page-stack">
      <header className="adm-page-head">
        <div>
          <h1>AI Ops</h1>
          <p>Bật hoặc tắt trợ lý AI cho toàn bộ người học.</p>
        </div>
      </header>
      <AiKillSwitch initial={runtime} />
    </div>
  );
}

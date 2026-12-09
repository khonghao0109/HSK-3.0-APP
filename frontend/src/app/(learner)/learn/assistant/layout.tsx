import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { readAiAvailable } from '@/features/learner-ai/ai-status-server';
import { AI_TEXT } from '@/features/learner-ai/ai-values';
import { AssistantList } from '@/features/learner-ai/assistant-list';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';

import './assistant.css';

// chat-spec §1.3: when the chat is off nothing here may mention it.
export async function generateMetadata(): Promise<Metadata> {
  return (await readAiAvailable()) ? { title: AI_TEXT.title } : {};
}

/** M7.4d2 A2 (web/assistant.html, Q411): page head, list and the chat panel. */
export default async function AssistantLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await readAiAvailable())) return children;
  return (
    <>
      <LearnerWebTopbar />
      <main className="ast">
        <div className="ast-pagehead">
          <h1 className="ast-h1">{AI_TEXT.title}</h1>
          <p className="ast-lead">{AI_TEXT.lead}</p>
        </div>
        <div className="ast-grid">
          <AssistantList />
          {children}
        </div>
      </main>
    </>
  );
}

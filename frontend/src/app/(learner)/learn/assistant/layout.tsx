import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { readAiAvailable } from '@/features/learner-ai/ai-status-server';
import { AI_TEXT } from '@/features/learner-ai/ai-values';
import { AssistantList } from '@/features/learner-ai/assistant-list';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';

import './assistant.css';

export const metadata: Metadata = { title: AI_TEXT.title };

/** M7.4d2 A2 (web/assistant.html, Q411): page head, list and the chat panel. */
export default async function AssistantLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Q560: without AI access the page is locked (no list, no chat).
  if (!(await readAiAvailable()))
    return (
      <>
        <LearnerWebTopbar />
        <main className="ast ast--locked">
          <div className="ast-pagehead">
            <h1 className="ast-h1">
              {AI_TEXT.title}{' '}
              <span className="ast-tag ast-beta">{AI_TEXT.beta}</span>
            </h1>
            <p className="ast-lead">{AI_TEXT.lead}</p>
          </div>
          {children}
        </main>
      </>
    );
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

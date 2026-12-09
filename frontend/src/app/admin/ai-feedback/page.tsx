import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { AiFeedbackList } from '@/features/admin-ai/ai-feedback-list';
import { getServerAdminSession } from '@/features/auth/server-session';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';

import '../admin-ai-feedback.css';

export const metadata: Metadata = { title: 'Phản hồi AI' };

export default async function AdminAiFeedbackPage() {
  const session = await getServerAdminSession();
  if (session.state === 'unauthenticated') redirectToSessionLogin();
  if (session.state === 'forbidden') redirect('/forbidden');

  return (
    <div className="adm-page-stack">
      <header className="adm-page-head">
        <div>
          <h1>Phản hồi AI</h1>
          <p>
            Các câu hỏi và câu trả lời của trợ lý AI được người học đánh giá.
            Không hiển thị người gửi.
          </p>
        </div>
      </header>
      <AiFeedbackList />
    </div>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { loadAdminLevels } from '@/features/content/content-service';
import { WordForm } from '@/features/content/word-form';
import { BackendRequestError } from '@/lib/api/api-error';

import '../../admin-content-editor.css';
import '../../admin-stories.css';
import '../../admin-words.css';

export const metadata: Metadata = { title: 'Thêm từ' };

export default async function NewWordPage() {
  let levels;
  try {
    levels = await loadAdminLevels();
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    // Layouts do not re-render on client navigation, so the admin layout's
    // role check can be stale; the backend's per-request 403 is authoritative.
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    throw error;
  }
  return (
    <div className="adm-page-stack">
      <nav className="adm-breadcrumb" aria-label="Đường dẫn">
        <Link href="/admin/words">Từ vựng</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Thêm từ</span>
      </nav>
      <header className="adm-page-head">
        <div>
          <h1>Thêm từ</h1>
        </div>
      </header>
      <WordForm
        mode="create"
        levels={levels.map(({ id, code }) => ({ id, code }))}
      />
    </div>
  );
}

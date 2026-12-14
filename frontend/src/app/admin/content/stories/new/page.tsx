import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import {
  loadAdminLevels,
  loadLessonOptions,
} from '@/features/content/content-service';
import { StoryForm } from '@/features/content/story-form';
import { BackendRequestError } from '@/lib/api/api-error';

import '../../../admin-content-editor.css';
import '../../../admin-stories.css';

export const metadata: Metadata = { title: 'Tạo truyện' };

export default async function NewStoryPage() {
  let levels;
  let lessons;
  try {
    levels = await loadAdminLevels();
    lessons = await loadLessonOptions(levels.map((level) => level.id));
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
        <Link href="/admin/content">Nội dung</Link>
        <span aria-hidden="true">/</span>
        <Link href="/admin/content?type=story">Truyện</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Tạo truyện</span>
      </nav>
      <header className="adm-page-head">
        <div>
          <h1>Tạo truyện</h1>
        </div>
      </header>
      <StoryForm
        mode="create"
        levels={levels.map(({ id, code }) => ({ id, code }))}
        lessons={lessons}
      />
    </div>
  );
}

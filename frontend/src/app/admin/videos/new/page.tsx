import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { VideoCreateForm } from '@/features/admin-videos/video-metadata-form';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { loadLevels } from '@/features/content/content-service';
import { BackendRequestError } from '@/lib/api/api-error';

import '../../admin-videos.css';

export const metadata: Metadata = { title: 'Thêm video' };

export default async function NewVideoPage() {
  let levels;
  try {
    levels = await loadLevels();
  } catch (error) {
    if (error instanceof BackendRequestError && error.status === 401)
      redirectToSessionLogin();
    if (error instanceof BackendRequestError && error.status === 403)
      redirect('/forbidden');
    throw error;
  }
  return (
    <div className="adm-page-stack">
      <nav className="adm-breadcrumb" aria-label="Đường dẫn">
        <Link href="/admin/videos">Video</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Thêm video</span>
      </nav>
      <header className="adm-page-head">
        <div>
          <h1>Thêm video</h1>
          <p>
            Nhập thông tin video YouTube; phụ đề và tách từ làm ở bước soạn sau
            khi tạo.
          </p>
        </div>
      </header>
      <section className="adm-card adm-panel" aria-labelledby="video-new-title">
        <div className="adm-panel__head">
          <h2 className="adm-panel__title" id="video-new-title">
            Thông tin video
          </h2>
        </div>
        <VideoCreateForm levels={levels} />
      </section>
    </div>
  );
}

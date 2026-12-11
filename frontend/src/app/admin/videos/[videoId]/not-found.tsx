import Link from 'next/link';

import { AdminIcon } from '@/features/admin-shell/admin-icon';

export default function VideoNotFound() {
  return (
    <div className="adm-card">
      <div className="adm-empty adm-empty--stack">
        <AdminIcon name="file-question" />
        <h1>Không tìm thấy video</h1>
        <p>Video không tồn tại hoặc không còn truy cập được.</p>
        <Link className="adm-btn adm-btn--primary" href="/admin/videos">
          Về trang Video
        </Link>
      </div>
    </div>
  );
}

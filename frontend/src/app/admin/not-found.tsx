import Link from 'next/link';

import { AdminIcon } from '@/features/admin-shell/admin-icon';

/** Q438: an unknown /admin URL, with the Q414 sentences, inside the console. */
export default function AdminNotFound() {
  return (
    <div className="adm-card adm-state-card">
      <span className="adm-state-card__mark" aria-hidden="true">
        <AdminIcon name="file-question" />
      </span>
      <h1>Không tìm thấy trang</h1>
      <p>Trang bạn mở không tồn tại hoặc đã bị gỡ.</p>
      <div className="adm-state-card__actions">
        <Link className="adm-btn adm-btn--primary" href="/admin">
          Về trang Tổng quan
        </Link>
      </div>
    </div>
  );
}

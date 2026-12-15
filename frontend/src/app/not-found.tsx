import Link from 'next/link';

/**
 * Q438: fallback only. Unmatched URLs reach (learner)/[...missing] and
 * admin/[...missing]; this one is part of every route, so it must not pull the
 * learner stylesheet and icon sprite into the admin pages.
 */
export default function RootNotFound() {
  return (
    <main className="state-page">
      <div className="state-card">
        <p className="state-card__brand">Hán Lộ</p>
        <h1>Không tìm thấy trang</h1>
        <p>Trang bạn mở không tồn tại hoặc đã bị gỡ.</p>
        <Link className="state-card__cta" href="/learn">
          Về Trang chủ
        </Link>
      </div>
    </main>
  );
}

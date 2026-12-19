import Link from 'next/link';

import { LearnerBrand } from '@/features/learner-shell/learner-brand';

/**
 * Phần tĩnh quanh form auth. `LearnerAuthNav` và `LearnerAuthArtTall` là khung
 * web cũ (M2.10c, Q81), chỉ còn `/reminders/off` dùng; năm trang đăng nhập dùng
 * `LearnerAuthFrame` (Q546) với các phần còn lại.
 */

/** Nav ngang của mẫu `web/sign-*.html` (`.w-pubnav.wa-nav`). */
export function LearnerAuthNav() {
  return (
    <header className="w-pubnav wa-nav w-only">
      <LearnerBrand href="/" />
      <Link className="wa-home" href="/">
        <svg className="icon" aria-hidden="true">
          <use href="#i-arrow-left" />
        </svg>
        Về trang chủ
      </Link>
    </header>
  );
}

/** Link "Quay lại đăng nhập" trên đầu thẻ form của forgot và reset. */
export function LearnerAuthBackLink() {
  return (
    <Link className="wa-back" href="/sign-in">
      <svg className="icon" aria-hidden="true">
        <use href="#i-arrow-left" />
      </svg>
      Quay lại đăng nhập
    </Link>
  );
}

/**
 * Dòng `.wa-switch` của mẫu web: sign-in trỏ sang /sign-up và ngược lại. Bản
 * mobile cố ý không có link này (test "does not contain previous account link
 * text" của M2.1c), nên nó `.w-only` và chỉ được truyền vào form ở bản web qua
 * slot `switchLink`.
 */
export function LearnerAuthSwitch({
  target,
}: {
  target: 'sign-in' | 'sign-up';
}) {
  const toSignUp = target === 'sign-up';
  return (
    <p className="wa-switch w-only">
      {toSignUp ? 'Chưa có tài khoản? ' : 'Đã có tài khoản? '}
      <Link href={toSignUp ? '/sign-up' : '/sign-in'}>
        {toSignUp ? 'Tạo tài khoản' : 'Đăng nhập'}
      </Link>
    </p>
  );
}

/** Ba gạch đầu dòng của art cao (mẫu `.wa-points`). */
const AUTH_POINTS = [
  'Bài học ngắn, học mỗi ngày',
  'Từ vựng có pinyin, nghĩa và phát âm',
  'Theo dõi tiến độ theo từng cấp',
];

/** Câu giá trị và 3 gạch đầu dòng, dùng ở `LearnerAuthFrame` và art dưới đây. */
export function LearnerAuthValue() {
  return (
    <>
      <h2>Học tiếng Trung theo lộ trình HSK 3.0</h2>
      <ul className="wa-points">
        {AUTH_POINTS.map((point) => (
          <li key={point}>
            <svg className="icon" aria-hidden="true">
              <use href="#i-check-circle-line" />
            </svg>
            {point}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Art cao `wa-art--tall` của `/reminders/off` (năm trang Q546 dùng khung mới). */
export function LearnerAuthArtTall() {
  return (
    <aside className="w-auth__art wa-art wa-art--tall w-only">
      <figure>
        <img
          src="/images/learner/welcome-illustration.svg"
          alt=""
          width={310}
          height={492}
        />
      </figure>
      <LearnerAuthValue />
    </aside>
  );
}

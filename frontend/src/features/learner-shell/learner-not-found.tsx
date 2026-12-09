import Link from 'next/link';

import { Icon } from '@/components/ui/icon';

/** Q414: the learner "not found" page; never mentions the AI assistant. */
export function LearnerNotFound() {
  return (
    <main className="m02-sheet lesson-nf">
      <div className="lesson-nf__body">
        <span className="lesson-nf__art" aria-hidden="true">
          <Icon name="search" />
        </span>
        <h1 className="lesson-nf__title">Không tìm thấy trang</h1>
        <p className="lesson-nf__text">
          Trang bạn mở không tồn tại hoặc đã bị gỡ.
        </p>
        <Link className="lesson-nf__cta" href="/learn">
          Về Trang chủ
        </Link>
      </div>
    </main>
  );
}

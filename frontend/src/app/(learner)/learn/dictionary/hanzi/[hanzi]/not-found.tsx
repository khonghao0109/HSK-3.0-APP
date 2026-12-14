import Link from 'next/link';

import { Icon } from '@/components/ui/icon';
import { LearnerBackButton } from '@/features/learner-auth/learner-back-button';
import { LearnerWebTopbar } from '@/features/learner-shell/learner-web-topbar';

/** A character without data, or a malformed address (M3.4d, as the word page). */
export default function HanziNotFound() {
  return (
    <>
      <LearnerWebTopbar />
      <header className="m02-head m02-bar m-only">
        <LearnerBackButton
          fallbackHref="/learn/dictionary"
          ariaLabel="Quay lại Tra từ"
        />
        <p className="m02-bar__title">Từ điển</p>
      </header>
      <main className="m02-sheet lesson-nf">
        <div className="lesson-nf__body">
          <span className="lesson-nf__art" aria-hidden="true">
            <Icon name="search" />
          </span>
          <h1 className="lesson-nf__title">Không tìm thấy Hán tự</h1>
          <p className="lesson-nf__text">Chữ này chưa có trong từ điển.</p>
          <Link className="lesson-nf__cta" href="/learn/dictionary">
            Về Tra từ
          </Link>
        </div>
      </main>
    </>
  );
}

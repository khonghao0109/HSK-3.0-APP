import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AdminUsersPagination } from '@/features/admin-users/admin-users-tools';
import { redirectToSessionLogin } from '@/features/auth/session-redirect';
import { MeaningBatchTable } from '@/features/meanings/meaning-batch-table';
import { MeaningBatchUpload } from '@/features/meanings/meaning-batch-upload';
import { loadMeaningBatches } from '@/features/meanings/meanings-service';
import {
  MEANING_BATCH_PAGE_LIMIT,
  MEANING_BATCH_STATUSES,
  MEANINGS_TEXT,
  meaningBatchFilterLabel,
  meaningBatchPageHref,
  parseMeaningBatchQuery,
} from '@/features/meanings/meanings-values';
import { BackendRequestError } from '@/lib/api/api-error';

import '../admin-meanings.css';

export const metadata: Metadata = { title: 'Duyệt nghĩa' };

/** M1.2a (Q460): tải lô nghĩa lên và duyệt cả lô, theo meaning-review.html. */
export default async function MeaningsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = parseMeaningBatchQuery(await searchParams);
  let list;
  try {
    list = await loadMeaningBatches(query);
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
      <header className="adm-page-head">
        <div>
          <h1>{MEANINGS_TEXT.heading}</h1>
          <p>{MEANINGS_TEXT.intro}</p>
        </div>
      </header>
      <MeaningBatchUpload />
      <section className="adm-card adm-panel" aria-labelledby="mb-list-title">
        <div className="adm-panel__head">
          <div>
            <h2 className="adm-panel__title" id="mb-list-title">
              {MEANINGS_TEXT.listTitle}
            </h2>
            <p className="adm-mb-hint">{MEANINGS_TEXT.listHelp}</p>
          </div>
        </div>
        <form
          className="adm-filters"
          method="get"
          action="/admin/meanings"
          role="search"
          aria-label={MEANINGS_TEXT.filterForm}
        >
          <label className="sr-only" htmlFor="mb-status">
            {MEANINGS_TEXT.filterLabel}
          </label>
          <select
            className="adm-input"
            id="mb-status"
            name="status"
            defaultValue={query.status ?? ''}
          >
            <option value="">{MEANINGS_TEXT.filterAll}</option>
            {MEANING_BATCH_STATUSES.map((status) => (
              <option key={status} value={status}>
                {meaningBatchFilterLabel(status)}
              </option>
            ))}
          </select>
          <button className="adm-btn adm-btn--primary" type="submit">
            {MEANINGS_TEXT.filter}
          </button>
          <Link className="adm-btn adm-btn--ghost" href="/admin/meanings">
            {MEANINGS_TEXT.clearFilter}
          </Link>
        </form>
        <MeaningBatchTable rows={list.data} />
        <AdminUsersPagination
          page={query.page}
          limit={MEANING_BATCH_PAGE_LIMIT}
          total={list.meta.total}
          totalPages={list.meta.totalPages}
          pageHref={(page) => meaningBatchPageHref(query, page)}
          label={MEANINGS_TEXT.pagination}
        />
      </section>
    </div>
  );
}

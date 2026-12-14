import Link from 'next/link';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { adminDateTime } from '@/features/admin-shell/admin-labels';

import { MeaningBatchRollback } from './meaning-batch-actions';
import {
  MEANINGS_TEXT,
  meaningBatchDate,
  meaningBatchStatusLabel,
  meaningBatchStatusTone,
  type MeaningBatchRow,
} from './meanings-values';

/** Bảng "Các lô nghĩa" (meaning-review.html), không checkbox từng từ (Q460). */
export function MeaningBatchTable({ rows }: { rows: MeaningBatchRow[] }) {
  if (rows.length === 0) {
    return <p className="adm-empty">{MEANINGS_TEXT.listEmpty}</p>;
  }
  return (
    <div className="adm-table-wrap">
      <table className="adm-table adm-mb-table">
        <caption className="sr-only">{MEANINGS_TEXT.listCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{MEANINGS_TEXT.columnBatch}</th>
            <th scope="col" className="adm-mb-num">
              {MEANINGS_TEXT.columnEntries}
            </th>
            <th scope="col">{MEANINGS_TEXT.columnCreator}</th>
            <th scope="col">{MEANINGS_TEXT.columnStatus}</th>
            <th scope="col">{MEANINGS_TEXT.columnCreatedAt}</th>
            <th scope="col">{MEANINGS_TEXT.columnReviewer}</th>
            <th scope="col">{MEANINGS_TEXT.columnActions}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id ?? `cli-${row.dataSourceCode}`}>
              <td>
                <span className="adm-mono adm-table__strong">
                  {row.batchId}
                </span>
                {row.origin === 'cli' ? (
                  <span className="adm-table__sub">
                    {MEANINGS_TEXT.cliSource}
                  </span>
                ) : null}
              </td>
              <td className="adm-mb-num">{row.entries}</td>
              <td>{row.createdBy?.name ?? '—'}</td>
              <td>
                <AdminBadge
                  tone={meaningBatchStatusTone(row.status)}
                  label={meaningBatchStatusLabel(row.status)}
                />
              </td>
              <td className="adm-mb-nowrap">{adminDateTime(row.createdAt)}</td>
              <td>
                {row.reviewer ? (
                  <>
                    <span>{row.reviewer}</span>
                    <span className="adm-table__sub">
                      {meaningBatchDate(row.reviewedAt)}
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </td>
              <td>
                <div className="adm-mb-actions__row">
                  {row.id !== null ? (
                    <Link
                      className="adm-link"
                      href={`/admin/meanings/${row.id}`}
                      aria-label={`${MEANINGS_TEXT.viewDetail} lô ${row.batchId}`}
                    >
                      {MEANINGS_TEXT.viewDetail}
                    </Link>
                  ) : null}
                  <MeaningBatchRollback
                    batchId={row.batchId}
                    dataSourceCode={row.dataSourceCode}
                    status={row.status}
                  />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

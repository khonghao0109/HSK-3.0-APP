import Link from 'next/link';

import { AdminBadge } from '@/features/admin-shell/admin-badge';
import { adminDateTime } from '@/features/admin-shell/admin-labels';

import { MeaningBatchActions } from './meaning-batch-actions';
import { MeaningBatchIssues } from './meaning-batch-upload';
import {
  MEANING_CHANGE_LABEL,
  MEANINGS_TEXT,
  meaningBatchDate,
  meaningBatchStatusLabel,
  meaningBatchStatusTone,
  type MeaningBatchDetail,
} from './meanings-values';

const CHANGE_TONE = {
  new: 'ok',
  'same-source-exists': 'muted',
  unresolved: 'danger',
} as const;

/** Chi tiết một lô nghĩa (meaning-review.html, cột phải), duyệt cả lô (Q460). */
export function MeaningBatchDetailView({
  detail,
  sessionAdminId,
}: {
  detail: MeaningBatchDetail;
  sessionAdminId: number;
}) {
  const selfCreated = detail.createdBy?.id === sessionAdminId;
  return (
    <div className="adm-page-stack">
      <nav className="adm-breadcrumb" aria-label={MEANINGS_TEXT.breadcrumb}>
        <Link href="/admin/meanings">{MEANINGS_TEXT.heading}</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{detail.batchId}</span>
      </nav>
      <header className="adm-page-head">
        <div>
          <h1>{MEANINGS_TEXT.detailTitle(detail.batchId)}</h1>
          <p>
            {MEANINGS_TEXT.detailSummary(
              detail.entries,
              adminDateTime(detail.createdAt),
            )}
          </p>
        </div>
        <AdminBadge
          tone={meaningBatchStatusTone(detail.status)}
          label={meaningBatchStatusLabel(detail.status)}
        />
      </header>

      <section className="adm-card adm-panel" aria-labelledby="mb-facts-title">
        <div className="adm-panel__head">
          <h2 className="adm-panel__title" id="mb-facts-title">
            {MEANINGS_TEXT.factsTitle}
          </h2>
        </div>
        <dl className="adm-facts adm-mb-facts">
          <div>
            <dt>{MEANINGS_TEXT.columnCreator}</dt>
            <dd>{detail.createdBy?.name ?? '—'}</dd>
          </div>
          <div>
            <dt>{MEANINGS_TEXT.factFile}</dt>
            <dd className="adm-mono">{detail.fileName ?? '—'}</dd>
          </div>
          <div>
            <dt>{MEANINGS_TEXT.factSource}</dt>
            <dd className="adm-mono">{detail.dataSourceCode}</dd>
          </div>
          <div>
            <dt>{MEANINGS_TEXT.factLessons}</dt>
            <dd>{detail.batch.lessons.join(', ') || '—'}</dd>
          </div>
          <div>
            <dt>{MEANINGS_TEXT.hashLabel}</dt>
            <dd className="adm-mono" title={detail.contentSha256}>
              {`${detail.contentSha256.slice(0, 12)}…`}
            </dd>
          </div>
          <div>
            <dt>{MEANINGS_TEXT.columnReviewer}</dt>
            <dd>
              {detail.reviewer
                ? `${detail.reviewer} · ${meaningBatchDate(detail.reviewedAt)}`
                : '—'}
            </dd>
          </div>
        </dl>
        {selfCreated && detail.status === 'ready' ? (
          <p className="adm-review-form__self-warning" role="note">
            {MEANINGS_TEXT.selfCreatedNotice}
          </p>
        ) : null}
        {detail.lastError ? (
          <p className="adm-form-error">
            {MEANINGS_TEXT.lastError} {detail.lastError}
          </p>
        ) : null}
        {detail.planError ? (
          <p className="adm-form-error">
            {MEANINGS_TEXT.planError} {detail.planError}
          </p>
        ) : null}
        {detail.rejection ? (
          <p className="adm-mb-hint">
            {MEANINGS_TEXT.rejectionNote} {detail.rejection.note}
          </p>
        ) : null}
        {detail.rollback ? (
          <p className="adm-mb-hint">
            {MEANINGS_TEXT.rollbackNote} {detail.rollback.reason}
          </p>
        ) : null}
        <MeaningBatchActions
          batch={detail}
          meaningsToShow={detail.plan?.meaningsToCreate ?? detail.entries}
          selfCreated={selfCreated}
        />
      </section>

      {detail.issues.length > 0 ? (
        <section
          className="adm-card adm-panel"
          aria-label={MEANINGS_TEXT.issuesCaption}
        >
          <MeaningBatchIssues issues={detail.issues} />
        </section>
      ) : null}

      <section className="adm-card adm-panel" aria-labelledby="mb-diff-title">
        <div className="adm-panel__head">
          <h2 className="adm-panel__title" id="mb-diff-title">
            {MEANINGS_TEXT.diffTitle}
          </h2>
        </div>
        {/* Focusable: no link or button inside, so the keyboard could not scroll it. */}
        <div
          className="adm-table-wrap"
          tabIndex={0}
          role="region"
          aria-label={MEANINGS_TEXT.diffCaption}
        >
          <table className="adm-table adm-mb-table">
            <caption className="sr-only">{MEANINGS_TEXT.diffCaption}</caption>
            <thead>
              <tr>
                <th scope="col">{MEANINGS_TEXT.diffHanzi}</th>
                <th scope="col">{MEANINGS_TEXT.diffPinyin}</th>
                <th scope="col">{MEANINGS_TEXT.diffCurrent}</th>
                <th scope="col">{MEANINGS_TEXT.diffProposed}</th>
                <th scope="col">{MEANINGS_TEXT.diffChange}</th>
                <th scope="col" className="adm-mb-num">
                  {MEANINGS_TEXT.diffExamples}
                </th>
              </tr>
            </thead>
            <tbody>
              {detail.diff.map((row, index) => (
                <tr key={`${row.hanzi}-${row.pinyin}-${index}`}>
                  <td className="adm-table__strong" lang="zh-Hans">
                    {row.hanzi}
                  </td>
                  <td>{row.pinyin}</td>
                  <td>
                    {row.current.length === 0 ? (
                      <span className="adm-muted">
                        {MEANINGS_TEXT.noMeaning}
                      </span>
                    ) : (
                      <ul className="adm-mb-meanings">
                        {row.current.map((meaning) => (
                          <li key={meaning.order}>
                            <span>
                              {meaning.meaningVi ?? meaning.meaningEn}
                            </span>{' '}
                            <span className="adm-table__sub adm-mono">
                              {meaning.source ?? MEANINGS_TEXT.noSource}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td>
                    <span>{row.proposed.meaningVi}</span>
                    <span className="adm-table__sub">
                      {row.proposed.partOfSpeech}
                    </span>
                  </td>
                  <td>
                    <AdminBadge
                      tone={CHANGE_TONE[row.change]}
                      label={MEANING_CHANGE_LABEL[row.change]}
                    />
                  </td>
                  <td className="adm-mb-num">{row.examples}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

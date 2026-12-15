import Link from 'next/link';

import { adminDateTime } from '@/features/admin-shell/admin-labels';
import { REPORT_CATEGORY_LABEL } from '@/features/content-report/report-values';

import {
  ADMIN_REPORTS_COPY as COPY,
  type AdminReportAppeal,
  type AdminReportDetail,
  type AdminReportItem,
  contentHref,
  deadlineLabel,
  OUTCOME_LABEL,
  TARGET_LABEL,
} from './admin-reports-values';
import { ReportActions } from './report-actions';
import { ReportStatusBadge } from './report-queue';

const isOpen = (item: { status: string }) =>
  item.status === 'new' || item.status === 'in_progress';

/** Learner and admin text is rendered as text nodes only. */
export function ReportDetail({
  reportId,
  detail,
  sessionAdminId,
}: {
  reportId: number;
  detail: AdminReportDetail;
  sessionAdminId: number;
}) {
  const open = detail.reports.filter(isOpen);
  return (
    <>
      <section
        className="adm-card adm-panel crp-panel"
        aria-label="Nội dung bị báo lỗi"
      >
        <dl className="crp-facts">
          <Fact term="Nội dung">
            {TARGET_LABEL[detail.targetType]}: {detail.targetLabel}
          </Fact>
          <Fact term="Loại lỗi">
            {REPORT_CATEGORY_LABEL[detail.category]}
            {detail.priority === 'high' ? ' · Ưu tiên cao' : ''}
          </Fact>
          <Fact term="Số người báo">{detail.reporterCount}</Fact>
        </dl>
        <Link
          className="adm-btn adm-btn--outline crp-open"
          href={contentHref(detail.targetType, detail.targetId)}
        >
          {COPY.openContent}
        </Link>
        {open.length > 0 ? (
          <>
            <p className="adm-muted">
              Thao tác áp dụng cho {detail.reporterCount} báo lỗi đang mở ở
              dưới. Báo lỗi không tự sửa nội dung.
            </p>
            <ReportActions
              reportId={reportId}
              kind="report"
              canClaim={open.some((item) => item.status === 'new')}
            />
          </>
        ) : null}
      </section>
      <section
        className="adm-card adm-panel crp-panel"
        aria-labelledby="crp-list"
      >
        <h2 className="crp-h2" id="crp-list">
          Báo lỗi đã nhận
        </h2>
        <ol className="crp-list">
          {detail.reports.map((item) => (
            <li key={item.id}>
              <Item item={item} sessionAdminId={sessionAdminId} />
            </li>
          ))}
        </ol>
        {detail.reports.length < detail.reporterCount ? (
          <p className="adm-muted">
            Chỉ hiện {detail.reports.length} báo lỗi mới nhất.
          </p>
        ) : null}
      </section>
    </>
  );
}

function Item({
  item,
  sessionAdminId,
}: {
  item: AdminReportItem;
  sessionAdminId: number;
}) {
  return (
    <article className="crp-item" aria-label={`Báo lỗi #${item.id}`}>
      <div className="crp-item__head">
        <strong>#{item.id}</strong>
        <ReportStatusBadge status={item.status} overdue={item.overdue} />
      </div>
      <dl className="crp-facts">
        <Fact term="Gửi lúc">{adminDateTime(item.createdAt)}</Fact>
        <Fact term="Phiên bản nội dung">
          {item.contentVersion === 0
            ? 'Chưa xuất bản qua CMS'
            : item.contentVersion}
        </Fact>
        <Fact term="Mô tả">{item.description ?? '—'}</Fact>
        <Handling item={item} />
      </dl>
      {item.appeal ? (
        <Appeal
          reportId={item.id}
          appeal={item.appeal}
          firstReviewerId={item.handledBy?.id ?? null}
          sessionAdminId={sessionAdminId}
        />
      ) : null}
    </article>
  );
}

function Appeal({
  reportId,
  appeal,
  firstReviewerId,
  sessionAdminId,
}: {
  reportId: number;
  appeal: AdminReportAppeal;
  firstReviewerId: number | null;
  sessionAdminId: number;
}) {
  return (
    <section className="crp-appeal" aria-label={`Khiếu nại #${reportId}`}>
      <div className="crp-item__head">
        <h3 className="crp-h3">Khiếu nại</h3>
        <ReportStatusBadge status={appeal.status} overdue={appeal.overdue} />
      </div>
      <dl className="crp-facts">
        <Fact term="Gửi lúc">{adminDateTime(appeal.createdAt)}</Fact>
        <Fact term="Lý do khiếu nại">{appeal.reason ?? '—'}</Fact>
        <Handling item={appeal} />
      </dl>
      {/* Q519: allowed, but never silent. */}
      {appeal.sameReviewer ? (
        <p className="crp-note">{COPY.sameReviewer}</p>
      ) : isOpen(appeal) && firstReviewerId === sessionAdminId ? (
        <p className="crp-note">{COPY.youReviewed}</p>
      ) : null}
      {isOpen(appeal) ? (
        <ReportActions
          reportId={reportId}
          kind="appeal"
          canClaim={appeal.status === 'new'}
        />
      ) : null}
    </section>
  );
}

function Handling({ item }: { item: AdminReportItem | AdminReportAppeal }) {
  return (
    <>
      {isOpen(item) ? (
        <Fact term="Hạn">
          {deadlineLabel(
            item.status === 'new' ? item.firstResponseDueAt : item.resolveDueAt,
          )}
        </Fact>
      ) : null}
      {item.handledBy ? (
        <Fact term="Người xử lý">
          {item.handledBy.name ?? `Admin #${item.handledBy.id}`}
        </Fact>
      ) : null}
      {item.outcome ? (
        <Fact term={COPY.outcome}>{OUTCOME_LABEL[item.outcome]}</Fact>
      ) : null}
      {item.reply ? <Fact term={COPY.reply}>{item.reply}</Fact> : null}
    </>
  );
}

function Fact({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{term}</dt>
      <dd className="adm-break-anywhere">{children}</dd>
    </div>
  );
}

import Link from 'next/link';
import type { ReactNode } from 'react';

import { AdminIcon } from '@/features/admin-shell/admin-icon';
import { adminDateTime, levelLabel } from '@/features/admin-shell/admin-labels';

import type { Dashboard } from './dashboard-contract';
import {
  ACTIVITY_LABEL,
  countTrend,
  formatCount,
  formatDay,
  formatDecimal,
  formatRate,
  pointTrend,
  SCORE_BUCKET_LABEL,
  scoreSlices,
  SKILL_LABEL,
  type Trend,
  vietnamToday,
} from './dashboard-values';

/**
 * M5.5 (Q495) — trang Tổng quan theo `docs/ui_reference/admin/dashboard.html`
 * (06-01): KPI, phân bố điểm, kỹ năng, hoạt động gần đây; bên dưới là các nhóm
 * số không có trong mockup. Biểu đồ vẽ bằng thuộc tính SVG vì CSP không cho
 * `style=""`.
 */
const REMINDER_DAYS_SHOWN = 7;
const DONUT_RADIUS = 63;
/** Khe giữa hai lát (Q553), đo ở giữa bề dày vòng. */
const DONUT_GAP = 2;
/** Phần trăm → độ dài cung (`pathLength` làm lệch mối nối trên Chromium). */
const arc = (percent: number, gap = 0) =>
  Math.round(percent * 2 * Math.PI * DONUT_RADIUS - gap * 100) / 100;

export function DashboardHeader({
  range,
}: {
  /** Null khi khoảng trong URL không hợp lệ: mở sẵn form chọn ngày. */
  range: { from: string; to: string } | null;
}) {
  const today = vietnamToday();
  return (
    <header className="adm-page-head">
      <div>
        <h1>Tổng quan</h1>
        <p>Tổng quan hệ thống &amp; hiệu quả học tập</p>
      </div>
      <div className="adm-page-head__actions">
        <details className="dash-range" open={range === null}>
          <summary className="adm-btn adm-btn--outline">
            <AdminIcon name="calendar" className="adm-icon adm-icon--sm" />
            <span className="sr-only">Khoảng thời gian: </span>
            {range
              ? `${formatDay(range.from)} – ${formatDay(range.to)}`
              : 'Chọn ngày'}
            <AdminIcon name="chevron-down" className="adm-icon adm-icon--sm" />
          </summary>
          <form
            className="adm-card dash-range__panel"
            method="get"
            action="/admin"
            aria-label="Chọn khoảng thời gian"
          >
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="dash-from">
                Từ ngày
              </label>
              <input
                className="adm-input"
                id="dash-from"
                name="from"
                type="date"
                max={today}
                required
                defaultValue={range?.from}
              />
            </div>
            <div className="adm-field">
              <label className="adm-field__label" htmlFor="dash-to">
                Đến ngày
              </label>
              <input
                className="adm-input"
                id="dash-to"
                name="to"
                type="date"
                max={today}
                required
                defaultValue={range?.to}
              />
            </div>
            <p className="adm-muted dash-range__hint">
              Tối đa 366 ngày, so với kỳ liền trước cùng số ngày.
            </p>
            <div className="dash-range__actions">
              <button className="adm-btn adm-btn--primary" type="submit">
                Áp dụng
              </button>
              <Link className="adm-btn adm-btn--ghost" href="/admin">
                30 ngày gần nhất
              </Link>
            </div>
          </form>
        </details>
        {range ? (
          <a
            className="adm-btn adm-btn--outline"
            href={`/api/admin/dashboard/export?${new URLSearchParams(range).toString()}`}
            download
          >
            <AdminIcon name="download" className="adm-icon adm-icon--sm" />
            Xuất báo cáo
          </a>
        ) : null}
      </div>
    </header>
  );
}

function Kpi({
  label,
  hint,
  value,
  suffix,
  trend,
}: {
  label: string;
  hint: string;
  value: string;
  suffix?: string;
  trend: Trend;
}) {
  return (
    <div className="adm-card dash-kpi">
      <div className="dash-kpi__label">
        {label}
        <span className="dash-kpi__info" title={hint}>
          <AdminIcon name="info" className="adm-icon adm-icon--sm" />
          <span className="sr-only">{hint}</span>
        </span>
      </div>
      <div className="dash-kpi__value">
        {value}
        {suffix ? (
          <>
            {' '}
            <small>{suffix}</small>
          </>
        ) : null}
        {trend ? (
          <span
            className={`dash-kpi__trend dash-kpi__trend--${trend.direction}`}
          >
            {trend.text}
          </span>
        ) : null}
      </div>
      <div className="dash-kpi__foot">
        {trend ? 'so với kỳ trước' : 'Chưa đủ số để so với kỳ trước'}
      </div>
    </div>
  );
}

function Kpis({ data }: { data: Dashboard }) {
  const { learners, previousLearners, exams, previousExams } = data;
  const percent = (value: number | null) =>
    value === null ? null : value * 100;
  return (
    <section className="dash-kpis" aria-label="Chỉ số chính">
      <Kpi
        label="Người học đang hoạt động"
        hint="Số người học có học bài, ôn tập hoặc làm đề trong kỳ."
        value={formatCount(learners.activeLearners)}
        trend={countTrend(
          learners.activeLearners,
          previousLearners.activeLearners,
        )}
      />
      <Kpi
        label="Tỷ lệ hoàn thành bài học"
        hint="Trong các lượt bắt đầu bài học của kỳ, phần đã hoàn thành trước khi hết kỳ."
        value={formatRate(learners.lessonCompletionRate)}
        trend={pointTrend(
          percent(learners.lessonCompletionRate),
          percent(previousLearners.lessonCompletionRate),
          'điểm %',
        )}
      />
      <Kpi
        label="Điểm trung bình bài kiểm tra"
        hint="Trung bình các đề đã chấm trong kỳ, quy về thang 100."
        value={
          exams.averageScore === null ? '—' : formatDecimal(exams.averageScore)
        }
        suffix={exams.averageScore === null ? undefined : '/ 100'}
        trend={pointTrend(
          exams.averageScore,
          previousExams.averageScore,
          'điểm',
        )}
      />
      <Kpi
        label="Bài học đã hoàn thành"
        hint="Mỗi người học hoàn thành một bài tính một lần trong kỳ."
        value={formatCount(learners.lessonsCompleted)}
        trend={countTrend(
          learners.lessonsCompleted,
          previousLearners.lessonsCompleted,
        )}
      />
    </section>
  );
}

function Card({
  id,
  title,
  className = '',
  children,
}: {
  id: string;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`adm-card ${className}`.trim()} aria-labelledby={id}>
      <div className="dash-card-head">
        <h2 id={id}>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="adm-muted dash-empty">{children}</p>;
}

function ScoreDistribution({ data }: { data: Dashboard }) {
  const total = data.exams.submissions;
  const rows = scoreSlices(data.scoreDistribution);
  const slices = rows.filter((row) => row.count > 0);
  const gap = slices.length > 1 ? DONUT_GAP : 0;
  return (
    <Card id="dash-dist" title="Phân bố điểm số">
      {total === 0 ? (
        <Empty>Chưa có bài kiểm tra nào được chấm trong kỳ này.</Empty>
      ) : (
        <div className="dash-donut-wrap">
          <svg className="dash-donut" viewBox="0 0 156 156" aria-hidden="true">
            {slices.map((row) => (
              <circle
                className={`dash-stroke--${row.bucket}`}
                key={row.bucket}
                cx="78"
                cy="78"
                r={DONUT_RADIUS}
                strokeDasharray={`${arc(row.share, gap)} ${arc(100)}`}
                strokeDashoffset={-arc(row.start)}
                transform="rotate(-90 78 78)"
              />
            ))}
            <text className="dash-donut__label" x="78" y="71">
              Tổng
            </text>
            <text className="dash-donut__total" x="78" y="94">
              {formatCount(total)}
            </text>
          </svg>
          <ul className="dash-legend">
            {rows.map((row) => (
              <li key={row.bucket}>
                <i className={`dash-dot--${row.bucket}`} aria-hidden="true" />
                <span>{SCORE_BUCKET_LABEL[row.bucket]}</span>
                <span>
                  {formatDecimal(row.percent)}%{' '}
                  <small>({formatCount(row.count)})</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function SkillBars({ data }: { data: Dashboard }) {
  return (
    <Card id="dash-skill" title="Hiệu suất theo kỹ năng">
      {data.skills.length === 0 ? (
        <Empty>
          Chưa có câu nào được chấm trong kỳ này. Chỉ hiện kỹ năng có dữ liệu.
        </Empty>
      ) : (
        <>
          <dl className="dash-bars">
            {data.skills.map((row) => {
              const percent = Math.round(row.correctRate * 100);
              return (
                <div key={row.skill}>
                  <dt>{SKILL_LABEL[row.skill]}</dt>
                  <dd aria-hidden="true">
                    <svg className="dash-bar">
                      <rect
                        className={`dash-fill--${row.skill}`}
                        width={`${percent}%`}
                        height="12"
                        rx="3"
                      />
                    </svg>
                  </dd>
                  <dd className="dash-bars__pct">{percent}%</dd>
                </div>
              );
            })}
          </dl>
          <div className="dash-axis" aria-hidden="true">
            {[0, 20, 40, 60, 80, 100].map((tick) => (
              <span key={tick}>{tick}%</span>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

function Activity({ data }: { data: Dashboard }) {
  return (
    <Card id="dash-act" title="Hoạt động gần đây" className="dash-activity">
      {data.activity.length === 0 ? (
        <Empty>Chưa có hoạt động nào của người học trong kỳ này.</Empty>
      ) : (
        <div
          className="adm-table-wrap"
          tabIndex={0}
          role="region"
          aria-label="Vùng cuộn bảng hoạt động gần đây"
        >
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Thời gian</th>
                <th scope="col">Người dùng</th>
                <th scope="col">Hành động</th>
                <th scope="col">Nội dung</th>
                <th scope="col">Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {data.activity.map((row, index) => (
                <tr key={`${row.occurredAt}-${String(index)}`}>
                  <td>{adminDateTime(row.occurredAt)}</td>
                  <td className="adm-table__strong">{row.learner}</td>
                  <td>{ACTIVITY_LABEL[row.action]}</td>
                  <td>
                    {[row.levelCode && levelLabel(row.levelCode), row.content]
                      .filter(Boolean)
                      .join(' - ') || '—'}
                  </td>
                  <td>
                    {row.score === null
                      ? '—'
                      : `Điểm: ${String(row.score)}/${String(row.maxScore)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Fact({
  label,
  value,
  alert = false,
  href,
}: {
  label: string;
  value: ReactNode;
  /** Số khác 0 là việc cần xử lý. */
  alert?: boolean;
  href?: string;
}) {
  return (
    <div>
      <dt>
        {href ? (
          <Link className="adm-link" href={href}>
            {label}
          </Link>
        ) : (
          label
        )}
      </dt>
      <dd className={alert ? 'dash-facts__alert' : undefined}>{value}</dd>
    </div>
  );
}

function MoreNumbers({ data }: { data: Dashboard }) {
  const { learners, content, operations } = data;
  const failedJobs = operations.failedJobs.reduce(
    (sum, job) => sum + job.count,
    0,
  );
  const reminderDays = operations.reminderEmails.slice(-REMINDER_DAYS_SHOWN);
  return (
    <div className="dash-panels">
      <Card id="dash-learners" title="Người học mới">
        <dl className="dash-facts">
          <Fact label="Đăng ký mới" value={formatCount(learners.signups)} />
          <Fact
            label="Đã tạo lộ trình"
            value={formatCount(learners.onboarded)}
          />
          <Fact
            label="Hoàn thành bài đầu tiên trong 7 ngày"
            value={`${formatCount(learners.activated)}/${formatCount(learners.activationEligible)} (${formatRate(learners.activationRate)})`}
          />
          <Fact
            label="Người học có hoàn thành bài"
            value={formatCount(learners.completingLearners)}
          />
        </dl>
      </Card>

      <Card id="dash-content" title="Nội dung">
        <dl className="dash-facts">
          <Fact
            label="Bài học đã xuất bản / nháp"
            value={`${formatCount(content.lessons.published)} / ${formatCount(content.lessons.draft)}`}
          />
          <Fact
            label="Bài tập đã xuất bản / nháp"
            value={`${formatCount(content.exercises.published)} / ${formatCount(content.exercises.draft)}`}
          />
          <Fact
            label="Câu nghe thiếu audio"
            value={formatCount(content.listeningQuestionsWithoutAudio)}
            alert={content.listeningQuestionsWithoutAudio > 0}
          />
          <Fact
            label="Lần nhập dữ liệu lỗi trong kỳ"
            value={formatCount(content.failedImports)}
            alert={content.failedImports > 0}
          />
          <Fact
            label="Lịch xuất bản lỗi trong kỳ"
            value={formatCount(content.failedSchedules)}
            alert={content.failedSchedules > 0}
            href="/admin/schedules?status=failed"
          />
        </dl>
      </Card>

      <Card
        id="dash-words"
        title="Từ thiếu nghĩa tiếng Việt"
        className="adm-card--clip"
      >
        {content.words.length === 0 ? (
          <Empty>Chưa có từ nào được xuất bản.</Empty>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table dash-table">
              <thead>
                <tr>
                  <th scope="col">Cấp độ</th>
                  <th scope="col">Từ đã xuất bản</th>
                  <th scope="col">Thiếu nghĩa</th>
                </tr>
              </thead>
              <tbody>
                {content.words.map((row) => (
                  <tr key={row.levelCode}>
                    <td>{levelLabel(row.levelCode)}</td>
                    <td>{formatCount(row.total)}</td>
                    <td
                      className={
                        row.missingVi > 0 ? 'dash-facts__alert' : undefined
                      }
                    >
                      {formatCount(row.missingVi)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card id="dash-ops" title="Vận hành">
        <dl className="dash-facts">
          <Fact
            label="Báo lỗi nội dung quá hạn"
            value={formatCount(operations.overdueContentReports)}
            alert={operations.overdueContentReports > 0}
            href="/admin/content-reports?overdue=true"
          />
          <Fact
            label="Media xử lý bị kẹt quá 15 phút"
            value={formatCount(operations.stuckMedia)}
            alert={operations.stuckMedia > 0}
          />
          <Fact
            label="Media chờ dọn"
            value={formatCount(operations.mediaCleanupRequired)}
            alert={operations.mediaCleanupRequired > 0}
          />
          <Fact
            label="Job nền lỗi (giữ 7 ngày)"
            value={formatCount(failedJobs)}
            alert={failedJobs > 0}
          />
          {operations.failedJobs.map((job) => (
            <Fact
              key={job.name}
              label={`· ${job.name}`}
              value={formatCount(job.count)}
            />
          ))}
          <Fact
            label="Lượt tắt nhắc học từ email"
            value={formatCount(operations.reminderOptOuts)}
          />
        </dl>
        <h3 className="dash-subhead">Email nhắc học đã gửi (giữ 35 ngày)</h3>
        {reminderDays.length === 0 ? (
          <Empty>Không có email nhắc học nào trong kỳ này.</Empty>
        ) : (
          <dl className="dash-facts">
            {reminderDays.map((row) => (
              <Fact
                key={row.date}
                label={formatDay(row.date)}
                value={formatCount(row.count)}
              />
            ))}
          </dl>
        )}
      </Card>
    </div>
  );
}

export function DashboardView({ data }: { data: Dashboard }) {
  return (
    <>
      <Kpis data={data} />
      <div className="dash-panels">
        <ScoreDistribution data={data} />
        <SkillBars data={data} />
      </div>
      <Activity data={data} />
      <MoreNumbers data={data} />
    </>
  );
}

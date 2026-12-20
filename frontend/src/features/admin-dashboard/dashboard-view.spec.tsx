import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DASHBOARD } from './dashboard-fixture';
import { DashboardHeader, DashboardView } from './dashboard-view';

const card = (name: string) => screen.getByRole('region', { name });

describe('DashboardView (M5.5, dashboard.html)', () => {
  it('KPI: số, chênh lệch so với kỳ trước, và câu thay thế khi chưa có kỳ trước', () => {
    const { container } = render(<DashboardView data={DASHBOARD} />);
    expect(
      [...container.querySelectorAll('.dash-kpi')].map((kpi) => [
        kpi.querySelector('.dash-kpi__label')?.firstChild?.textContent,
        kpi.querySelector('.dash-kpi__value')?.textContent,
        kpi.querySelector('.dash-kpi__foot')?.textContent,
      ]),
    ).toEqual([
      ['Người học đang hoạt động', '12.458↑ 18,6%', 'so với kỳ trước'],
      ['Tỷ lệ hoàn thành bài học', '68,6%↓ 6,4 điểm %', 'so với kỳ trước'],
      [
        'Điểm trung bình bài kiểm tra',
        '78,4 / 100',
        'Chưa đủ số để so với kỳ trước',
      ],
      ['Bài học đã hoàn thành', '24.851Không đổi', 'so với kỳ trước'],
    ]);
  });

  it('phân bố điểm: đủ 5 khoảng, lát 0 không vẽ', () => {
    render(<DashboardView data={DASHBOARD} />);
    const dist = card('Phân bố điểm số');
    expect(
      within(dist)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      '90 – 10025,0% (2)',
      '80 – 8950,0% (4)',
      '70 – 7912,5% (1)',
      '60 – 690,0% (0)',
      '< 6012,5% (1)',
    ]);
    expect(
      [...dist.querySelectorAll('circle')].map((slice) => [
        slice.getAttribute('stroke-dasharray'),
        slice.getAttribute('stroke-dashoffset'),
      ]),
    ).toEqual([
      // Chu vi 2π·63 = 395,84; mỗi lát ngắn đi 2 để chừa khe (Q553).
      ['96.96 395.84', '0'],
      ['195.92 395.84', '-98.96'],
      ['47.48 395.84', '-296.88'],
      ['47.48 395.84', '-346.36'],
    ]);
  });

  it('Q553: chỉ một khoảng có điểm thì vòng liền; lát rất nhỏ vẫn thấy và đủ khe 2px', () => {
    /** [đầu, dài] của từng lát, theo thứ tự vẽ. */
    const arcs = (counts: number[]) => {
      const { container, unmount } = render(
        <DashboardView
          data={{
            ...DASHBOARD,
            scoreDistribution: DASHBOARD.scoreDistribution.map(
              (row, index) => ({ ...row, count: counts[index] ?? 0 }),
            ),
          }}
        />,
      );
      const found = [...container.querySelectorAll('circle')].map((slice) => [
        Math.abs(Number(slice.getAttribute('stroke-dashoffset'))),
        Number(slice.getAttribute('stroke-dasharray')?.split(' ')[0]),
      ]);
      unmount();
      return found;
    };
    expect(arcs([0, 8, 0, 0, 0])).toEqual([[0, 395.84]]);
    for (const counts of [
      [1, 0, 0, 0, 999],
      [999, 0, 0, 0, 1],
      [1, 1, 1, 1, 996],
    ])
      arcs(counts).forEach(([start = 0, length = 0], index, all) => {
        const next = all[index + 1]?.[0] ?? 395.84;
        expect(length, String(counts)).toBeGreaterThan(1.9);
        expect(next - start - length, String(counts)).toBeCloseTo(2, 1);
      });
  });

  it('kỹ năng: chỉ kỹ năng có dữ liệu', () => {
    render(<DashboardView data={DASHBOARD} />);
    const skills = card('Hiệu suất theo kỹ năng');
    expect(
      within(skills)
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual(['Nghe', 'Viết']);
    expect(within(skills).getByText('78%')).toBeInTheDocument();
  });

  it('hoạt động gần đây: giờ Việt Nam, tên đã che, không có chữ IP', () => {
    const { container } = render(<DashboardView data={DASHBOARD} />);
    const rows = [...container.querySelectorAll('.dash-activity tbody tr')].map(
      (row) => [...row.children].map((cell) => cell.textContent),
    );
    expect(rows).toEqual([
      [
        '14/12/2026 10:24',
        'Nguyễn M. A.',
        'Hoàn thành bài học',
        'HSK 3 - Bài 12: Du lịch',
        'Điểm: 92/100',
      ],
      ['14/12/2026 09:41', 'Học viên', 'Đăng nhập', '—', '—'],
    ]);
    expect(container.textContent).not.toMatch(/\bIP\b/u);
  });

  it('nhóm thêm: số khác 0 cần xử lý được tô, lịch lỗi có link', () => {
    const { container } = render(<DashboardView data={DASHBOARD} />);
    const alerts = [...container.querySelectorAll('.dash-facts__alert')].map(
      (node) => node.parentElement?.textContent,
    );
    expect(alerts).toEqual([
      'Câu nghe thiếu audio4',
      'Lịch xuất bản lỗi trong kỳ1',
      'HSK 15003',
      'Báo lỗi nội dung quá hạn3',
      'Job nền lỗi (giữ 7 ngày)3',
    ]);
    expect(
      screen.getByRole('link', { name: 'Lịch xuất bản lỗi trong kỳ' }),
    ).toHaveAttribute('href', '/admin/schedules?status=failed');
    // Q519: the number opens the queue it was counted on.
    expect(
      screen.getByRole('link', { name: 'Báo lỗi nội dung quá hạn' }),
    ).toHaveAttribute('href', '/admin/content-reports?overdue=true');
    // Chỉ 7 ngày gửi gần nhất.
    expect(screen.queryByText('02/12/2026')).toBeNull();
    expect(screen.getByText('03/12/2026')).toBeInTheDocument();
  });

  it('kỳ trống: mọi khối có câu trống, không chia cho 0', () => {
    const { container } = render(
      <DashboardView
        data={{
          ...DASHBOARD,
          exams: { submissions: 0, averageScore: null },
          scoreDistribution: DASHBOARD.scoreDistribution.map((row) => ({
            ...row,
            count: 0,
          })),
          skills: [],
          activity: [],
        }}
      />,
    );
    for (const text of [
      /Chưa có bài kiểm tra nào được chấm/u,
      /Chưa có câu nào được chấm/u,
      /Chưa có hoạt động nào/u,
    ]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    expect(container.textContent).not.toContain('NaN');
  });
});

describe('DashboardHeader', () => {
  afterEach(() => vi.useRealTimers());

  it('không cho chọn ngày sau hôm nay theo giờ Việt Nam', () => {
    // 06:30 ngày 15/12 ở Việt Nam, còn 14/12 theo UTC.
    vi.useFakeTimers({ now: new Date('2026-12-14T23:30:00Z') });
    render(<DashboardHeader range={null} />);
    for (const label of ['Từ ngày', 'Đến ngày'])
      expect(screen.getByLabelText(label)).toHaveAttribute('max', '2026-12-15');
  });

  it('hiện khoảng ngày và link xuất đúng khoảng đó', () => {
    render(
      <DashboardHeader range={{ from: '2026-12-01', to: '2026-12-14' }} />,
    );
    expect(
      screen.getByText(/01\/12\/2026 – 14\/12\/2026/u),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Xuất báo cáo' })).toHaveAttribute(
      'href',
      '/api/admin/dashboard/export?from=2026-12-01&to=2026-12-14',
    );
  });

  it('khoảng sai: mở sẵn form, không có nút xuất', () => {
    const { container } = render(<DashboardHeader range={null} />);
    expect(container.querySelector('details')).toHaveAttribute('open');
    expect(screen.queryByRole('link', { name: 'Xuất báo cáo' })).toBeNull();
  });
});

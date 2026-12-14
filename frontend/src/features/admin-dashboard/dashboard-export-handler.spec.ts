import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

const { backendRequest } = vi.hoisted(() => ({ backendRequest: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import { handleDashboardExport } from './dashboard-export-handler';
import { DASHBOARD } from './dashboard-fixture';
import { countTrend, pointTrend } from './dashboard-values';

const URL = 'http://127.0.0.1:3200/api/admin/dashboard/export';

function get(query = '', cookie = true) {
  return new NextRequest(`${URL}${query}`, {
    headers: cookie ? { cookie: 'hsk_admin_session=test-token' } : {},
  });
}

describe('GET /api/admin/dashboard/export (M5.5)', () => {
  beforeEach(() => backendRequest.mockReset());

  it('không có phiên → 401, không gọi backend', async () => {
    expect((await handleDashboardExport(get('', false))).status).toBe(401);
    expect(backendRequest).not.toHaveBeenCalled();
  });

  it('giữ 403 và 400 của backend, lỗi khác → 503', async () => {
    const error = (status: number, code: string) =>
      new BackendRequestError({
        status,
        kind: 'unknown',
        code,
        message: 'x',
        retryable: false,
      });
    backendRequest
      .mockRejectedValueOnce(error(403, 'FORBIDDEN'))
      .mockRejectedValueOnce(error(400, 'DASHBOARD_RANGE_INVALID'))
      .mockResolvedValueOnce({ success: true, data: {} });
    const statuses = [];
    for (let i = 0; i < 3; i += 1)
      statuses.push((await handleDashboardExport(get())).status);
    expect(statuses).toEqual([403, 400, 503]);
  });

  it('tải CSV UTF-8 cùng các số, chỉ chuyển from/to, không có tên người học', async () => {
    backendRequest.mockResolvedValueOnce({
      success: true,
      data: DASHBOARD,
      meta: { requestId: 'r', timestamp: '2026-12-14T00:00:00.000Z' },
    });
    const response = await handleDashboardExport(
      get('?from=2026-12-01&to=2026-12-14&userId=3'),
    );
    expect(backendRequest).toHaveBeenCalledWith(
      '/api/v1/admin/dashboard?from=2026-12-01&to=2026-12-14',
      { token: 'test-token' },
    );
    expect(response.headers.get('content-type')).toBe(
      'text/csv; charset=utf-8',
    );
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="tong-quan-2026-12-01-2026-12-14.csv"',
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    const bytes = new Uint8Array(await response.arrayBuffer());
    // BOM: Excel đọc đúng tiếng Việt.
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = new TextDecoder().decode(bytes).split('\r\n');
    expect(lines[0]).toBe(
      'Nhóm,Chỉ số,2026-12-01 đến 2026-12-14,Kỳ trước: 2026-11-17 đến 2026-11-30',
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        'Người học,Người học đang hoạt động,12458,10504',
        'Người học,Tỷ lệ hoàn thành bài học,0.686,0.75',
        'Bài thi,Điểm trung bình (thang 100),78.4,',
        'Phân bố điểm,80 – 89,4,',
        'Tỷ lệ đúng theo kỹ năng,Nghe,0.78,',
        'Từ thiếu nghĩa tiếng Việt,HSK1,3,',
        'Email nhắc học,2026-12-01,1,',
        // Ô bắt đầu bằng "=" không được thành công thức Excel.
        `Job nền lỗi,"'=HYPERLINK(""x"")",1,`,
      ]),
    );
    expect(lines.join('\n')).not.toMatch(/Nguyễn M|Du lịch/u);
  });
});

describe('chênh lệch so với kỳ trước', () => {
  it('số đếm: kỳ trước 0 thì không có phần trăm', () => {
    expect(countTrend(5, 0)).toBeNull();
    expect(countTrend(0, 0)).toEqual({ direction: 'flat', text: 'Không đổi' });
    expect(countTrend(0, 4)).toEqual({ direction: 'down', text: '↓ 100,0%' });
  });

  it('điểm và tỷ lệ: làm tròn như số hiển thị', () => {
    expect(pointTrend(78.44, 78.41, 'điểm')).toEqual({
      direction: 'flat',
      text: 'Không đổi',
    });
    expect(pointTrend(80, 70, 'điểm')).toEqual({
      direction: 'up',
      text: '↑ 10,0 điểm',
    });
    expect(pointTrend(null, 70, 'điểm')).toBeNull();
  });
});

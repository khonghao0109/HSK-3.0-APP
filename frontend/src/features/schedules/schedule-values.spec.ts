import { describe, expect, it } from 'vitest';

import {
  publishAtRangeError,
  scheduleActionError,
  scheduleEntityHref,
  scheduleFailureReason,
  scheduleSummary,
  utcIsoToVnLocal,
  vnLocalToUtcIso,
  type ScheduleRow,
} from './schedule-values';

const NOW = Date.parse('2026-12-11T03:00:00.000Z'); // 10:00 giờ VN

function row(overrides: Partial<ScheduleRow>): ScheduleRow {
  return {
    id: 1,
    entityType: 'story',
    entityId: 4,
    revisionId: 9,
    publishAt: '2026-12-12T03:00:00.000Z',
    status: 'pending',
    requestedById: 7,
    lastError: null,
    attempts: 0,
    updatedAt: '2026-12-11T03:00:00.000Z',
    ...overrides,
  };
}

describe('giờ VN ↔ UTC (Q95, Asia/Ho_Chi_Minh = UTC+7)', () => {
  it('đổi giờ VN của datetime-local sang ISO UTC, kể cả lùi sang ngày trước', () => {
    expect(vnLocalToUtcIso('2026-12-11T10:30')).toBe(
      '2026-12-11T03:30:00.000Z',
    );
    expect(vnLocalToUtcIso('2027-01-01T05:00')).toBe(
      '2026-12-31T22:00:00.000Z',
    );
  });

  it('từ chối chuỗi rỗng, sai dạng và ngày không có thật', () => {
    for (const value of [
      '',
      '2026-12-11',
      '2026-12-11 10:30',
      '2026-02-30T10:00',
      '2026-12-11T24:00',
      '2026-12-11T10:60',
    ]) {
      expect(vnLocalToUtcIso(value)).toBeNull();
    }
  });

  it('đổi ISO UTC về giá trị datetime-local giờ VN (khứ hồi)', () => {
    expect(utcIsoToVnLocal('2026-12-31T22:00:00.000Z')).toBe(
      '2027-01-01T05:00',
    );
    expect(utcIsoToVnLocal(vnLocalToUtcIso('2026-12-11T10:30')!)).toBe(
      '2026-12-11T10:30',
    );
  });
});

describe('giới hạn 1 phút..366 ngày phía client', () => {
  it('nhận đúng biên 1 phút và 366 ngày', () => {
    expect(
      publishAtRangeError(new Date(NOW + 60_000).toISOString(), NOW),
    ).toBeNull();
    expect(
      publishAtRangeError(new Date(NOW + 366 * 86_400_000).toISOString(), NOW),
    ).toBeNull();
  });

  it('chặn quá khứ, dưới 1 phút và quá 366 ngày', () => {
    expect(publishAtRangeError(new Date(NOW - 1).toISOString(), NOW)).toMatch(
      /ít nhất 1 phút/u,
    );
    expect(
      publishAtRangeError(new Date(NOW + 59_999).toISOString(), NOW),
    ).toMatch(/ít nhất 1 phút/u);
    expect(
      publishAtRangeError(
        new Date(NOW + 366 * 86_400_000 + 1).toISOString(),
        NOW,
      ),
    ).toMatch(/366 ngày/u);
  });
});

describe('nhãn và lỗi', () => {
  it('dẫn tới đúng trang sửa admin theo loại', () => {
    expect(scheduleEntityHref('lesson', 3)).toBe('/admin/content/lessons/3');
    expect(scheduleEntityHref('topic', 3)).toBe('/admin/content/topics/3');
    expect(scheduleEntityHref('story', 3)).toBe('/admin/content/stories/3');
    expect(scheduleEntityHref('word', 3)).toBe('/admin/words/3');
    expect(scheduleEntityHref('lesson_exercise', 3)).toBe('/admin/exercises/3');
    expect(scheduleEntityHref('question', 3)).toBe('/admin/questions/3');
    expect(scheduleEntityHref('test', 3)).toBe('/admin/tests/3');
  });

  it('đổi mã lỗi thao tác và lỗi job sang câu tiếng Việt', () => {
    expect(scheduleActionError(409, 'SCHEDULE_ALREADY_PENDING')).toMatch(
      /đã có lịch xuất bản đang chờ/u,
    );
    expect(scheduleActionError(400, 'PUBLISH_AT_OUT_OF_RANGE')).toMatch(
      /1 phút đến 366 ngày/u,
    );
    expect(scheduleActionError(500)).toBe(
      'Thao tác tạm thời không khả dụng. Hãy thử lại.',
    );
    expect(
      scheduleFailureReason({ status: 401, code: null, message: '' }),
    ).toBe('Người hẹn giờ không còn quyền xuất bản.');
    expect(
      scheduleFailureReason({
        status: 409,
        code: 'REVISION_NOT_LATEST',
        message: '',
      }),
    ).toBe('Nội dung đã có bản sửa mới hơn sau khi hẹn giờ.');
    expect(
      scheduleFailureReason({
        status: 500,
        code: 'SCHEDULE_PUBLISH_ERROR',
        message: '',
      }),
    ).toBe('Hệ thống không xuất bản được sau nhiều lần thử.');
    expect(
      scheduleFailureReason({ status: 422, code: 'X_Y', message: '' }),
    ).toBe('Không xuất bản được (mã X_Y).');
  });

  it('chỉ báo lỗi khi lịch kết thúc mới nhất là failed và không có lịch chờ', () => {
    const failed = row({
      id: 2,
      status: 'failed',
      updatedAt: '2026-12-10T00:00:00.000Z',
    });
    const cancelled = row({
      id: 3,
      status: 'cancelled',
      updatedAt: '2026-12-10T05:00:00.000Z',
    });
    expect(scheduleSummary([failed]).failed).toBe(failed);
    expect(scheduleSummary([failed, cancelled]).failed).toBeNull();
    const pending = row({ id: 4 });
    expect(scheduleSummary([failed, pending])).toEqual({
      pending,
      failed: null,
    });
  });
});

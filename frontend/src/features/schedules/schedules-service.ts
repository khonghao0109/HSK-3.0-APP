import 'server-only';

import { sessionToken } from '@/features/content/content-service';
import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';

import { scheduleListSchema } from './schedules-contract';
import type {
  ScheduleEntityType,
  ScheduleQuery,
  ScheduleRow,
} from './schedule-values';

/** GET lịch hẹn giờ (A.8h): tối đa 200 dòng theo `publishAt` tăng dần. */
export async function loadSchedules(
  query: ScheduleQuery = {},
): Promise<ScheduleRow[]> {
  const token = await sessionToken();
  const params = new URLSearchParams();
  if (query.entityType) params.set('entityType', query.entityType);
  if (query.entityId !== undefined)
    params.set('entityId', String(query.entityId));
  if (query.status) params.set('status', query.status);
  const search = params.toString();
  return scheduleListSchema.parse(
    await backend.request(
      `/api/v1/admin/cms/scheduled-publishes${search ? `?${search}` : ''}`,
      { token },
    ),
  ).data;
}

/**
 * Lịch của một nội dung cho khối "Quy trình xuất bản". Lịch `pending` lấy
 * riêng bằng status=pending (không bị cắt bởi giới hạn 200 dòng); lỗi khác
 * 401/403 trả null để trang sửa vẫn dùng được khi chỉ phần hẹn giờ hỏng.
 */
export async function loadContentSchedule(
  entityType: ScheduleEntityType,
  entityId: number,
): Promise<ScheduleRow[] | null> {
  try {
    const [pending, all] = await Promise.all([
      loadSchedules({ entityType, entityId, status: 'pending' }),
      // shortcut: lịch đã kết thúc lấy từ 200 dòng đầu (publishAt asc); nội dung
      // có >200 lịch có thể không thấy cảnh báo failed mới nhất — sửa khi backend phân trang.
      loadSchedules({ entityType, entityId }),
    ]);
    return [...pending, ...all.filter((row) => row.status !== 'pending')];
  } catch (error) {
    if (
      error instanceof BackendRequestError &&
      (error.status === 401 || error.status === 403)
    )
      throw error;
    return null;
  }
}

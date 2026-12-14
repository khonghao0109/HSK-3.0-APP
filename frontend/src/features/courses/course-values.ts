/**
 * Giá trị/type dùng chung server ↔ client của màn Khoá học (M5.4, ADR-009
 * C3b-2, Q461: không có mockup, câu chữ tự viết theo khuôn admin). Module
 * thuần, không kéo Zod (client-bundle-guard).
 */

export const COURSE_KINDS = ['topic', 'textbook', 'specialty'] as const;
export const CURRICULUM_VERSIONS = ['HSK_2_0', 'HSK_3_0'] as const;
export const COURSE_STATUSES = ['draft', 'published', 'archived'] as const;
export const COURSE_VOLUMES = ['upper', 'lower'] as const;
/** Khớp COURSE_CODE_PATTERN của backend (CHECK migration course_expand). */
export const COURSE_CODE_PATTERN = /^[A-Z0-9_]{3,40}$/u;
export const INT4_MAX = 2_147_483_647;

/** CourseAdmin (api.md, mục courses). */
export type AdminCourse = {
  id: number;
  code: string;
  kind: string;
  curriculumVersion: string | null;
  title: string;
  description: string | null;
  orderIndex: number;
  status: string;
  keyTextVisible: boolean;
  deletedAt: string | null;
  updatedAt: string;
};

/** UnitAdmin (api.md, mục courses). */
export type AdminCourseUnit = {
  id: number;
  courseId: number;
  orderIndex: number;
  gradeNumber: number | null;
  volume: string | null;
  title: string;
  levelId: number | null;
  status: string;
  deletedAt: string | null;
  updatedAt: string;
};

const KIND: Record<string, string> = {
  topic: 'Theo chủ đề',
  textbook: 'Giáo trình',
  specialty: 'Chuyên ngành',
};
const CURRICULUM: Record<string, string> = {
  HSK_2_0: 'HSK 2.0',
  HSK_3_0: 'HSK 3.0',
};
const VOLUME: Record<string, string> = {
  upper: 'Quyển thượng',
  lower: 'Quyển hạ',
};

export function courseKindLabel(kind: string): string {
  return KIND[kind] ?? kind;
}

export function curriculumLabel(version: string | null): string {
  return version ? (CURRICULUM[version] ?? version) : '—';
}

export function volumeLabel(volume: string | null): string {
  return volume ? (VOLUME[volume] ?? volume) : '—';
}

export function isArchivedRow(row: {
  status: string;
  deletedAt: string | null;
}) {
  return row.status === 'archived' || row.deletedAt !== null;
}

/** Mã lỗi backend của khoá/đơn vị → câu tiếng Việt. */
const VOLUME_NEEDS_GRADE = 'Chọn lớp trước khi chọn tập.';
const LEVEL_REQUIRED = 'Đơn vị của khoá theo chủ đề cần có cấp HSK.';
const COURSE_ERROR: Record<string, string> = {
  COURSE_UNIT_VOLUME_REQUIRES_GRADE: VOLUME_NEEDS_GRADE,
  COURSE_UNIT_LEVEL_REQUIRED: LEVEL_REQUIRED,
  COURSE_UNIT_HAS_LESSONS: 'Đơn vị đã có bài học nên không đổi được cấp HSK.',
  COURSE_ARCHIVED: 'Khoá học đã lưu trữ, không thể thêm bài.',
  CONTENT_UNIQUE_CONFLICT: 'Mã hoặc thứ tự đã được dùng. Chọn giá trị khác.',
  // ADR-009 C4 (GĐ5-CLOSE): the DB rules behind CONTENT_CONSTRAINT_CONFLICT on
  // this screen are the unit-Level and course-kind triggers.
  COURSE_UNIT_LEVEL_NOT_ALLOWED:
    'Chỉ đơn vị của khoá theo chủ đề mới gắn cấp HSK.',
  COURSE_TOPIC_EXISTS:
    'Đã có một khoá theo chủ đề đang dùng; chỉ được có một khoá như vậy.',
  COURSE_TOPIC_REQUIRED:
    'Không lưu trữ được khoá theo chủ đề: bài chỉ có cấp HSK cần khoá này.',
  LESSON_TOPIC_COURSE_ARCHIVED:
    'Khoá theo chủ đề đã lưu trữ nên bài chỉ có cấp HSK không có đơn vị để vào.',
  CONTENT_CONSTRAINT_CONFLICT:
    'Thay đổi trái quy tắc của khoá: đơn vị đã có bài không đổi được cấp HSK, và chỉ khoá theo chủ đề có đơn vị gắn cấp.',
  CONTENT_CONCURRENT_UPDATE:
    'Có người vừa cập nhật mục này. Tải lại trang rồi thử lại.',
  CONTENT_ARCHIVED: 'Mục đã lưu trữ, không thể thay đổi.',
};

export const COURSE_GENERIC_ERROR =
  'Thao tác tạm thời không khả dụng. Hãy thử lại.';

export function courseFailureMessage(status: number, code?: string): string {
  const known = code ? COURSE_ERROR[code] : undefined;
  if (known) return known;
  if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
  if (status === 404)
    return 'Mục không còn tồn tại. Tải lại trang rồi thử lại.';
  if (status === 400) return 'Dữ liệu chưa hợp lệ. Kiểm tra lại các trường.';
  if (status === 409)
    return 'Thao tác xung đột với dữ liệu hiện tại. Tải lại trang rồi thử lại.';
  return COURSE_GENERIC_ERROR;
}

/** Luật hình dạng unit của backend (assertUnitShape) kiểm trước phía client. */
export function unitShapeError(
  kind: string,
  shape: {
    gradeNumber: number | null;
    volume: string | null;
    levelId: number | null;
  },
): string | null {
  if (shape.volume !== null && shape.gradeNumber === null)
    return VOLUME_NEEDS_GRADE;
  if (kind === 'topic' && shape.levelId === null) return LEVEL_REQUIRED;
  return null;
}

export type CourseResult =
  { ok: true; data: unknown } | { ok: false; status: number; code?: string };

/** Gọi BFF khoá học; trả `data` khi thành công, status + `error.code` khi lỗi. */
export async function sendCourseRequest(
  url: string,
  method: 'POST' | 'PATCH',
  body?: unknown,
): Promise<CourseResult> {
  try {
    const response = await fetch(url, {
      method,
      credentials: 'same-origin',
      ...(body === undefined
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
          }),
    });
    const payload = (await response.json().catch(() => null)) as {
      data?: unknown;
      error?: { code?: unknown };
    } | null;
    if (response.ok) return { ok: true, data: payload?.data };
    const code = payload?.error?.code;
    return {
      ok: false,
      status: response.status,
      ...(typeof code === 'string' ? { code } : {}),
    };
  } catch {
    return { ok: false, status: 503 };
  }
}

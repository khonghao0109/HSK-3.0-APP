import type { CourseDetail } from '../api/learning-contract';

// Copy of the web course screens (frontend/src/features/learner-course/course-model.ts).
export const COURSE_KIND_LABEL = { topic: 'Chủ đề', textbook: 'Giáo trình', specialty: 'Chuyên ngành' } as const;
export const COURSE_KIND_ICON = { topic: 'layers', textbook: 'book', specialty: 'award' } as const;
export const VOLUME_LABEL = { upper: ['上', 'Quyển thượng'], lower: ['下', 'Quyển hạ'] } as const;
export const COURSE_RULE = {
  sequential:
    'Bài mở lần lượt trong cả khoá: xong bài cuối của một quyển thì quyển sau mới mở. Bài đã học dở luôn vào lại được.',
  perUnit:
    'Mỗi cấp mở sẵn bài đầu tiên; trong một cấp, xong bài trước thì bài sau mở. Bài đã học dở luôn vào lại được.',
} as const;

const quoted = (title: string) => `“${title}”`;
export const courseCurrentToast = (title: string) =>
  `Đã đặt ${quoted(title)} làm khoá đang học. Tiến độ các khoá giữ nguyên.`;
export const courseFollowToast = (title: string) => `Đã theo dõi ${quoted(title)}.`;
export const COURSE_LEAVE_TOAST = 'Đã bỏ theo dõi. Tiến độ vẫn được giữ.';
export const COURSE_ACTION_FAILED = 'Chưa thực hiện được. Hãy thử lại.';
export const courseLeaveTitle = (title: string) => `Bỏ theo dõi ${quoted(title)}?`;
export const courseLeaveText = (done: number, total: number) =>
  `Khoá chuyển về “Chưa theo”. Tiến độ ${done}/${total} bài vẫn được giữ; theo dõi lại thì học tiếp từ chỗ cũ.`;

export function curriculumLabel(version: string | null): string | null {
  if (version === null) return null;
  const match = /^HSK_(\d+)_(\d+)$/.exec(version);
  return match ? `HSK ${match[1]}.${match[2]}` : version;
}

/** The lesson "Học tiếp" opens: the first current lesson, else the first open one. */
export function nextCourseLesson(course: Pick<CourseDetail, 'units'>) {
  for (const state of ['current', 'available'] as const) {
    for (const [unitIndex, unit] of course.units.entries()) {
      const lesson = unit.lessons.find((item) => item.state === state);
      if (lesson) return { unit, lesson, unitIndex };
    }
  }
  return null;
}

type Unit = CourseDetail['units'][number];

export function unitState(unit: Unit): { label: string; icon: 'check-circle' | 'play' | 'lock' | null } {
  if (unit.lessons.length > 0 && unit.lessons.every((l) => l.state === 'done')) return { label: 'Đã xong', icon: 'check-circle' };
  if (unit.lessons.some((l) => l.state === 'current')) return { label: 'Đang học', icon: null };
  if (unit.lessons.some((l) => l.state === 'available'))
    return { label: unit.lessons[0]?.state === 'available' ? 'Đã mở bài đầu' : 'Đã mở', icon: 'play' };
  return { label: 'Chưa mở', icon: 'lock' };
}

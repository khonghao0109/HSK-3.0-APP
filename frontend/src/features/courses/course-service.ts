import 'server-only';

import { sessionToken } from '@/features/content/content-service';
import { backend } from '@/lib/api/server-backend';

import {
  backendCourseDetailSchema,
  backendCourseListSchema,
  type CourseDetail,
} from './course-contract';

/** M5.4: danh sách khoá; params theo AdminCoursesQueryDto. */
export async function loadCourses(params: URLSearchParams) {
  const token = await sessionToken();
  return backendCourseListSchema.parse(
    await backend.request(`/api/v1/admin/cms/courses?${params.toString()}`, {
      token,
    }),
  );
}

/** M5.4: một khoá kèm mọi đơn vị (GET courses/:id trả `units`). */
export async function loadCourse(courseId: number): Promise<CourseDetail> {
  const token = await sessionToken();
  return backendCourseDetailSchema.parse(
    await backend.request(`/api/v1/admin/cms/courses/${courseId}`, { token }),
  ).data;
}

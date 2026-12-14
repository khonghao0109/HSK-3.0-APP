import {
  COURSE_KINDS,
  COURSE_STATUSES,
  CURRICULUM_VERSIONS,
  INT4_MAX,
} from './course-values';

/**
 * Query URL của `/admin/courses` (M5.4). Tên tham số khớp
 * `AdminCoursesQueryDto`: page, limit (≤ 100), kind, status,
 * curriculumVersion. Giá trị hỏng về mặc định thay vì 400. Module thuần.
 */
export type CourseQuery = {
  page: number;
  limit: number;
  kind?: (typeof COURSE_KINDS)[number];
  status?: (typeof COURSE_STATUSES)[number];
  curriculumVersion?: (typeof CURRICULUM_VERSIONS)[number];
};

type SearchInput = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function positiveInteger(value: string | undefined): number | undefined {
  if (!value || !/^\d+$/u.test(value)) return undefined;
  const parsed = Number(value);
  return parsed > 0 && parsed <= INT4_MAX ? parsed : undefined;
}

function oneOf<T extends string>(
  values: readonly T[],
  value: string | undefined,
): T | undefined {
  return values.find((item) => item === value);
}

export function parseCourseQuery(input: SearchInput): CourseQuery {
  const limit = positiveInteger(first(input.limit));
  const kind = oneOf(COURSE_KINDS, first(input.kind));
  const status = oneOf(COURSE_STATUSES, first(input.status));
  const curriculumVersion = oneOf(
    CURRICULUM_VERSIONS,
    first(input.curriculumVersion),
  );
  return {
    page: positiveInteger(first(input.page)) ?? 1,
    limit: limit && limit <= 100 ? limit : 20,
    ...(kind ? { kind } : {}),
    ...(status ? { status } : {}),
    ...(curriculumVersion ? { curriculumVersion } : {}),
  };
}

export function serializeCourseQuery(query: CourseQuery): URLSearchParams {
  const params = new URLSearchParams({
    page: String(query.page),
    limit: String(query.limit),
  });
  if (query.kind) params.set('kind', query.kind);
  if (query.status) params.set('status', query.status);
  if (query.curriculumVersion)
    params.set('curriculumVersion', query.curriculumVersion);
  return params;
}

export function coursePageHref(query: CourseQuery, page: number): string {
  return `/admin/courses?${serializeCourseQuery({ ...query, page: Math.max(1, page) }).toString()}`;
}

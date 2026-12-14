import { z } from 'zod';

import { backendEnvelope, backendPage } from '@/lib/api/backend-envelope';

import {
  COURSE_KINDS,
  COURSE_STATUSES,
  COURSE_VOLUMES,
  CURRICULUM_VERSIONS,
} from './course-values';

/**
 * Contract Course CMS (M5.4, ADR-009 C3b-2) — khớp COURSE_ADMIN_SELECT /
 * UNIT_ADMIN_SELECT của backend course-authoring.service.ts. Kéo Zod: chỉ
 * server (service, route handler).
 */
const id = z.number().int().positive();
const dateTime = z.string().datetime();

export const adminCourseSchema = z.object({
  id,
  code: z.string(),
  kind: z.enum(COURSE_KINDS),
  curriculumVersion: z.enum(CURRICULUM_VERSIONS).nullable(),
  title: z.string(),
  description: z.string().nullable(),
  orderIndex: id,
  status: z.enum(COURSE_STATUSES),
  keyTextVisible: z.boolean(),
  deletedAt: dateTime.nullable(),
  updatedAt: dateTime,
});

export const adminCourseUnitSchema = z.object({
  id,
  courseId: id,
  orderIndex: id,
  gradeNumber: z.number().int().min(1).max(9).nullable(),
  volume: z.enum(COURSE_VOLUMES).nullable(),
  title: z.string(),
  levelId: id.nullable(),
  status: z.enum(COURSE_STATUSES),
  deletedAt: dateTime.nullable(),
  updatedAt: dateTime,
});

export const backendCourseListSchema = backendPage(adminCourseSchema);
export const backendCourseDetailSchema = backendEnvelope(
  adminCourseSchema.extend({ units: z.array(adminCourseUnitSchema) }),
);
/** POST/PATCH courses trả thẳng CourseAdmin (không `idempotent`). */
export const backendCourseSchema = backendEnvelope(adminCourseSchema);
export const backendCourseUnitSchema = backendEnvelope(adminCourseUnitSchema);

export type CourseDetail = z.infer<typeof backendCourseDetailSchema>['data'];

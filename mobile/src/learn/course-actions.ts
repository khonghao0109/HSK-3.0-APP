import { requestJson } from '../api/client';
import { parseEnrollment } from '../api/learning-contract';
import type { AuthSession } from '../auth/session';

type Requester = Pick<AuthSession, 'request'>;
const path = (code: string) => `/learning/courses/${encodeURIComponent(code)}/enrollment`;

export const setCurrentCourse = (s: Requester, courseCode: string) =>
  requestJson(s, '/learning/current-course', parseEnrollment, { method: 'PUT', body: { courseCode } });
export const followCourse = (s: Requester, code: string) =>
  requestJson(s, path(code), parseEnrollment, { method: 'POST' });
export const leaveCourse = (s: Requester, code: string) =>
  requestJson(s, path(code), parseEnrollment, { method: 'DELETE' });

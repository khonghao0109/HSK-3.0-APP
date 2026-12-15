import 'server-only';

import { cookies } from 'next/headers';

import { backend } from '@/lib/api/server-backend';
import { serverEnv } from '@/lib/config/server-env';

import {
  backendAdminReportSchema,
  backendAdminReportsSchema,
} from './admin-reports-contract';
import {
  type AdminReportsQuery,
  REPORTS_PAGE_LIMIT,
  serializeReportsQuery,
} from './admin-reports-values';

async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(serverEnv.SESSION_COOKIE_NAME)?.value;
}

export async function loadReportQueue(query: AdminReportsQuery) {
  const params = serializeReportsQuery(query);
  params.set('limit', String(REPORTS_PAGE_LIMIT));
  return backendAdminReportsSchema.parse(
    await backend.request(`/api/v1/admin/content-reports?${params}`, {
      token: await sessionToken(),
    }),
  );
}

export async function loadReport(reportId: string) {
  return backendAdminReportSchema.parse(
    await backend.request(`/api/v1/admin/content-reports/${reportId}`, {
      token: await sessionToken(),
    }),
  ).data;
}

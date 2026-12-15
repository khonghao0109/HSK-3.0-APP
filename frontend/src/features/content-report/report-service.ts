import 'server-only';

import { backend } from '@/lib/api/server-backend';
import { parseServerEnv } from '@/lib/config/env-schema';

import { backendMyReportsSchema } from './report-contract';
import type { ReportHandlerDependencies } from './report-route-handler';
import { MY_REPORTS_LIMIT, type MyReportsPage } from './report-values';

/** First page of "Yêu cầu hỗ trợ của bạn", newest first. */
export async function getMyReports(token: string): Promise<MyReportsPage> {
  const { data, meta } = backendMyReportsSchema.parse(
    await backend.request(
      `/api/v1/content-reports?page=1&limit=${MY_REPORTS_LIMIT}`,
      { token },
    ),
  );
  return { items: data, total: meta.total };
}

export function reportDependencies(): ReportHandlerDependencies {
  const serverEnv = parseServerEnv();
  return {
    appOrigin: serverEnv.APP_ORIGIN,
    learnerCookieName: serverEnv.LEARNER_SESSION_COOKIE_NAME,
    production: serverEnv.NODE_ENV === 'production',
    requestBackend: (path, options) => backend.request(path, options),
  };
}

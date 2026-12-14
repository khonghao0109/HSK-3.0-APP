import 'server-only';

import { sessionToken } from '@/features/content/content-service';
import { backend } from '@/lib/api/server-backend';

import { dashboardSchema, type Dashboard } from './dashboard-contract';

/** Chỉ chuyển `from`/`to`; backend kiểm ngày và trả 400 nếu sai. */
export function dashboardSearch(params: {
  from?: unknown;
  to?: unknown;
}): string {
  const search = new URLSearchParams();
  for (const name of ['from', 'to'] as const) {
    const value = params[name];
    if (typeof value === 'string' && value !== '') search.set(name, value);
  }
  return search.size > 0 ? `?${search.toString()}` : '';
}

export async function fetchDashboard(
  token: string,
  search: string,
): Promise<Dashboard> {
  return dashboardSchema.parse(
    await backend.request(`/api/v1/admin/dashboard${search}`, { token }),
  ).data;
}

export async function loadDashboard(search: string): Promise<Dashboard> {
  return fetchDashboard(await sessionToken(), search);
}

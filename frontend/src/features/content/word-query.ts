import { contentStatuses } from './content-contract';

/**
 * Query URL của `/admin/words` (M5.4). Tên tham số khớp `AdminWordsQueryDto`
 * (A.8f): page, limit (≤ 50), q (1–64), levelId, status, hasMeaningVi. Giá trị
 * hỏng về mặc định thay vì 400. Kéo content-contract (Zod) → chỉ server.
 */
export type WordQuery = {
  page: number;
  limit: number;
  q?: string;
  levelId?: number;
  status?: (typeof contentStatuses)[number];
  hasMeaningVi?: 'true' | 'false';
};

type SearchInput = Record<string, string | string[] | undefined>;

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const MAX_Q = 64;
/** PostgreSQL int4, the bound of the backend DTO for page and levelId. */
const INT4_MAX = 2_147_483_647;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function positiveInteger(value: string | undefined): number | undefined {
  if (!value || !/^\d+$/u.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= INT4_MAX
    ? parsed
    : undefined;
}

export function parseWordQuery(input: SearchInput): WordQuery {
  const limit = positiveInteger(first(input.limit));
  const levelId = positiveInteger(first(input.levelId));
  const status = first(input.status);
  const hasMeaningVi = first(input.hasMeaningVi);
  // Cắt theo ký tự (code point) như `@Length(1, 64)` của backend.
  const q = [...(first(input.q)?.trim() ?? '')].slice(0, MAX_Q).join('');
  return {
    page: positiveInteger(first(input.page)) ?? 1,
    limit: limit && limit <= MAX_LIMIT ? limit : DEFAULT_LIMIT,
    ...(q ? { q } : {}),
    ...(levelId ? { levelId } : {}),
    ...(contentStatuses.includes(status as (typeof contentStatuses)[number])
      ? { status: status as (typeof contentStatuses)[number] }
      : {}),
    ...(hasMeaningVi === 'true' || hasMeaningVi === 'false'
      ? { hasMeaningVi }
      : {}),
  };
}

export function serializeWordQuery(query: WordQuery): URLSearchParams {
  const params = new URLSearchParams({
    page: String(query.page),
    limit: String(query.limit),
  });
  if (query.q) params.set('q', query.q);
  if (query.levelId) params.set('levelId', String(query.levelId));
  if (query.status) params.set('status', query.status);
  if (query.hasMeaningVi) params.set('hasMeaningVi', query.hasMeaningVi);
  return params;
}

export function wordPageHref(query: WordQuery, page: number): string {
  return `/admin/words?${serializeWordQuery({ ...query, page: Math.max(1, page) }).toString()}`;
}

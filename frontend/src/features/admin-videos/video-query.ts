import {
  VIDEO_REVIEW_STATES,
  VIDEO_STATUSES,
  type VideoReviewState,
  type VideoStatus,
} from './video-values';

/**
 * Query of `/admin/videos`, named like `AdminVideosQueryDto` (page, limit,
 * levelId, status, reviewState, search). The URL is the only source of truth:
 * a broken value falls back to the default instead of a 400 from the backend.
 */
export type VideoQuery = {
  page: number;
  limit: number;
  levelId?: number;
  status?: VideoStatus;
  reviewState?: VideoReviewState;
  search?: string;
};

type SearchInput = Record<string, string | string[] | undefined>;

const DEFAULT_LIMIT = 20;
/** `PaginationQueryDto` max and the DTO's search length. */
const MAX_LIMIT = 100;
const MAX_SEARCH_LENGTH = 200;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function positiveInteger(value: string | undefined): number | undefined {
  if (!value || !/^\d+$/u.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 2_147_483_647
    ? parsed
    : undefined;
}

function oneOf<T extends string>(
  values: readonly T[],
  value: string | undefined,
): T | undefined {
  return values.find((entry) => entry === value);
}

export function parseVideoQuery(input: SearchInput): VideoQuery {
  const limit = positiveInteger(first(input.limit));
  const levelId = positiveInteger(first(input.levelId));
  const status = oneOf(VIDEO_STATUSES, first(input.status));
  const reviewState = oneOf(VIDEO_REVIEW_STATES, first(input.reviewState));
  const search = first(input.search)?.trim().slice(0, MAX_SEARCH_LENGTH);
  return {
    page: positiveInteger(first(input.page)) ?? 1,
    limit: limit && limit <= MAX_LIMIT ? limit : DEFAULT_LIMIT,
    ...(levelId ? { levelId } : {}),
    ...(status ? { status } : {}),
    ...(reviewState ? { reviewState } : {}),
    ...(search ? { search } : {}),
  };
}

export function serializeVideoQuery(query: VideoQuery): URLSearchParams {
  const params = new URLSearchParams();
  params.set('page', String(query.page));
  params.set('limit', String(query.limit));
  if (query.levelId) params.set('levelId', String(query.levelId));
  if (query.status) params.set('status', query.status);
  if (query.reviewState) params.set('reviewState', query.reviewState);
  if (query.search) params.set('search', query.search);
  return params;
}

export function withVideoPage(query: VideoQuery, page: number): string {
  return `?${serializeVideoQuery({ ...query, page: Math.max(1, page) }).toString()}`;
}

export type ApiFailureKind =
  | 'invalid_request'
  | 'session_expired'
  | 'forbidden'
  | 'consent_required'
  | 'account_locked'
  | 'admin_account'
  | 'email_taken'
  | 'weak_password'
  | 'legal_documents_outdated'
  | 'level_unavailable'
  | 'content_unavailable'
  | 'not_found'
  | 'conflict'
  | 'validation'
  | 'rate_limited'
  | 'unavailable'
  | 'timeout'
  | 'unknown';

/**
 * M5.1b1 (F1/TL-20): chi tiết lỗi 422 mà form cần để hiện đúng ô — chỉ hai
 * khoá này được đi qua BFF, mọi khoá khác của `error.details` bị bỏ.
 */
export type ApiErrorDetailRow = {
  rowNumber: number;
  code: string;
  path: string;
};

export type ApiErrorReason = {
  /** Mã lý do máy đọc (vd `explanation_required`). */
  code: string;
  /** Field liên quan (vd `explanation`). */
  field: string;
};

export type ApiErrorDetails = {
  /** Vị trí lỗi trong payload (ví dụ `content.options[1].text`). */
  path?: string;
  /** C1: vị trí cụ thể backend trả cho lỗi cấu trúc (`sections[0]…`), ≤ 200. */
  field?: string;
  /** C1: mã lý do của lỗi 409 (`archived`, `not_found`, `wrong_type`, …), ≤ 64. */
  reason?: string;
  /** Lỗi theo dòng của import (tối đa 100 dòng). */
  errors?: ApiErrorDetailRow[];
  /** M4.1a (TL-91): lý do publish bị chặn, tối đa 20 mục. */
  reasons?: ApiErrorReason[];
  /** GĐ5-CLOSE F10: client của state OAuth đã đọc được (chọn trang lỗi). */
  client?: 'web' | 'mobile';
  /** Q357: `BLUEPRINT_POOL_INSUFFICIENT` — phần thiếu câu, số cần và số có. */
  part?: string;
  needed?: number;
  available?: number;
  /** M5.4: `LEVEL_HAS_PUBLISHED_CHILDREN` — số con đã xuất bản theo loại. */
  children?: Record<string, number>;
};

export type ApiFailure = {
  status: number;
  kind: ApiFailureKind;
  message: string;
  retryable: boolean;
  requestId?: string;
  /** `error.code` of the backend error envelope, when it is a string. */
  code?: string;
  /** Chi tiết lỗi đã lọc (chỉ `path` và `errors`). */
  details?: ApiErrorDetails;
};

export const API_ERROR_DETAILS_LIMITS = {
  maxPathLength: 200,
  maxFieldLength: 200,
  maxReasonLength: 64,
  maxErrors: 100,
  maxCodeLength: 64,
  maxReasons: 20,
} as const;

const FAILURE_BY_STATUS: Record<
  number,
  Omit<ApiFailure, 'status' | 'requestId' | 'code'>
> = {
  400: {
    kind: 'invalid_request',
    message: 'The request is not valid.',
    retryable: false,
  },
  401: {
    kind: 'session_expired',
    message: 'Your session has expired.',
    retryable: false,
  },
  403: {
    kind: 'forbidden',
    message: 'You do not have access to this area.',
    retryable: false,
  },
  404: {
    kind: 'not_found',
    message: 'The requested resource was not found.',
    retryable: false,
  },
  409: {
    kind: 'conflict',
    message: 'The resource changed. Reload and try again.',
    retryable: false,
  },
  422: {
    kind: 'validation',
    message: 'Some request values are invalid.',
    retryable: false,
  },
  429: {
    kind: 'rate_limited',
    message: 'Too many requests. Try again shortly.',
    retryable: true,
  },
  503: {
    kind: 'unavailable',
    message: 'The service is temporarily unavailable.',
    retryable: true,
  },
};

export function normalizeApiFailure(input: {
  status?: number;
  body?: unknown;
  requestId?: string;
}): ApiFailure {
  const status = Number.isInteger(input.status)
    ? (input.status as number)
    : 500;
  const known = FAILURE_BY_STATUS[status];
  const code = envelopeCode(input.body);
  const details = sanitizeErrorDetails(envelopeDetails(input.body));
  return {
    status,
    ...(known ?? {
      kind: 'unknown' as const,
      message: 'Something went wrong. Try again or contact support.',
      retryable: status >= 500,
    }),
    ...(status === 403 && code === CONSENT_REQUIRED_CODE
      ? {
          kind: 'consent_required' as const,
          message: 'Accept the current terms and privacy policy to continue.',
        }
      : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(code === undefined ? {} : { code }),
    ...(details === undefined ? {} : { details }),
  };
}

/**
 * F1: giữ đúng `path` (string ≤ 200), `field` (≤ 200), `reason` (≤ 64),
 * `errors` (≤ 100 × {rowNumber int, code ≤ 64, path ≤ 200}) và `reasons`
 * (≤ 20 × {code ≤ 64, field ≤ 64}), Q357 `part` (≤ 64) + `needed`/`available`
 * (số nguyên ≥ 0), M5.4 `children` (10 khoá đếm con của Level), bỏ mọi khoá khác và mọi phần tử sai
 * shape/quá dài. Không có mục nào hợp lệ → undefined.
 */
export function sanitizeErrorDetails(
  value: unknown,
): ApiErrorDetails | undefined {
  if (!isPlainRecord(value)) return undefined;
  const path = validString(value.path, API_ERROR_DETAILS_LIMITS.maxPathLength);
  // C1 (M4.1b vòng sửa 2): `TEST_QUESTION_NOT_USABLE`/`MEDIA_NOT_USABLE` trả
  // `field` + `reason` ở details để UI hiện đúng vị trí câu/nhóm.
  const field = validString(
    value.field,
    API_ERROR_DETAILS_LIMITS.maxFieldLength,
  );
  const reason = validString(
    value.reason,
    API_ERROR_DETAILS_LIMITS.maxReasonLength,
  );

  const part = validString(value.part, API_ERROR_DETAILS_LIMITS.maxCodeLength);
  const needed = validCount(value.needed);
  const available = validCount(value.available);

  let errors: ApiErrorDetailRow[] | undefined;
  if (Array.isArray(value.errors)) {
    const rows: ApiErrorDetailRow[] = [];
    for (const entry of value.errors) {
      if (rows.length >= API_ERROR_DETAILS_LIMITS.maxErrors) break;
      if (!isPlainRecord(entry)) continue;
      if (!Number.isInteger(entry.rowNumber)) continue;
      const code = validString(
        entry.code,
        API_ERROR_DETAILS_LIMITS.maxCodeLength,
      );
      const rowPath = validString(
        entry.path,
        API_ERROR_DETAILS_LIMITS.maxPathLength,
      );
      if (code === undefined || rowPath === undefined) continue;
      rows.push({ rowNumber: entry.rowNumber as number, code, path: rowPath });
    }
    if (rows.length > 0) errors = rows;
  }

  const client =
    value.client === 'web' || value.client === 'mobile'
      ? value.client
      : undefined;

  let reasons: ApiErrorReason[] | undefined;
  if (Array.isArray(value.reasons)) {
    const entries: ApiErrorReason[] = [];
    for (const entry of value.reasons) {
      if (entries.length >= API_ERROR_DETAILS_LIMITS.maxReasons) break;
      if (!isPlainRecord(entry)) continue;
      const code = validString(
        entry.code,
        API_ERROR_DETAILS_LIMITS.maxCodeLength,
      );
      const field = validString(
        entry.field,
        API_ERROR_DETAILS_LIMITS.maxCodeLength,
      );
      if (code === undefined || field === undefined) continue;
      entries.push({ code, field });
    }
    if (entries.length > 0) reasons = entries;
  }

  let children: Record<string, number> | undefined;
  if (isPlainRecord(value.children)) {
    const counts: Record<string, number> = {};
    for (const key of LEVEL_CHILD_KEYS) {
      const count = validCount(value.children[key]);
      if (count !== undefined) counts[key] = count;
    }
    if (Object.keys(counts).length > 0) children = counts;
  }

  if (
    children === undefined &&
    path === undefined &&
    field === undefined &&
    reason === undefined &&
    errors === undefined &&
    reasons === undefined &&
    client === undefined &&
    part === undefined &&
    needed === undefined &&
    available === undefined
  ) {
    return undefined;
  }
  return {
    ...(path === undefined ? {} : { path }),
    ...(field === undefined ? {} : { field }),
    ...(reason === undefined ? {} : { reason }),
    ...(errors === undefined ? {} : { errors }),
    ...(reasons === undefined ? {} : { reasons }),
    ...(client === undefined ? {} : { client }),
    ...(part === undefined ? {} : { part }),
    ...(needed === undefined ? {} : { needed }),
    ...(available === undefined ? {} : { available }),
    ...(children === undefined ? {} : { children }),
  };
}

/** Khoá của `details.children` (backend level-authoring.service.ts). */
const LEVEL_CHILD_KEYS = [
  'lessons',
  'stories',
  'tests',
  'courseUnits',
  'videos',
  'questions',
  'grammarPoints',
  'examBlueprints',
  'questionSets',
  'words',
] as const;

function validCount(value: unknown): number | undefined {
  return Number.isSafeInteger(value) && (value as number) >= 0
    ? (value as number)
    : undefined;
}

function validString(value: unknown, maxLength: number): string | undefined {
  return typeof value === 'string' &&
    value.length > 0 &&
    value.length <= maxLength
    ? value
    : undefined;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function envelopeDetails(body: unknown): unknown {
  if (typeof body !== 'object' || body === null) return undefined;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) return undefined;
  return (error as { details?: unknown }).details;
}

function envelopeCode(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const error = (body as { error?: unknown }).error;
  if (typeof error !== 'object' || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}

export class BackendRequestError extends Error implements ApiFailure {
  status: number;
  kind: ApiFailureKind;
  retryable: boolean;
  requestId?: string;
  code?: string;
  details?: ApiErrorDetails;

  constructor(failure: ApiFailure) {
    super(failure.message);
    this.name = 'BackendRequestError';
    this.status = failure.status;
    this.kind = failure.kind;
    this.retryable = failure.retryable;
    this.requestId = failure.requestId;
    this.code = failure.code;
    this.details = failure.details;
  }
}

/** Backend 403 of a learner who must accept the current legal versions. */
export const CONSENT_REQUIRED_CODE = 'CONSENT_REQUIRED';

/**
 * True for a backend 401/403: the session is gone or not allowed. A 403
 * CONSENT_REQUIRED keeps the session (M1.7b2 B2a): the learner goes to
 * /consent instead of signing in again.
 */
export function isAuthFailure(error: unknown): boolean {
  return (
    error instanceof BackendRequestError &&
    (error.status === 401 ||
      (error.status === 403 && error.code !== CONSENT_REQUIRED_CODE))
  );
}

import { MEDIA_UPLOAD_BFF_TIMEOUT_CODE } from '@/features/media-upload/media-upload-values';

import { BackendRequestError, normalizeApiFailure } from './api-error';

const ALLOWED_PATHS = [
  /^\/api\/v1\/auth\/login$/,
  /^\/api\/v1\/auth\/register$/,
  /^\/api\/v1\/auth\/refresh$/,
  /^\/api\/v1\/auth\/logout$/,
  /^\/api\/v1\/auth\/me$/,
  /^\/api\/v1\/auth\/password-reset\/request$/,
  /^\/api\/v1\/auth\/password-reset\/confirm$/,
  /^\/api\/v1\/auth\/email-verification\/request$/,
  /^\/api\/v1\/auth\/email-verification\/confirm$/,
  /^\/api\/v1\/reminders\/opt-out$/,
  // M1.7b2 B1: public current legal versions, read by the sign-up page.
  /^\/api\/v1\/legal\/documents\/current$/,
  // M1.7b2 B2a: the learner's own consent state and its acceptance.
  /^\/api\/v1\/users\/me\/consents$/,
  /^\/api\/v1\/users\/me\/consents\/accept$/,
  // M1.7b2 B3 (Q190): the two optional consents a learner can switch.
  /^\/api\/v1\/users\/me\/consents\/optional\/(?:analytics|marketing|pronunciation)$/,
  // M1.7b2 B2b (Q189): data export and account deletion, allowed while blocked.
  /^\/api\/v1\/users\/me\/data-exports$/,
  /^\/api\/v1\/users\/me\/data-exports\/\d+\/download$/,
  /^\/api\/v1\/users\/me\/deletion-request$/,
  /^\/api\/v1\/admin\/cms\/exercises(?:\?.*)?$/,
  /^\/api\/v1\/admin\/cms\/exercises\/\d+$/,
  /^\/api\/v1\/admin\/cms\/exercises\/\d+\/revisions$/,
  /^\/api\/v1\/admin\/cms\/exercises\/\d+\/revisions\/\d+\/(?:reviews|publish)$/,
  /^\/api\/v1\/admin\/cms\/exercises\/\d+\/archive$/,
  // M3.8a Pha B: admin video CMS (A.8c, A.8d).
  /^\/api\/v1\/admin\/cms\/videos(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/videos\/subtitles\/(?:parse|preview|draft-from-youtube)$/,
  /^\/api\/v1\/admin\/cms\/videos\/\d+$/,
  /^\/api\/v1\/admin\/cms\/videos\/\d+\/(?:revisions|archive)$/,
  /^\/api\/v1\/admin\/cms\/videos\/\d+\/revisions\/\d+\/(?:reviews|publish)$/,
  // M5.1b2: nguồn dữ liệu (chỉ đọc, có query) + hai bước nhập bài tập.
  /^\/api\/v1\/admin\/cms\/data-sources(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/exercise-imports\/preview$/,
  /^\/api\/v1\/admin\/cms\/exercise-imports$/,
  // M5.4: hai bước nhập câu hỏi.
  /^\/api\/v1\/admin\/cms\/question-imports\/preview$/,
  /^\/api\/v1\/admin\/cms\/question-imports$/,
  // M5.4: hai bước nhập từ vựng.
  /^\/api\/v1\/admin\/cms\/word-imports\/preview$/,
  /^\/api\/v1\/admin\/cms\/word-imports$/,
  /^\/api\/v1\/admin\/cms\/lessons(?:\?.*)?$/,
  /^\/api\/v1\/admin\/cms\/lessons\/\d+$/,
  /^\/api\/v1\/admin\/cms\/lessons\/\d+\/revisions$/,
  /^\/api\/v1\/admin\/cms\/lessons\/\d+\/revisions\/\d+\/(?:reviews|publish)$/,
  /^\/api\/v1\/admin\/cms\/lessons\/\d+\/archive$/,
  /^\/api\/v1\/admin\/cms\/topics$/,
  /^\/api\/v1\/admin\/cms\/topics\/\d+$/,
  /^\/api\/v1\/admin\/cms\/topics\/\d+\/revisions$/,
  /^\/api\/v1\/admin\/cms\/topics\/\d+\/revisions\/\d+\/(?:reviews|publish)$/,
  /^\/api\/v1\/admin\/cms\/topics\/\d+\/archive$/,
  // M5.4: Level and Story CMS (api.md A.8j).
  /^\/api\/v1\/admin\/cms\/levels$/,
  /^\/api\/v1\/admin\/cms\/levels\/\d+$/,
  /^\/api\/v1\/admin\/cms\/levels\/\d+\/(?:publish|archive)$/,
  /^\/api\/v1\/admin\/cms\/stories(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/stories\/\d+$/,
  /^\/api\/v1\/admin\/cms\/stories\/\d+\/revisions$/,
  /^\/api\/v1\/admin\/cms\/stories\/\d+\/revisions\/\d+\/(?:reviews|publish)$/,
  /^\/api\/v1\/admin\/cms\/stories\/\d+\/archive$/,
  /^\/api\/v1\/admin\/cms\/words(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/words\/\d+$/,
  /^\/api\/v1\/admin\/cms\/words\/\d+\/revisions$/,
  /^\/api\/v1\/admin\/cms\/words\/\d+\/revisions\/\d+\/(?:reviews|publish)$/,
  /^\/api\/v1\/admin\/cms\/words\/\d+\/archive$/,
  // M1.2a (Q460): duyệt lô nghĩa theo lô. Chỉ GET danh sách nhận query.
  /^\/api\/v1\/admin\/cms\/meaning-batches(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/meaning-batches\/\d+$/,
  /^\/api\/v1\/admin\/cms\/meaning-batches\/\d+\/(?:approve|reject)$/,
  /^\/api\/v1\/admin\/cms\/meaning-batches\/rollback$/,
  // M5.4: hẹn giờ xuất bản (A.8h). Chỉ GET danh sách nhận query.
  /^\/api\/v1\/admin\/cms\/scheduled-publishes(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/scheduled-publishes\/\d+(?:\/cancel)?$/,
  // M5.4 (ADR-009 C3b-2): Course CMS. Chỉ GET danh sách khoá nhận query.
  /^\/api\/v1\/admin\/cms\/courses(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/courses\/\d+$/,
  /^\/api\/v1\/admin\/cms\/courses\/\d+\/(?:publish|archive)$/,
  /^\/api\/v1\/admin\/cms\/course-units$/,
  /^\/api\/v1\/admin\/cms\/course-units\/\d+$/,
  /^\/api\/v1\/admin\/cms\/course-units\/\d+\/(?:publish|archive|lessons)$/,
  /^\/api\/v1\/admin\/cms\/media(?:\?.*)?$/,
  /^\/api\/v1\/admin\/cms\/media\/\d+$/,
  /^\/api\/v1\/admin\/cms\/media\/\d+\/(?:archive|quarantine)$/,
  // M5.2a (TL-40): tải media, chỉ query dataSourceId số.
  /^\/api\/v1\/admin\/cms\/media\/ingestions\?dataSourceId=\d+$/,
  /^\/api\/v1\/admin\/cms\/media\/ingestions\?page=\d+&limit=\d+$/,
  /^\/api\/v1\/admin\/cms\/media\/ingestions\/\d+\/cleanup$/,
  // M4.1a (TL-88): ngân hàng câu hỏi. Chỉ các GET danh sách (questions,
  // counts, tags) nhận query string; route mutation không nhận query.
  /^\/api\/v1\/admin\/cms\/questions(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/questions\/counts(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/tags(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/questions\/\d+$/,
  /^\/api\/v1\/admin\/cms\/questions\/\d+\/revisions$/,
  /^\/api\/v1\/admin\/cms\/questions\/\d+\/revisions\/\d+\/(?:reviews|publish)$/,
  /^\/api\/v1\/admin\/cms\/questions\/\d+\/archive$/,
  // M4.1b (TL-105): trình xây dựng đề. GET danh sách nhận query string;
  // các route mutation/structure không nhận query.
  /^\/api\/v1\/admin\/cms\/tests(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/cms\/tests\/generate$/,
  /^\/api\/v1\/admin\/cms\/tests\/\d+$/,
  /^\/api\/v1\/admin\/cms\/tests\/\d+\/structure$/,
  /^\/api\/v1\/admin\/cms\/tests\/\d+\/(?:publish|archive|duplicate)$/,
  // M5.5: số liệu trang Tổng quan, chỉ nhận from/to.
  /^\/api\/v1\/admin\/dashboard(?:\?[^#]*)?$/,
  // M5.6, M5.7 (A.16): báo lỗi nội dung; chỉ GET danh sách nhận query.
  /^\/api\/v1\/content-reports(?:\?[^#]*)?$/,
  /^\/api\/v1\/content-reports\/\d+\/appeal$/,
  /^\/api\/v1\/admin\/content-reports(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/content-reports\/\d+$/,
  /^\/api\/v1\/admin\/content-reports\/\d+\/(?:appeal\/)?status$/,
  // M5.3 (TL-70): quản lý người dùng admin + nhật ký audit.
  /^\/api\/v1\/admin\/users(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/users\/\d+\/(?:role|suspend|unsuspend|deletion-request)$/,
  /^\/api\/v1\/admin\/audit-logs(?:\?[^#]*)?$/,
  // M7.4d1: kill switch, phản hồi AI (GET có query) và quyền trợ lý AI.
  /^\/api\/v1\/admin\/ai\/runtime$/,
  /^\/api\/v1\/admin\/ai\/feedback(?:\?[^#]*)?$/,
  /^\/api\/v1\/admin\/users\/\d+\/ai-access$/,
  /^\/api\/v1\/levels$/,
  /^\/api\/v1\/onboarding\/status$/,
  /^\/api\/v1\/onboarding\/levels$/,
  // M2.3b: A.6b placement routes (attempt, then result, review and apply).
  /^\/api\/v1\/onboarding\/placements(?:\/(?:current|latest-result))?$/,
  /^\/api\/v1\/onboarding\/placements\/\d+\/(?:answers|abandon|result|review|apply)$/,
  /^\/api\/v1\/onboarding\/goals$/,
  /^\/api\/v1\/onboarding\/goals\/current$/,
  /^\/api\/v1\/onboarding\/goals\/current\/reminder$/,
  /^\/api\/v1\/learning-plans$/,
  /^\/api\/v1\/learning\/home$/,
  /^\/api\/v1\/learning\/path$/,
  /^\/api\/v1\/learning\/courses$/,
  /^\/api\/v1\/learning\/courses\/[A-Z0-9_]{3,40}$/,
  /^\/api\/v1\/learning\/courses\/[A-Z0-9_]{3,40}\/enrollment$/,
  /^\/api\/v1\/learning\/current-course$/,
  /^\/api\/v1\/learning\/lessons\/\d+$/,
  // M3.8b: learner video list and player.
  /^\/api\/v1\/learning\/videos(?:\?[^#]*)?$/,
  /^\/api\/v1\/learning\/videos\/\d+$/,
  /^\/api\/v1\/learning\/lessons\/\d+\/activity$/,
  /^\/api\/v1\/learning\/lessons\/\d+\/(?:start|complete)$/,
  /^\/api\/v1\/learning\/topics\/\d+\/(?:start|complete)$/,
  /^\/api\/v1\/progress\/lessons\/\d+$/,
  // M3.6 (A.7d): the mistake book reads; the BFF rebuilds the query from known keys.
  /^\/api\/v1\/learning\/mistakes(?:\?(?:page|limit|source|status|lessonId|levelCode)=\w+(?:&(?:page|limit|source|status|lessonId|levelCode)=\w+)*)?$/,
  /^\/api\/v1\/learning\/mistakes\/summary(?:\?(?:source|status)=\w+(?:&(?:source|status)=\w+)*)?$/,
  /^\/api\/v1\/learning\/exercises\/\d+\/attempts$/,
  /^\/api\/v1\/media\/\d+\/access$/,
  /^\/api\/v1\/media\/\d+\/content$/,
  /^\/api\/v1\/dictionary\?query=[^&#]+$/,
  // Q569: machine translation for a query with no dictionary entry.
  /^\/api\/v1\/dictionary\/translate\?query=[^&#]+$/,
  /^\/api\/v1\/dictionary\/words\/\d+$/,
  /^\/api\/v1\/dictionary\/words\/\d+\/save$/,
  // Q481: Sổ từ, with page, limit, levelCode and q.
  /^\/api\/v1\/dictionary\/saved-words(?:\?[^#]*)?$/,
  /^\/api\/v1\/dictionary\/characters\/strokes\?hanzi=[^&#]+$/,
  // M3.4d: one URL-encoded character (3 or 4 UTF-8 bytes).
  /^\/api\/v1\/dictionary\/characters\/(?:%[0-9A-F]{2}){3,4}$/,
  // M4.2a (TL-118): exam intro + start. M4.2b Pha B (TL-134) adds the four
  // attempt routes; the question key is the snapshot key `q<number>` only.
  // M4.5 B1: the paginated learner list (query string filtered: level, skill,
  // sort, page, limit are all emitted by the list page service).
  /^\/api\/v1\/exam\/tests(?:\?[^#]*)?$/,
  /^\/api\/v1\/exam\/tests\/\d+$/,
  /^\/api\/v1\/exam\/tests\/\d+\/attempts$/,
  // M4.5 B3: the learner's read-only exam history.
  /^\/api\/v1\/exam\/attempts(?:\?[^#]*)?$/,
  /^\/api\/v1\/exam\/attempts\/\d+$/,
  /^\/api\/v1\/exam\/attempts\/\d+\/media-grants$/,
  // M4.2c Pha B (TL-159): one-way submit; no query string.
  /^\/api\/v1\/exam\/attempts\/\d+\/submit$/,
  // M4.3 Pha B (TL-171/TL-172): the stored result read; no query string.
  /^\/api\/v1\/exam\/attempts\/\d+\/result$/,
  // M4.5 B2b: the post-submit review read; server page only, no query string.
  /^\/api\/v1\/exam\/attempts\/\d+\/review$/,
  /^\/api\/v1\/exam\/attempts\/\d+\/answers$/,
  /^\/api\/v1\/exam\/attempts\/\d+\/answers\/q\d+$/,
  // M3.3a (Q258): the review queue and session routes (docs/api/api.md A.7b);
  // only the queue read takes a query, and only `limit`.
  /^\/api\/v1\/review\/queue(?:\?limit=\d+)?$/,
  /^\/api\/v1\/review\/sessions$/,
  /^\/api\/v1\/review\/sessions\/current$/,
  // M3.3b (Q268): the review overview of /learn/review.
  /^\/api\/v1\/review\/overview$/,
  // M3.3c (Q279/Q280): GET and PUT of the review settings panel.
  /^\/api\/v1\/review\/preferences$/,
  /^\/api\/v1\/review\/sessions\/\d+\/(?:reviews|complete)$/,
  // M7.4d2: learner AI status, history reads (with query) and the chat turn.
  /^\/api\/v1\/ai\/status$/,
  /^\/api\/v1\/ai\/conversations(?:\?[^#]*)?$/,
  /^\/api\/v1\/ai\/conversations\/[1-9]\d*\/messages(?:\?[^#]*)?$/,
  /^\/api\/v1\/ai\/chat$/,
  // M7.4d2 B1: feedback, tutor setting and deleting one conversation (the
  // list pattern above already covers DELETE of the whole history).
  /^\/api\/v1\/ai\/conversations\/[1-9]\d*$/,
  /^\/api\/v1\/ai\/messages\/[1-9]\d*\/feedback$/,
  /^\/api\/v1\/ai\/settings$/,
  // M7.2 1b: tone check of one recorded word (A.17).
  /^\/api\/v1\/pronunciation\/assessments$/,
];

/**
 * TL-40: ≥ trần MEDIA_UPLOAD_TIMEOUT_MS 120 000 của backend (env.validation.ts)
 * để backend tự trả 408 trước khi BFF bỏ cuộc.
 */
export const MEDIA_UPLOAD_BFF_TIMEOUT_MS = 125_000;

/** Raw requests wait at most this long for the response headers. */
const RAW_HEADERS_TIMEOUT_MS = 10_000;

/**
 * The backend sends the chat SSE headers with the first answer text; its
 * rag-api turn budget is 60 s.
 */
export const CHAT_STREAM_HEADERS_TIMEOUT_MS = 75_000;

type ClientOptions = {
  baseUrl: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
  requestIdFactory?: () => string;
  /** X-Forwarded-For value of the incoming browser request, if any. */
  forwardedFor?: () => Promise<string | undefined>;
};

type RawRequestOptions = {
  /** Query string, appended to the allowlisted path as given. */
  search?: URLSearchParams;
  headers?: Record<string, string>;
  /** Aborts the upstream request (for example when the browser leaves). */
  signal?: AbortSignal;
};

type StreamRequestOptions = {
  token: string;
  body: unknown;
  signal?: AbortSignal;
};

type UploadOptions = {
  token: string;
  /** Omitted for recordings (Q528): no Idempotency-Key is sent. */
  idempotencyKey?: string;
  /** Header multipart nguyên văn (có boundary). */
  contentType: string;
  body: ArrayBuffer;
  /** Default MEDIA_UPLOAD_BFF_TIMEOUT_MS. */
  timeoutMs?: number;
};

type RequestOptions = {
  token?: string;
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** Sent as `Idempotency-Key` (docs/api/api.md §A.7). */
  idempotencyKey?: string;
  /** Replaces the client's timeout for a call known to be slow. */
  timeoutMs?: number;
};

function isAllowedPath(path: string): boolean {
  return (
    path.startsWith('/') && ALLOWED_PATHS.some((pattern) => pattern.test(path))
  );
}

/**
 * The chain is forwarded verbatim, never reduced to its first entry: the
 * backend trusts one hop and reads the right-most address, which nginx
 * appended. The left part is client-controlled.
 */
export function clientForwardedFor(
  headers: Pick<Headers, 'get'>,
): string | undefined {
  for (const name of ['x-forwarded-for', 'x-real-ip']) {
    const value = headers.get(name)?.trim();
    if (value) return value;
  }
  return undefined;
}

export function createBackendClient(options: ClientOptions) {
  const fetchImpl = options.fetchImpl ?? fetch;
  const requestIdFactory =
    options.requestIdFactory ?? (() => crypto.randomUUID());

  /** The timeout covers only the wait for headers; the body is not read. */
  async function fetchUnread(
    path: string,
    init: RequestInit & { headers: Headers; signal?: AbortSignal },
    headersTimeoutMs: number,
    search?: URLSearchParams,
  ): Promise<Response> {
    if (!isAllowedPath(path)) {
      throw new BackendRequestError(
        normalizeApiFailure({ status: 400, requestId: requestIdFactory() }),
      );
    }
    const requestId = requestIdFactory();
    const forwardedFor = await options.forwardedFor?.();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), headersTimeoutMs);
    const signal = init.signal
      ? AbortSignal.any([controller.signal, init.signal])
      : controller.signal;
    const url = new URL(path, options.baseUrl);
    if (search) url.search = search.toString();
    try {
      init.headers.set('x-request-id', requestId);
      if (forwardedFor) init.headers.set('x-forwarded-for', forwardedFor);
      return await fetchImpl(url, { ...init, cache: 'no-store', signal });
    } catch {
      throw new BackendRequestError(
        controller.signal.aborted
          ? {
              status: 503,
              kind: 'timeout',
              message: 'The upstream request timed out.',
              retryable: true,
              requestId,
            }
          : normalizeApiFailure({ status: 503, requestId }),
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async request<T = unknown>(
      path: string,
      request: RequestOptions = {},
    ): Promise<T> {
      if (!isAllowedPath(path)) {
        throw new BackendRequestError(
          normalizeApiFailure({ status: 400, requestId: requestIdFactory() }),
        );
      }
      const requestId = requestIdFactory();
      const forwardedFor = await options.forwardedFor?.();
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(),
        request.timeoutMs ?? options.timeoutMs,
      );
      try {
        const headers = new Headers({
          accept: 'application/json',
          'x-request-id': requestId,
        });
        if (request.token)
          headers.set('authorization', `Bearer ${request.token}`);
        if (forwardedFor) headers.set('x-forwarded-for', forwardedFor);
        if (request.idempotencyKey)
          headers.set('idempotency-key', request.idempotencyKey);
        if (request.body !== undefined)
          headers.set('content-type', 'application/json');
        const response = await fetchImpl(new URL(path, options.baseUrl), {
          method: request.method ?? 'GET',
          headers,
          body:
            request.body === undefined
              ? undefined
              : JSON.stringify(request.body),
          cache: 'no-store',
          signal: controller.signal,
        });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new BackendRequestError(
            normalizeApiFailure({
              status: response.status,
              body,
              requestId: response.headers.get('x-request-id') ?? requestId,
            }),
          );
        }
        return body as T;
      } catch (error) {
        if (error instanceof BackendRequestError) throw error;
        if (controller.signal.aborted) {
          throw new BackendRequestError({
            status: 503,
            kind: 'timeout',
            message: 'The upstream request timed out.',
            retryable: true,
            requestId,
          });
        }
        throw new BackendRequestError(
          normalizeApiFailure({ status: 503, requestId }),
        );
      } finally {
        clearTimeout(timer);
      }
    },

    /**
     * POST multipart (request() chỉ gửi JSON). Chỉ chuyển tiếp content-type,
     * idempotency-key và bearer.
     * shortcut: đệm ≤ ~10 MiB mỗi request, chuyển sang stream request.body khi
     * tải đồng thời/giới hạn lớn hơn.
     */
    async upload<T = unknown>(
      path: string,
      request: UploadOptions,
    ): Promise<T> {
      if (!isAllowedPath(path)) {
        throw new BackendRequestError(
          normalizeApiFailure({ status: 400, requestId: requestIdFactory() }),
        );
      }
      const requestId = requestIdFactory();
      const forwardedFor = await options.forwardedFor?.();
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(),
        request.timeoutMs ?? MEDIA_UPLOAD_BFF_TIMEOUT_MS,
      );
      try {
        const headers = new Headers({
          accept: 'application/json',
          'x-request-id': requestId,
          authorization: `Bearer ${request.token}`,
          'content-type': request.contentType,
        });
        if (request.idempotencyKey)
          headers.set('idempotency-key', request.idempotencyKey);
        if (forwardedFor) headers.set('x-forwarded-for', forwardedFor);
        const response = await fetchImpl(new URL(path, options.baseUrl), {
          method: 'POST',
          headers,
          body: request.body,
          cache: 'no-store',
          signal: controller.signal,
        });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          throw new BackendRequestError(
            normalizeApiFailure({
              status: response.status,
              body,
              requestId: response.headers.get('x-request-id') ?? requestId,
            }),
          );
        }
        return body as T;
      } catch (error) {
        if (error instanceof BackendRequestError) throw error;
        if (controller.signal.aborted) {
          throw new BackendRequestError({
            status: 503,
            kind: 'timeout',
            message: 'The upstream request timed out.',
            retryable: true,
            requestId,
            ...(request.timeoutMs === undefined
              ? { code: MEDIA_UPLOAD_BFF_TIMEOUT_CODE }
              : {}),
          });
        }
        throw new BackendRequestError(
          normalizeApiFailure({ status: 503, requestId }),
        );
      } finally {
        clearTimeout(timer);
      }
    },

    /**
     * GET without a token whose response (any status) is returned as is, body
     * unread, for streaming. The timeout covers only the wait for headers.
     */
    async raw(
      path: string,
      request: RawRequestOptions = {},
    ): Promise<Response> {
      return fetchUnread(
        path,
        {
          method: 'GET',
          headers: new Headers(request.headers),
          signal: request.signal,
        },
        RAW_HEADERS_TIMEOUT_MS,
        request.search,
      );
    },

    /** POST JSON asking for `text/event-stream`; any status, body unread. */
    async postStream(
      path: string,
      request: StreamRequestOptions,
    ): Promise<Response> {
      return fetchUnread(
        path,
        {
          method: 'POST',
          headers: new Headers({
            accept: 'text/event-stream',
            authorization: `Bearer ${request.token}`,
            'content-type': 'application/json',
          }),
          body: JSON.stringify(request.body),
          signal: request.signal,
        },
        CHAT_STREAM_HEADERS_TIMEOUT_MS,
      );
    },
  };
}

export type BackendClient = ReturnType<typeof createBackendClient>;

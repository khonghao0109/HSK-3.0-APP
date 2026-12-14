import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import {
  exactOrigin,
  failure,
  token,
} from '@/features/content/content-route-handler';
import { IDEMPOTENCY_KEY_PATTERN } from '@/features/learner-lesson/lesson-player-model';
import { BackendRequestError } from '@/lib/api/api-error';
import { backend } from '@/lib/api/server-backend';

import {
  exerciseImportCommitSchema,
  exerciseImportPreviewEnvelopeSchema,
  importRowErrorSchema,
  questionImportCommitSchema,
  wordImportCommitSchema,
} from './exercise-import-contract';
import {
  EXERCISE_IMPORT_BFF_MAX_BYTES,
  EXERCISE_IMPORT_MAX_DISPLAYED_ERRORS,
} from './exercise-import-values';

/**
 * BFF nhập bài tập (M5.1b2, TL-27/TL-30; Z1/Z12), câu hỏi và từ vựng (M5.4): thứ tự kiểm thật là
 * Origin 403 → cookie 401 → Content-Length/body 413 → JSON 400 →
 * (commit: key 400) → backend. Chỉ `code`/`details` đã lọc của
 * BackendRequestError đi tiếp (TL-31 để client map 422 và giữ details.errors).
 */
type ImportEndpoints = {
  previewPath: string;
  commitPath: string;
  commitSchema:
    | typeof exerciseImportCommitSchema
    | typeof questionImportCommitSchema
    | typeof wordImportCommitSchema;
};

const EXERCISE_IMPORT: ImportEndpoints = {
  previewPath: '/api/v1/admin/cms/exercise-imports/preview',
  commitPath: '/api/v1/admin/cms/exercise-imports',
  commitSchema: exerciseImportCommitSchema,
};

/** M5.4 (A.8i): cùng biên BFF, khác endpoint và shape commit. */
const QUESTION_IMPORT: ImportEndpoints = {
  previewPath: '/api/v1/admin/cms/question-imports/preview',
  commitPath: '/api/v1/admin/cms/question-imports',
  commitSchema: questionImportCommitSchema,
};

/** M5.4 (A.8k): nhập từ vựng. */
const WORD_IMPORT: ImportEndpoints = {
  previewPath: '/api/v1/admin/cms/word-imports/preview',
  commitPath: '/api/v1/admin/cms/word-imports',
  commitSchema: wordImportCommitSchema,
};

/** Z10: mã máy của lỗi thiếu/sai Idempotency-Key để client/e2e khẳng định. */
export const INVALID_IDEMPOTENCY_KEY = 'INVALID_IDEMPOTENCY_KEY';

type BodyResult =
  { ok: true; body: unknown } | { ok: false; response: NextResponse };

function tooLarge(): NextResponse {
  return failure(413);
}

/** Cũng dùng cho BFF lô nghĩa (M1.2a): cùng giới hạn JSON 100 KB của backend. */
export async function readBody(request: NextRequest): Promise<BodyResult> {
  // Z12: header Content-Length khai báo quá lớn → 413 trước khi đọc body.
  const declared = request.headers.get('content-length');
  if (declared !== null) {
    const declaredBytes = Number(declared);
    if (
      Number.isFinite(declaredBytes) &&
      declaredBytes > EXERCISE_IMPORT_BFF_MAX_BYTES
    ) {
      return { ok: false, response: tooLarge() };
    }
  }
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, response: failure(400) };
  }
  // Giữ kiểm sau khi đọc cho request không có Content-Length.
  if (Buffer.byteLength(text, 'utf8') > EXERCISE_IMPORT_BFF_MAX_BYTES) {
    return { ok: false, response: tooLarge() };
  }
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, response: failure(400) };
  }
}

function noStore(payload: unknown): NextResponse {
  const response = NextResponse.json(payload);
  response.headers.set('cache-control', 'no-store');
  return response;
}

function relay(error: unknown): NextResponse {
  if (error instanceof BackendRequestError) {
    return failure(error.status, error.code, error.details);
  }
  return failure(503);
}

async function forwardPreview(
  endpoints: ImportEndpoints,
  session: string,
  body: unknown,
): Promise<NextResponse> {
  try {
    const envelope = exerciseImportPreviewEnvelopeSchema.parse(
      await backend.request(endpoints.previewPath, {
        token: session,
        method: 'POST',
        body,
      }),
    );
    // Z1: validate từng lỗi (shape/length), giữ thứ tự backend, cắt 100 đầu.
    const errors = envelope.data.errors.map((entry) =>
      importRowErrorSchema.parse(entry),
    );
    return noStore({
      success: true,
      data: {
        ...envelope.data,
        errors: errors.slice(0, EXERCISE_IMPORT_MAX_DISPLAYED_ERRORS),
        errorsTotal: errors.length,
      },
    });
  } catch (error) {
    return relay(error);
  }
}

async function forwardCommit(
  endpoints: ImportEndpoints,
  session: string,
  body: unknown,
  idempotencyKey: string,
): Promise<NextResponse> {
  try {
    const parsed = endpoints.commitSchema.parse(
      await backend.request(endpoints.commitPath, {
        token: session,
        method: 'POST',
        body,
        idempotencyKey,
      }),
    );
    return noStore(parsed);
  } catch (error) {
    return relay(error);
  }
}

async function handlePreview(
  request: NextRequest,
  endpoints: ImportEndpoints,
): Promise<NextResponse> {
  if (!exactOrigin(request)) return failure(403);
  const session = token(request);
  if (!session) return failure(401);
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  return forwardPreview(endpoints, session, parsed.body);
}

async function handleCommit(
  request: NextRequest,
  endpoints: ImportEndpoints,
): Promise<NextResponse> {
  if (!exactOrigin(request)) return failure(403);
  const session = token(request);
  if (!session) return failure(401);
  const parsed = await readBody(request);
  if (!parsed.ok) return parsed.response;
  const idempotencyKey = request.headers.get('idempotency-key')?.trim() ?? '';
  if (!IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    return failure(400, INVALID_IDEMPOTENCY_KEY);
  }
  return forwardCommit(endpoints, session, parsed.body, idempotencyKey);
}

export function handleExerciseImportPreview(
  request: NextRequest,
): Promise<NextResponse> {
  return handlePreview(request, EXERCISE_IMPORT);
}

export function handleExerciseImportCommit(
  request: NextRequest,
): Promise<NextResponse> {
  return handleCommit(request, EXERCISE_IMPORT);
}

export function handleQuestionImportPreview(
  request: NextRequest,
): Promise<NextResponse> {
  return handlePreview(request, QUESTION_IMPORT);
}

export function handleQuestionImportCommit(
  request: NextRequest,
): Promise<NextResponse> {
  return handleCommit(request, QUESTION_IMPORT);
}

export function handleWordImportPreview(
  request: NextRequest,
): Promise<NextResponse> {
  return handlePreview(request, WORD_IMPORT);
}

export function handleWordImportCommit(
  request: NextRequest,
): Promise<NextResponse> {
  return handleCommit(request, WORD_IMPORT);
}

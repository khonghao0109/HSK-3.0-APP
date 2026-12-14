import { describe, expect, it } from 'vitest';

import {
  API_ERROR_DETAILS_LIMITS,
  BackendRequestError,
  isAuthFailure,
  normalizeApiFailure,
} from './api-error';

describe('safe API error normalization', () => {
  it.each([
    [400, 'invalid_request', false],
    [401, 'session_expired', false],
    [403, 'forbidden', false],
    [404, 'not_found', false],
    [409, 'conflict', false],
    [422, 'validation', false],
    [429, 'rate_limited', true],
    [503, 'unavailable', true],
  ] as const)('maps HTTP %i to %s', (status, kind, retryable) => {
    expect(
      normalizeApiFailure({ status, body: { message: 'raw backend message' } }),
    ).toMatchObject({ status, kind, retryable });
  });

  it('never reflects backend payloads, credentials, SQL, or authoritative answers', () => {
    const secret = 'postgresql://admin:password@production/hsk';
    const error = normalizeApiFailure({
      status: 500,
      body: { message: secret, sql: 'SELECT answer FROM LessonExercise' },
      requestId: 'request-safe-123',
    });
    expect(JSON.stringify(error)).not.toContain(secret);
    expect(JSON.stringify(error)).not.toContain('SELECT answer');
    expect(error.requestId).toBe('request-safe-123');
  });

  it('keeps the string error.code of a backend error envelope', () => {
    const failure = normalizeApiFailure({
      status: 400,
      body: {
        success: false,
        error: { code: 'INVALID_RESET_TOKEN', message: 'expired' },
      },
    });
    expect(failure).toMatchObject({
      status: 400,
      kind: 'invalid_request',
      message: 'The request is not valid.',
      code: 'INVALID_RESET_TOKEN',
    });
    expect(new BackendRequestError(failure).code).toBe('INVALID_RESET_TOKEN');
  });

  it('keeps details.client only as web or mobile (GĐ5-CLOSE F10: OAuth callback errors)', () => {
    const withClient = (client: unknown) =>
      normalizeApiFailure({
        status: 404,
        body: {
          success: false,
          error: {
            code: 'OAUTH_ACCOUNT_NOT_FOUND',
            message: 'x',
            details: { client },
          },
        },
      }).details;
    expect(withClient('mobile')).toEqual({ client: 'mobile' });
    expect(withClient('web')).toEqual({ client: 'web' });
    expect(withClient('admin')).toBeUndefined();
    expect(withClient(1)).toBeUndefined();
  });

  it('keeps details.field and details.reason for structure save errors (M4.1b R2, C1)', () => {
    const failure = normalizeApiFailure({
      status: 409,
      body: {
        success: false,
        error: {
          code: 'TEST_QUESTION_NOT_USABLE',
          message: 'not usable',
          details: {
            field: 'sections[0].groups[0].questionIds[0]',
            reason: 'archived',
            pathHint: 'ignored',
            fieldTooLong: `f${'x'.repeat(
              API_ERROR_DETAILS_LIMITS.maxFieldLength,
            )}`,
          },
        },
      },
    });
    expect(failure.details).toEqual({
      field: 'sections[0].groups[0].questionIds[0]',
      reason: 'archived',
    });

    const oversized = normalizeApiFailure({
      status: 409,
      body: {
        success: false,
        error: {
          code: 'MEDIA_NOT_USABLE',
          message: 'not usable',
          details: {
            field: `s${'x'.repeat(API_ERROR_DETAILS_LIMITS.maxFieldLength)}`,
            reason: 'r'.repeat(API_ERROR_DETAILS_LIMITS.maxReasonLength + 1),
          },
        },
      },
    });
    expect(oversized.details).toBeUndefined();
  });

  it('keeps part/needed/available of a blueprint pool shortage (Q357)', () => {
    const failure = normalizeApiFailure({
      status: 422,
      body: {
        success: false,
        error: {
          code: 'BLUEPRINT_POOL_INSUFFICIENT',
          message: 'pool',
          details: { part: 'r1', needed: 5, available: 2, fromSet: true },
        },
      },
    });
    expect(failure.details).toEqual({ part: 'r1', needed: 5, available: 2 });
    const invalid = normalizeApiFailure({
      status: 422,
      body: {
        success: false,
        error: {
          code: 'BLUEPRINT_POOL_INSUFFICIENT',
          message: 'pool',
          details: { part: 'p'.repeat(65), needed: -1, available: 1.5 },
        },
      },
    });
    expect(invalid.details).toBeUndefined();
  });

  it('keeps the known child counts of LEVEL_HAS_PUBLISHED_CHILDREN (M5.4)', () => {
    const failure = normalizeApiFailure({
      status: 409,
      body: {
        success: false,
        error: {
          code: 'LEVEL_HAS_PUBLISHED_CHILDREN',
          message: 'children',
          details: {
            children: {
              lessons: 3,
              stories: 1,
              tests: 0,
              courseUnits: 0,
              videos: 0,
              questions: 2,
              grammarPoints: 0,
              examBlueprints: 0,
              questionSets: 0,
              words: 4,
              secret: 9,
              tests2: 'x',
            },
          },
        },
      },
    });
    expect(failure.details).toEqual({
      children: {
        lessons: 3,
        stories: 1,
        tests: 0,
        courseUnits: 0,
        videos: 0,
        questions: 2,
        grammarPoints: 0,
        examBlueprints: 0,
        questionSets: 0,
        words: 4,
      },
    });
    const invalid = normalizeApiFailure({
      status: 409,
      body: {
        success: false,
        error: {
          code: 'LEVEL_HAS_PUBLISHED_CHILDREN',
          message: 'children',
          details: { children: { lessons: -1, stories: 1.5, other: 2 } },
        },
      },
    });
    expect(invalid.details).toBeUndefined();
  });

  it('keeps only the filtered path and per-row errors of details (M5.1b1, F1)', () => {
    const failure = normalizeApiFailure({
      status: 422,
      body: {
        success: false,
        error: {
          code: 'invalid_token_set',
          message: 'LessonExercise validation failed at answer.tokenIds.',
          details: {
            path: 'answer.tokenIds',
            errors: [
              { rowNumber: 1, code: 'missing_field', path: 'prompt' },
              {
                rowNumber: 2,
                code: 'invalid_stable_id',
                path: 'content.tokens[0].id',
              },
              { rowNumber: '2', code: 'string_row_number', path: 'prompt' },
              { rowNumber: 3, code: 'x'.repeat(65), path: 'prompt' },
              { rowNumber: 4, code: 'valid_code', path: `p${'x'.repeat(201)}` },
              { rowNumber: 5, code: '', path: 'prompt' },
              'not-a-row',
            ],
            sql: 'SELECT answer FROM LessonExercise',
            authorId: 7,
            pathHint: 'ignored',
          },
        },
      },
    });
    expect(failure.details).toEqual({
      path: 'answer.tokenIds',
      errors: [
        { rowNumber: 1, code: 'missing_field', path: 'prompt' },
        {
          rowNumber: 2,
          code: 'invalid_stable_id',
          path: 'content.tokens[0].id',
        },
      ],
    });
    expect(JSON.stringify(failure)).not.toContain('SELECT answer');
    expect(JSON.stringify(failure)).not.toContain('ignored');
    const error = new BackendRequestError(failure);
    expect(error.details).toEqual(failure.details);
  });

  it('caps details.errors at 100 rows and drops over-long details entirely', () => {
    const rows = Array.from({ length: 130 }, (_, index) => ({
      rowNumber: index + 1,
      code: 'invalid_row',
      path: `rows[${index}]`,
    }));
    const capped = normalizeApiFailure({
      status: 422,
      body: {
        success: false,
        error: { code: 'import_invalid', details: { errors: rows } },
      },
    });
    expect(capped.details?.errors).toHaveLength(
      API_ERROR_DETAILS_LIMITS.maxErrors,
    );
    expect(capped.details?.errors?.[0]).toEqual({
      rowNumber: 1,
      code: 'invalid_row',
      path: 'rows[0]',
    });
    expect(capped.details?.errors?.[99]).toEqual({
      rowNumber: 100,
      code: 'invalid_row',
      path: 'rows[99]',
    });

    const tooLong = normalizeApiFailure({
      status: 422,
      body: {
        success: false,
        error: {
          details: {
            path: `p${'x'.repeat(API_ERROR_DETAILS_LIMITS.maxPathLength)}`,
            errors: 'not-an-array',
            metadata: { sql: 'SELECT 1' },
          },
        },
      },
    });
    expect('details' in tooLong).toBe(false);

    const unknownOnly = normalizeApiFailure({
      status: 422,
      body: { success: false, error: { details: { sql: 'SELECT 1' } } },
    });
    expect('details' in unknownOnly).toBe(false);
  });

  it.each([
    ['no body', undefined],
    ['a body that was not JSON', null],
    ['a text body', 'Bad Gateway'],
    ['a non-string code', { success: false, error: { code: 400 } }],
    ['an envelope without error', { success: false }],
  ])('leaves code undefined for %s', (_label, body) => {
    const failure = normalizeApiFailure({ status: 400, body });
    expect(failure.code).toBeUndefined();
    expect('code' in failure).toBe(false);
    expect(new BackendRequestError(failure).code).toBeUndefined();
  });
});

describe('isAuthFailure (M1.7b2 B2a)', () => {
  const failure = (status: number, code?: string) =>
    new BackendRequestError(
      normalizeApiFailure({
        status,
        body: code === undefined ? null : { error: { code } },
      }),
    );

  it('keeps 401 and plain 403 as a lost session', () => {
    expect(isAuthFailure(failure(401))).toBe(true);
    expect(isAuthFailure(failure(403))).toBe(true);
  });

  it('does not treat CONSENT_REQUIRED as a lost session', () => {
    expect(isAuthFailure(failure(403, 'CONSENT_REQUIRED'))).toBe(false);
  });

  it('gives the consent 403 its own kind', () => {
    expect(
      normalizeApiFailure({
        status: 403,
        body: { error: { code: 'CONSENT_REQUIRED' } },
      }).kind,
    ).toBe('consent_required');
  });
});

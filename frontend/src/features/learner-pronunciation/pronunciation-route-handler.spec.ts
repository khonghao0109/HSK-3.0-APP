import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';

import { BackendRequestError, normalizeApiFailure } from '@/lib/api/api-error';

import {
  handlePronunciationAssessment,
  PRONUNCIATION_BFF_MAX_BYTES,
} from './pronunciation-route-handler';

const appOrigin = 'http://127.0.0.1:3200';
const contentType = 'multipart/form-data; boundary=----hsk';
const bytes = new Uint8Array([1, 2, 3, 4]);

const assessed = {
  success: true,
  data: {
    wordId: 7,
    experimental: true,
    syllables: [
      {
        hanzi: '家',
        pinyin: 'jiā',
        expectedTone: 1,
        acceptedTones: [1],
        heardTone: null,
        verdict: 'uncertain',
        initialFinal: 'not_scored',
      },
    ],
  },
  meta: { requestId: 'r', timestamp: 't' },
};

type Overrides = {
  origin?: string;
  cookie?: string;
  contentType?: string;
  length?: string | null;
  body?: Uint8Array<ArrayBuffer>;
};

function assess(overrides: Overrides = {}, upload = vi.fn()) {
  const body = overrides.body ?? bytes;
  const headers = new Headers({
    origin: overrides.origin ?? appOrigin,
    cookie: overrides.cookie ?? 'hsk_learner_session=learner-token',
    'content-type': overrides.contentType ?? contentType,
    'idempotency-key': 'sent-by-a-client',
  });
  const length = overrides.length ?? String(body.byteLength);
  if (overrides.length !== null) headers.set('content-length', length);
  return handlePronunciationAssessment(
    new NextRequest(`${appOrigin}/api/learner/pronunciation/assessments`, {
      method: 'POST',
      headers,
      body,
    }),
    {
      appOrigin,
      learnerCookieName: 'hsk_learner_session',
      production: false,
      uploadBackend: upload,
    },
  );
}

const refuse = (status: number, code?: string) =>
  vi.fn().mockRejectedValue(
    new BackendRequestError(
      normalizeApiFailure({
        status,
        body: code === undefined ? null : { error: { code } },
      }),
    ),
  );

const codeOf = async (response: Response) =>
  ((await response.json()) as { error: { code?: string } }).error.code;

describe('handlePronunciationAssessment (M7.2 1b)', () => {
  it('checks Origin, learner cookie, type, then the declared size before reading', async () => {
    const upload = vi.fn().mockResolvedValue(assessed);
    const broken: Overrides = {
      origin: 'http://evil.example',
      // The admin cookie is no learner session.
      cookie: 'hsk_admin_session=admin-token',
      contentType: 'application/json',
      length: null,
    };
    const statuses: number[] = [];
    for (const fix of ['origin', 'cookie', 'contentType', 'length'] as const) {
      statuses.push((await assess(broken, upload)).status);
      delete broken[fix];
    }
    for (const length of [String(PRONUNCIATION_BFF_MAX_BYTES + 1), '3']) {
      statuses.push((await assess({ length }, upload)).status);
    }
    expect(statuses).toEqual([403, 401, 415, 411, 413, 400]);
    expect(upload).not.toHaveBeenCalled();
    expect(PRONUNCIATION_BFF_MAX_BYTES).toBe(528 * 1024);
  });

  it('refuses a body over the limit even when Content-Length says less', async () => {
    const upload = vi.fn();
    const body = new Uint8Array(PRONUNCIATION_BFF_MAX_BYTES + 1);
    expect((await assess({ body, length: '10' }, upload)).status).toBe(413);
    expect(upload).not.toHaveBeenCalled();
  });

  it('forwards the body, its type and the learner token, with no Idempotency-Key (Q528)', async () => {
    const upload = vi.fn().mockResolvedValue(assessed);
    const response = await assess({}, upload);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      success: true,
      data: assessed.data,
    });
    const [path, options] = upload.mock.calls[0] ?? [];
    expect(path).toBe('/api/v1/pronunciation/assessments');
    expect(Object.keys(options).sort()).toEqual([
      'body',
      'contentType',
      'timeoutMs',
      'token',
    ]);
    expect(options).toMatchObject({
      token: 'learner-token',
      contentType,
      timeoutMs: 15_000,
    });
    expect(new Uint8Array(options.body)).toEqual(bytes);
  });

  it('keeps the learner signed in on PRONUNCIATION_CONSENT_REQUIRED', async () => {
    const response = await assess(
      {},
      refuse(403, 'PRONUNCIATION_CONSENT_REQUIRED'),
    );
    expect(response.status).toBe(403);
    expect(response.headers.getSetCookie()).toEqual([]);
    expect(await codeOf(response)).toBe('PRONUNCIATION_CONSENT_REQUIRED');
  });

  it('marks the 403 of the terms gate and clears the session on any other 401 or 403', async () => {
    const gate = await assess({}, refuse(403, 'CONSENT_REQUIRED'));
    expect(gate.headers.get('x-hsk-consent')).toBe('required');
    expect(gate.headers.getSetCookie()).toEqual([]);
    for (const status of [401, 403]) {
      const response = await assess({}, refuse(status));
      expect(response.status).toBe(status);
      expect(response.headers.getSetCookie().join(';')).toContain(
        'hsk_learner_session=;',
      );
    }
  });

  it.each([
    [400, 'REQUEST_VALIDATION_FAILED'],
    [404, 'WORD_NOT_FOUND'],
    [413, 'UPLOAD_TOO_LARGE'],
    [415, 'PRONUNCIATION_AUDIO_UNSUPPORTED'],
    [422, 'PRONUNCIATION_AUDIO_TOO_LONG'],
    [429, 'TOO_MANY_REQUESTS'],
    [503, 'PRONUNCIATION_BUSY'],
  ])('passes a backend %i %s on', async (status, code) => {
    const response = await assess({}, refuse(status, code));
    expect(response.status).toBe(status);
    expect(await codeOf(response)).toBe(code);
  });

  it('answers 503 for any other failure and for an unexpected reply', async () => {
    for (const upload of [
      refuse(500, 'INTERNAL'),
      refuse(409, 'CONFLICT'),
      vi.fn().mockRejectedValue(new Error('boom')),
      vi.fn().mockResolvedValue({ success: true, data: { wordId: 7 } }),
    ]) {
      const response = await assess({}, upload);
      expect(response.status).toBe(503);
      expect(await codeOf(response)).toBeUndefined();
    }
  });
});

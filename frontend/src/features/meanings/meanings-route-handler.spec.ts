import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BackendRequestError } from '@/lib/api/api-error';

const { backendRequest } = vi.hoisted(() => ({ backendRequest: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({
  backend: { request: backendRequest },
}));

import {
  handleMeaningBatchAction,
  handleMeaningBatchRollback,
  handleMeaningBatchUpload,
} from './meanings-route-handler';

const ORIGIN = 'http://127.0.0.1:3200';
const meta = { requestId: 'r', timestamp: '2026-12-11T09:00:00.000Z' };
const SHA = 'b'.repeat(64);
const KEY = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';
const row = {
  id: 7,
  batchId: 'hsk1-vi-91',
  dataSourceCode: 'HSK30_VI_HSK1_B91',
  fileName: 'batch-91.json',
  entries: 1,
  createdBy: { id: 1, name: 'Admin' },
  createdAt: '2026-12-11T02:00:00.000Z',
  status: 'ready',
  reviewer: null,
  reviewedAt: null,
  origin: 'cms',
};

function request(
  url: string,
  init: {
    origin?: string | null;
    body?: string;
    session?: boolean;
    key?: string;
    contentLength?: string;
  } = {},
) {
  const headers = new Headers({ 'content-type': 'application/json' });
  const origin = init.origin === undefined ? ORIGIN : init.origin;
  if (origin) headers.set('origin', origin);
  if (init.session !== false)
    headers.set('cookie', 'hsk_admin_session=test-token');
  if (init.key) headers.set('idempotency-key', init.key);
  if (init.contentLength) headers.set('content-length', init.contentLength);
  return new NextRequest(url, {
    method: 'POST',
    headers,
    body: init.body ?? '{}',
  });
}

beforeEach(() => backendRequest.mockReset());

describe('meaning batch BFF (M1.2a)', () => {
  it('upload forwards body, session and Idempotency-Key, returns issues', async () => {
    const issues = [
      { code: 'word_not_found', path: 'entries[0]', message: 'x' },
    ];
    backendRequest.mockResolvedValueOnce({
      success: true,
      data: {
        ...row,
        status: 'failed',
        contentSha256: SHA,
        issues,
        idempotent: false,
      },
      meta,
    });
    const body = {
      fileName: 'batch-91.json',
      batch: { batchId: 'hsk1-vi-91' },
    };
    const response = await handleMeaningBatchUpload(
      request(`${ORIGIN}/api/admin/meanings`, {
        body: JSON.stringify(body),
        key: KEY,
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(backendRequest).toHaveBeenCalledWith(
      '/api/v1/admin/cms/meaning-batches',
      { token: 'test-token', method: 'POST', body, idempotencyKey: KEY },
    );
    const json = await response.json();
    expect(json.data.issues).toEqual(issues);
    expect(json.data.status).toBe('failed');
  });

  it.each([
    ['missing origin', { origin: null, key: KEY }, 403],
    ['cross origin', { origin: 'https://attacker.example', key: KEY }, 403],
    ['no session', { session: false, key: KEY }, 401],
    ['missing key', {}, 400],
    ['bad key', { key: 'bad key!' }, 400],
    ['declared too large', { key: KEY, contentLength: '102401' }, 413],
    [
      'body too large',
      { key: KEY, body: JSON.stringify({ x: 'a'.repeat(102_400) }) },
      413,
    ],
    ['not JSON', { key: KEY, body: '{' }, 400],
  ] as const)(
    'upload rejects %s before the backend',
    async (_n, init, status) => {
      const response = await handleMeaningBatchUpload(
        request(`${ORIGIN}/api/admin/meanings`, init),
      );
      expect(response.status).toBe(status);
      expect(backendRequest).not.toHaveBeenCalled();
    },
  );

  it('relays the backend 409 code (duplicate)', async () => {
    backendRequest.mockRejectedValueOnce(
      new BackendRequestError({
        status: 409,
        kind: 'conflict',
        message: 'dup',
        retryable: false,
        code: 'MEANING_BATCH_DUPLICATE',
      }),
    );
    const response = await handleMeaningBatchUpload(
      request(`${ORIGIN}/api/admin/meanings`, { key: KEY }),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('MEANING_BATCH_DUPLICATE');
  });

  it('approve posts the hash confirmation to the numeric batch', async () => {
    backendRequest.mockResolvedValueOnce({
      success: true,
      data: {
        id: 7,
        plan: { meaningsToCreate: 1, examplesToCreate: 1 },
        reviewer: 'Admin',
        reviewedAt: '2026-12-11',
        selfApproved: true,
      },
      meta,
    });
    const body = { contentSha256: SHA, confirmed: true };
    const response = await handleMeaningBatchAction(
      request(`${ORIGIN}/api/admin/meanings/7/approve`, {
        body: JSON.stringify(body),
      }),
      '7',
      'approve',
    );
    expect(response.status).toBe(200);
    expect(backendRequest).toHaveBeenCalledWith(
      '/api/v1/admin/cms/meaning-batches/7/approve',
      { token: 'test-token', method: 'POST', body },
    );
    expect((await response.json()).data.selfApproved).toBe(true);
  });

  it('reject relays NOT_READY and refuses a non-numeric id', async () => {
    backendRequest.mockRejectedValueOnce(
      new BackendRequestError({
        status: 409,
        kind: 'conflict',
        message: 'x',
        retryable: false,
        code: 'MEANING_BATCH_NOT_READY',
      }),
    );
    const conflict = await handleMeaningBatchAction(
      request(`${ORIGIN}/api/admin/meanings/7/reject`, {
        body: JSON.stringify({ note: 'sai nghĩa' }),
      }),
      '7',
      'reject',
    );
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).error.code).toBe('MEANING_BATCH_NOT_READY');

    const bad = await handleMeaningBatchAction(
      request(`${ORIGIN}/api/admin/meanings/x/reject`),
      '7a',
      'reject',
    );
    expect(bad.status).toBe(400);
    expect(backendRequest).toHaveBeenCalledTimes(1);
  });

  it('rollback forwards code and reason; cross origin is refused', async () => {
    backendRequest.mockResolvedValueOnce({
      success: true,
      data: {
        dataSourceCode: 'HSK30_VI_HSK1_B91',
        importJobId: 7,
        counts: { examples: 1, meanings: 1 },
      },
      meta,
    });
    const body = { dataSourceCode: 'HSK30_VI_HSK1_B91', reason: 'dịch sai' };
    const response = await handleMeaningBatchRollback(
      request(`${ORIGIN}/api/admin/meanings/rollback`, {
        body: JSON.stringify(body),
      }),
    );
    expect(response.status).toBe(200);
    expect(backendRequest).toHaveBeenCalledWith(
      '/api/v1/admin/cms/meaning-batches/rollback',
      { token: 'test-token', method: 'POST', body },
    );
    const forbidden = await handleMeaningBatchRollback(
      request(`${ORIGIN}/api/admin/meanings/rollback`, {
        origin: 'https://attacker.example',
      }),
    );
    expect(forbidden.status).toBe(403);
    expect(backendRequest).toHaveBeenCalledTimes(1);
  });
});

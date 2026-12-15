import { describe, expect, it } from 'vitest';

import {
  meaningBatchDetailSchema,
  meaningBatchListSchema,
} from './meanings-contract';
import {
  MEANINGS_TEXT,
  meaningBatchErrorMessage,
  parseMeaningBatchQuery,
  prepareMeaningBatchUpload,
} from './meanings-values';

const meta = { requestId: 'r', timestamp: '2026-12-11T09:00:00.000Z' };
const SHA = 'a'.repeat(64);
const row = {
  id: 7,
  batchId: 'hsk1-vi-91',
  dataSourceCode: 'HSK30_VI_HSK1_B91',
  fileName: 'batch-91.json',
  entries: 2,
  createdBy: { id: 1, name: 'Admin' },
  createdAt: '2026-12-11T02:00:00.000Z',
  status: 'ready',
  reviewer: null,
  reviewedAt: null,
  origin: 'cms',
};

describe('meaning batch contract (M1.2a)', () => {
  it('parses a page with a CLI row (id null)', () => {
    const parsed = meaningBatchListSchema.parse({
      success: true,
      data: [row, { ...row, id: null, origin: 'cli', status: 'approved' }],
      meta: {
        ...meta,
        pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
      },
    });
    expect(parsed.data[1]?.id).toBeNull();
    expect(parsed.meta.total).toBe(2);
  });

  it('keeps only lessons of the batch and rejects a malformed hash', () => {
    const detail = {
      ...row,
      contentSha256: SHA,
      issues: [],
      lastError: null,
      rejection: null,
      rollback: null,
      reviewedBy: null,
      batch: { lessons: [1, 2], entries: [{ hanzi: '我' }] },
      plan: { meaningsToCreate: 2, examplesToCreate: 2, dataSourceCode: 'x' },
      planError: null,
      diff: [],
    };
    const parsed = meaningBatchDetailSchema.parse({
      success: true,
      data: detail,
      meta,
    });
    expect(parsed.data.batch).toEqual({ lessons: [1, 2] });
    expect(() =>
      meaningBatchDetailSchema.parse({
        success: true,
        data: { ...detail, contentSha256: 'xyz' },
        meta,
      }),
    ).toThrow();
  });
});

describe('meaning batch values (M1.2a)', () => {
  it('prepares the upload body and checks extension, JSON and size', () => {
    const ok = prepareMeaningBatchUpload(' batch-91.json ', '{"batchId":"x"}');
    expect(ok).toEqual({
      ok: true,
      body: JSON.stringify({
        fileName: 'batch-91.json',
        batch: { batchId: 'x' },
      }),
    });
    expect(prepareMeaningBatchUpload('a.txt', '{}')).toEqual({
      ok: false,
      message: MEANINGS_TEXT.notJson,
    });
    expect(prepareMeaningBatchUpload('a.json', '{')).toEqual({
      ok: false,
      message: MEANINGS_TEXT.invalidJson,
    });
    expect(prepareMeaningBatchUpload('a.json', '[]')).toEqual({
      ok: false,
      message: MEANINGS_TEXT.notObject,
    });
    // 34 000 chữ Hán × 3 byte UTF-8 > 100 000 byte dù chuỗi ngắn hơn.
    const big = JSON.stringify({ note: '我'.repeat(34_000) });
    expect(prepareMeaningBatchUpload('a.json', big)).toEqual({
      ok: false,
      message: MEANINGS_TEXT.tooLarge,
    });
  });

  it('parses the list query and maps backend codes to Vietnamese', () => {
    expect(parseMeaningBatchQuery({ page: '2', status: 'ready' })).toEqual({
      page: 2,
      status: 'ready',
    });
    expect(parseMeaningBatchQuery({ page: '-1', status: 'importing' })).toEqual(
      { page: 1 },
    );
    expect(meaningBatchErrorMessage(409, 'MEANING_BATCH_DUPLICATE')).toMatch(
      /cùng nội dung/u,
    );
    expect(meaningBatchErrorMessage(400, 'MEANING_BATCH_LEVEL_MISMATCH')).toBe(
      'Màn này hiện chỉ nhận lô nghĩa HSK1. Nạp lô HSK2, HSK3 bằng lệnh content:import:meanings.',
    );
    expect(meaningBatchErrorMessage(413, undefined)).toBe(
      MEANINGS_TEXT.tooLarge,
    );
  });
});

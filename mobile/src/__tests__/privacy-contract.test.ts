/** A.3 / A.3b on mobile (M7.7c Pha G): optional consent and the data export list. */
import { parseUserConsents } from '../api/consent-contract';
import { parseDataExports, parseOptionalConsent } from '../api/privacy-contract';

const meta = { requestId: 'r', timestamp: '2026-12-07T00:00:00.000Z' };
const body = (data: unknown) => ({ success: true, data, meta });
const item = { id: 3, status: 'completed', createdAt: meta.timestamp, completedAt: meta.timestamp, outputExpiresAt: '2026-12-08T00:00:00.000Z', downloadable: true };

describe('privacy contracts', () => {
  it('reads the saved optional consent', () => {
    expect(parseOptionalConsent(body({ type: 'marketing', granted: true }))).toEqual({ type: 'marketing', granted: true });
  });

  it('leaves out the optional consents of a newer server, and still refuses a broken one', () => {
    const known = [{ type: 'analytics', granted: true }, { type: 'marketing', granted: false }, { type: 'pronunciation', granted: true }];
    const read = (optional: unknown) => parseUserConsents(body({ documents: [], optional })).optional;
    expect(read([...known, { type: 'camera', granted: true }])).toEqual(known);
    expect(() => read([{ type: 'analytics' }])).toThrow();
    expect(() => read([{ granted: true }])).toThrow();
  });

  it.each([
    ['an unknown type', { type: 'recording', granted: true }],
    ['a state that is not a boolean', { type: 'analytics', granted: 'true' }],
    ['no state', { type: 'analytics' }],
  ])('refuses an optional consent with %s', (_name, data) => {
    expect(() => parseOptionalConsent(body(data))).toThrow();
  });

  it('reads the export list, with or without its two dates', () => {
    const waiting = { id: 4, status: 'requested', createdAt: meta.timestamp, downloadable: false };
    expect(parseDataExports(body([item, waiting, { ...waiting, completedAt: null, outputExpiresAt: null }]))).toHaveLength(3);
  });

  it.each([
    ['no id', { ...item, id: undefined }],
    ['a status that is not text', { ...item, status: 2 }],
    ['no creation time', { ...item, createdAt: undefined }],
    ['a date that is not text', { ...item, outputExpiresAt: 5 }],
    ['no downloadable flag', { ...item, downloadable: undefined }],
  ])('refuses an export with %s', (_name, data) => {
    expect(() => parseDataExports(body([data]))).toThrow();
  });

  it('refuses an export list that is not a list', () => {
    expect(() => parseDataExports(body({ items: [item] }))).toThrow();
  });

  it('refuses the error envelope', () => {
    expect(() => parseDataExports({ success: false, error: { code: 'X', message: 'x' }, meta })).toThrow();
  });
});

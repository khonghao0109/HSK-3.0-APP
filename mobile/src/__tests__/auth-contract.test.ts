import {
  parseCurrentLegalDocuments,
  parseErrorEnvelope,
  parseMeResponse,
  parseTokenResponse,
} from '../api/auth-contract';

const meta = { requestId: 'r1', timestamp: '2026-12-02T00:00:00.000Z' };
const tokens = {
  user: { id: 1, email: 'a@b.vn', role: 'user', name: null },
  accessToken: 'h.p.s',
  refreshToken: 'A'.repeat(43),
  refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
};

describe('auth contract', () => {
  it('parses the token envelope of register/login/refresh', () => {
    expect(parseTokenResponse({ success: true, data: tokens, meta })).toEqual({
      accessToken: 'h.p.s',
      refreshToken: 'A'.repeat(43),
      refreshTokenExpiresAt: '2027-01-01T00:00:00.000Z',
    });
  });

  it.each([
    ['missing refresh token', { ...tokens, refreshToken: undefined }],
    ['refresh token of 42 chars', { ...tokens, refreshToken: 'A'.repeat(42) }],
    ['refresh token with + /', { ...tokens, refreshToken: '+'.repeat(43) }],
    ['bad expiry', { ...tokens, refreshTokenExpiresAt: 'tomorrow' }],
  ])('rejects %s instead of guessing', (_label, data) => {
    expect(() => parseTokenResponse({ success: true, data, meta })).toThrow();
  });

  it('rejects an error envelope where data is expected', () => {
    expect(() =>
      parseTokenResponse({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'x' },
        meta,
      }),
    ).toThrow();
  });

  it('parses GET /auth/me', () => {
    expect(
      parseMeResponse({
        success: true,
        data: { user: { id: 7, email: 'a@b.vn', role: 'user' } },
        meta,
      }),
    ).toEqual({ id: 7, email: 'a@b.vn', role: 'user' });
  });

  it('parses the error envelope code', () => {
    expect(
      parseErrorEnvelope({
        success: false,
        error: { code: 'CONSENT_REQUIRED', message: 'x' },
        meta,
      }),
    ).toEqual({ code: 'CONSENT_REQUIRED', message: 'x' });
    expect(parseErrorEnvelope('<html>')).toBeNull();
  });

  it('parses the current legal documents', () => {
    const doc = {
      type: 'terms',
      version: '2026-12',
      sha256: 'a'.repeat(64),
      effectiveAt: '2026-12-01T00:00:00.000Z',
    };
    expect(parseCurrentLegalDocuments({ success: true, data: [doc], meta })).toEqual([
      doc,
    ]);
  });
});

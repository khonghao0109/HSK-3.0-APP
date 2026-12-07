import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const INTERNAL_SECRET_HEADER = 'x-internal-secret';

/**
 * Keys that would tie a request to a person. rag-api must never receive them
 * (ADR-010 §3): history, quota and feedback stay in the core backend.
 */
const IDENTITY_KEY = /^(user_?id|email|name|token)$/i;

/** Constant-time comparison; hashing first makes both inputs the same length. */
function sameSecret(given: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export function hasIdentityKey(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasIdentityKey);
  if (typeof value !== 'object' || value === null) return false;
  return Object.entries(value).some(
    ([key, nested]) => IDENTITY_KEY.test(key) || hasIdentityKey(nested),
  );
}

const isHealthCheck = (request: Request): boolean =>
  // `originalUrl`: `path` is relative to where a middleware is mounted.
  request.method === 'GET' && request.originalUrl.split('?')[0] === '/health';

/**
 * Answers `GET /health` (liveness only: no dependency checks, nothing echoed)
 * and demands the shared secret for everything else. Mounted with `app.use`
 * before Nest adds its body parsers, so no unauthenticated request reaches a
 * parser or a route, and an unknown path answers 401 too.
 */
export function internalSecretMiddleware(sharedSecret: string) {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (isHealthCheck(request)) {
      response.json({ status: 'ok' });
      return;
    }
    const given = request.headers[INTERNAL_SECRET_HEADER];
    if (typeof given !== 'string' || !sameSecret(given, sharedSecret)) {
      response
        .status(401)
        .json({ error: { code: 'INTERNAL_SECRET_REQUIRED' } });
      return;
    }
    next();
  };
}

/**
 * Backstop for ADR-010 §3, after body parsing: no identity key in the body,
 * and no query string at all (internal routes take JSON bodies only). The key
 * check is a denylist; each route still has to validate its body against its
 * own allowlist (chat-spec §6.2) when it is added.
 */
export function identityFieldMiddleware() {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (hasIdentityKey(request.body) || request.originalUrl.includes('?')) {
      response
        .status(400)
        .json({ error: { code: 'IDENTITY_FIELD_NOT_ALLOWED' } });
      return;
    }
    next();
  };
}

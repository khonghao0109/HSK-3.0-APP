import { ApiError, NetworkError, type AuthSession } from '../auth/session';
import { isAbortError } from './timeout';
import { parseErrorEnvelope } from './auth-contract';

type Requester = Pick<AuthSession, 'request'>;

/** Bad response shape: the contract (Zod) rejected what the server sent. */
export class ContractError extends Error {
  constructor(readonly path: string) {
    super(`Response for ${path} did not match the contract`);
    this.name = 'ContractError';
  }
}

/** JWT request through the session (never raw fetch); non-2xx → ApiError, bad shape → ContractError. */
export async function requestJson<T>(
  session: Requester,
  path: string,
  parse: (body: unknown) => T,
  /** `signal` alone: a GET its caller may give up (it then fails as a NetworkError). */
  init?: { method?: 'POST' | 'PUT' | 'DELETE'; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal },
): Promise<T> {
  const response = await session.request(
    path,
    init?.method
      ? {
          method: init.method,
          headers: { 'Content-Type': 'application/json', ...init.headers },
          body: JSON.stringify(init.body ?? {}),
          signal: init.signal,
        }
      : init && { signal: init.signal },
  );
  const body: unknown = await response.json().catch((error: unknown) => {
    if (isAbortError(error)) throw new NetworkError();
    return null;
  });
  if (!response.ok) {
    const error = parseErrorEnvelope(body);
    throw new ApiError(response.status, error?.code ?? null, error?.message ?? null);
  }
  try {
    return parse(body);
  } catch {
    throw new ContractError(path);
  }
}

export const isConsentRequired = (error: unknown) =>
  error instanceof ApiError && error.status === 403 && error.code === 'CONSENT_REQUIRED';

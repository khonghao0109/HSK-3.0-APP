import { fetchWithTimeout } from './timeout';
import { parseCurrentLegalDocuments, type CurrentLegalDocument } from './auth-contract';

/** Public `GET /legal/documents/current` (A.3b): the versions sign-up must accept. */
export async function fetchCurrentLegalDocuments(
  baseUrl: string,
  fetchFn: (input: string, init?: RequestInit) => Promise<Response> = fetch,
): Promise<CurrentLegalDocument[]> {
  const response = await fetchWithTimeout(fetchFn, `${baseUrl}/api/v1/legal/documents/current`, {
    headers: { accept: 'application/json' },
  });
  if (!response.ok) throw new Error(`Legal documents request failed: ${response.status}`);
  return parseCurrentLegalDocuments(await response.json());
}

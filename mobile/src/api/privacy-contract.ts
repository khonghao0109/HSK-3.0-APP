/** Optional consent, data export list (api.md A.3, A.3b). The export-request and deletion replies are not read: a 2xx alone decides. */
import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';
import { optionalConsent } from './consent-contract';

type Schemas = components['schemas'];

const dataExport = z.object({
  id: z.number(),
  status: z.string(),
  createdAt: z.string(),
  completedAt: z.string().nullish(),
  outputExpiresAt: z.string().nullish(),
  downloadable: z.boolean(),
});

export type OptionalConsent = z.infer<typeof optionalConsent>;
/** The consents with a switch in Hồ sơ; `pronunciation` is asked where the learner records (M7.2). */
export type OptionalConsentType = Exclude<OptionalConsent['type'], 'pronunciation'>;
export type DataExportItem = z.infer<typeof dataExport>;

const contractMatchesOpenApi: [
  Assignable<OptionalConsent, Schemas['OptionalConsentStateDto']>,
  Assignable<Schemas['OptionalConsentStateDto'], OptionalConsent>,
  Assignable<DataExportItem, Schemas['DataExportItemDto']>,
  Assignable<Schemas['DataExportItemDto'], DataExportItem>,
] = [true, true, true, true];
void contractMatchesOpenApi;

export const parseOptionalConsent = (body: unknown) => successEnvelope(optionalConsent).parse(body).data;
export const parseDataExports = (body: unknown) => successEnvelope(z.array(dataExport)).parse(body).data;

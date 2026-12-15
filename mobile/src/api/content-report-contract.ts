/** `/content-reports` (api.md A.16, Q519): the learner's own error reports and appeals. */
import { z } from 'zod';

import { type Assignable, successEnvelope } from './auth-contract';
import type { components } from './backend-generated-types';

type Schemas = components['schemas'];

const status = z.enum(['new', 'in_progress', 'resolved', 'rejected']);
const category = z.enum(['wrong_meaning', 'wrong_pinyin', 'audio_problem', 'wrong_answer', 'inappropriate', 'copyright', 'other']);
const progress = { status, reply: z.string().nullable(), createdAt: z.string(), closedAt: z.string().nullable() };
const report = z.object({
  ...progress,
  id: z.number().int().positive(),
  targetLabel: z.string(),
  category,
  description: z.string().nullable(),
  updatedAt: z.string(),
  canAppeal: z.boolean(),
  appeal: z.object({ ...progress, reason: z.string().nullable() }).nullable(),
});

export type ReportStatus = z.infer<typeof status>;
export type ReportCategory = z.infer<typeof category>;
export type MyReport = z.infer<typeof report>;
export type ReportTargetType = Schemas['CreateContentReportDto']['targetType'];

const contractMatchesOpenApi: [
  Assignable<Schemas['ContentReportDto'], MyReport>,
  Assignable<ReportCategory, Schemas['CreateContentReportDto']['category']>,
  Assignable<Schemas['CreateContentReportDto']['category'], ReportCategory>,
] = [true, true, true];
void contractMatchesOpenApi;

const page = z.object({
  success: z.literal(true),
  data: z.array(report),
  meta: z.object({ pagination: z.object({ total: z.number().int().nonnegative() }) }),
});

export const parseReport = (body: unknown) => successEnvelope(report).parse(body).data;
export const parseCreatedReport = (body: unknown) => successEnvelope(z.object({ alreadyReported: z.boolean() })).parse(body).data;
export const parseReportsPage = (body: unknown) => {
  const { data, meta } = page.parse(body);
  return { items: data, total: meta.pagination.total };
};

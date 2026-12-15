import { z } from 'zod';

import { backendEnvelope, backendPage } from '@/lib/api/backend-envelope';

import {
  type MyReport,
  REPORT_CATEGORIES,
  REPORT_STATUSES,
  REPORT_TEXT_MAX,
} from './report-values';

/** api.md A.16. Pulls in Zod: server code only. */
const progress = {
  status: z.enum(REPORT_STATUSES),
  reply: z.string().nullable(),
  createdAt: z.string().min(1),
  closedAt: z.string().min(1).nullable(),
};
const myReportSchema: z.ZodType<MyReport> = z.object({
  ...progress,
  id: z.number().int().positive(),
  targetLabel: z.string(),
  category: z.enum(REPORT_CATEGORIES),
  description: z.string().nullable(),
  updatedAt: z.string().min(1),
  canAppeal: z.boolean(),
  appeal: z.object({ ...progress, reason: z.string().nullable() }).nullable(),
});

export const backendMyReportSchema = backendEnvelope(myReportSchema);
export const backendMyReportsSchema = backendPage(myReportSchema);
export const backendCreatedReportSchema = backendEnvelope(
  z.object({ alreadyReported: z.boolean(), report: myReportSchema }),
);

const int4 = z.number().int().min(1).max(2_147_483_647);
const text = z.string().trim().max(REPORT_TEXT_MAX);
const details = {
  category: z.enum(REPORT_CATEGORIES),
  description: text.optional(),
};

export const reportInputSchema = z.union([
  z.strictObject({
    targetType: z.enum(['word', 'lesson', 'video']),
    targetId: int4,
    ...details,
  }),
  z.strictObject({
    targetType: z.literal('question'),
    attemptId: int4,
    questionKey: z.string().regex(/^q\d{1,4}$/u),
    ...details,
  }),
]);
export const appealInputSchema = z.strictObject({ reason: text.min(1) });

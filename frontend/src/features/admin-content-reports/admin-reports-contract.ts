import { z } from 'zod';

import {
  REPORT_CATEGORIES,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
} from '@/features/content-report/report-values';
import { backendEnvelope, backendPage } from '@/lib/api/backend-envelope';

import {
  type AdminReportDetail,
  type AdminReportRow,
  REPORT_OUTCOMES,
} from './admin-reports-values';

/** api.md A.16. Pulls in Zod: server code only. */
const id = z.number().int().positive();
const time = z.string().min(1);
const group = {
  targetType: z.enum(REPORT_TARGET_TYPES),
  targetId: id,
  targetLabel: z.string(),
  category: z.enum(REPORT_CATEGORIES),
  priority: z.enum(['high', 'normal']),
  reporterCount: z.number().int().nonnegative(),
};
const rowSchema: z.ZodType<AdminReportRow> = z.object({
  ...group,
  kind: z.enum(['report', 'appeal']),
  reportId: id,
  status: z.enum(REPORT_STATUSES),
  createdAt: time,
  dueAt: time.nullable(),
  overdue: z.boolean(),
});
const progress = {
  status: z.enum(REPORT_STATUSES),
  outcome: z.enum(REPORT_OUTCOMES).nullable(),
  reply: z.string().nullable(),
  createdAt: time,
  closedAt: time.nullable(),
  handledBy: z.object({ id, name: z.string().nullable() }).nullable(),
  firstResponseDueAt: time,
  resolveDueAt: time,
  overdue: z.boolean(),
};
const detailSchema: z.ZodType<AdminReportDetail> = z.object({
  ...group,
  reports: z.array(
    z.object({
      ...progress,
      id,
      description: z.string().nullable(),
      contentVersion: z.number().int().nonnegative(),
      appeal: z
        .object({
          ...progress,
          reason: z.string().nullable(),
          sameReviewer: z.boolean().nullable(),
        })
        .nullable(),
    }),
  ),
});

export const backendAdminReportsSchema = backendPage(rowSchema);
export const backendAdminReportSchema = backendEnvelope(detailSchema);

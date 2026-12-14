import { z } from 'zod';

import { backendEnvelope } from '@/lib/api/backend-envelope';

import { SCHEDULE_ENTITY_TYPES, SCHEDULE_STATUSES } from './schedule-values';

/**
 * Contract BFF/RSC của hẹn giờ xuất bản (M5.4, api.md A.8h). Kéo Zod nên CHỈ
 * server code import (service, route handler).
 */
const id = z.number().int().positive();

export const scheduleRowSchema = z.object({
  id,
  entityType: z.enum(SCHEDULE_ENTITY_TYPES),
  entityId: id,
  revisionId: id.nullable(),
  publishAt: z.string().min(1),
  status: z.enum(SCHEDULE_STATUSES),
  requestedById: id,
  lastError: z
    .object({
      status: z.number().int(),
      code: z.string().nullable().catch(null),
      message: z.string().catch(''),
    })
    .nullable(),
  attempts: z.number().int().min(0),
  updatedAt: z.string().min(1),
});

export const scheduleListSchema = backendEnvelope(z.array(scheduleRowSchema));
export const scheduleMutationSchema = backendEnvelope(scheduleRowSchema);

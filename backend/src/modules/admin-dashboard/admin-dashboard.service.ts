import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import type { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { addDays, dayStart } from '../../common/utils/vietnam-day';
import { PrismaService } from '../../prisma/prisma.service';
import { assertAdminActor, CmsActor } from '../cms/cms-workflow';

import {
  activeLearners,
  contentQuality,
  examScores,
  operations,
  Period,
  recentActivity,
  skillRates,
} from './dashboard-queries';
import { DASHBOARD_TIMEZONE, dashboardRange } from './dashboard-range';
import { AdminDashboardQueryDto } from './dto/admin-dashboard-query.dto';
import { AdminDashboardDto } from './dto/admin-dashboard-response.dto';
import { maskLearnerName } from './mask-learner-name';
import { p0ProductMetricsInTx } from './p0-product-metrics';

const ACTIVITY_LIMIT = 10;
/**
 * Under the BFF's 8 s (BFF_REQUEST_TIMEOUT_MS), so a retry never piles onto a
 * query nobody waits for. shortcut: the event tables have no index that starts
 * with the time, add one when the page gets near this limit.
 */
const TIMEOUT_MS = 7_000;

/** M5.5 (Q495, ADR-008 §10): the in-app dashboard; reads existing tables only. */
@Injectable()
export class AdminDashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get(
    actor: CmsActor,
    query: AdminDashboardQueryDto,
    now = new Date(),
  ): Promise<ApiSuccessResponse<AdminDashboardDto>> {
    assertAdminActor(actor);
    const range = dashboardRange(query, now);
    const period = periodOf(range.from, range.to);
    const previous = periodOf(range.previousFrom, range.previousTo);

    const data = await this.prisma.$transaction(
      async (tx) => {
        // First statement: one snapshot for every number, and no write.
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        await tx.$executeRaw`SET LOCAL statement_timeout = '7s'`;
        const learners = (p: Period) => learnerMetrics(tx, p, now);
        const current = await examScores(tx, period);
        const activity = await recentActivity(tx, period, ACTIVITY_LIMIT);
        return {
          range: { ...range, timezone: DASHBOARD_TIMEZONE },
          learners: await learners(period),
          previousLearners: await learners(previous),
          exams: current.exams,
          previousExams: (await examScores(tx, previous)).exams,
          scoreDistribution: current.distribution,
          skills: await skillRates(tx, period),
          content: await contentQuality(tx, period),
          operations: await operations(tx, period, range, now),
          activity: activity.map(({ name, ...row }) => ({
            ...row,
            learner: maskLearnerName(name),
          })),
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: TIMEOUT_MS,
      },
    );
    return { success: true, data };
  }
}

function periodOf(from: string, to: string): Period {
  return { from: dayStart(from), to: dayStart(addDays(to, 1)) };
}

/**
 * `asOf` = the end of the period, so both periods are measured the same way;
 * now when the period ends today (a 7-day activation is not judged early).
 */
async function learnerMetrics(
  tx: Prisma.TransactionClient,
  period: Period,
  now: Date,
) {
  const asOf = period.to < now ? period.to : now;
  return {
    activeLearners: await activeLearners(tx, period),
    ...(await p0ProductMetricsInTx(tx, { ...period, asOf })),
  };
}

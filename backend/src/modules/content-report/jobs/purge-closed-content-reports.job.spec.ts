import { Logger } from '@nestjs/common';

import { JOB_NAMES } from '../../../infrastructure/jobs/job-queue.port';
import { PurgeClosedContentReportsJob } from './purge-closed-content-reports.job';

// Which rows go is tested on a real database (content-report.e2e-spec.ts).
describe('PurgeClosedContentReportsJob', () => {
  const boss = { schedule: jest.fn(), work: jest.fn() };
  const prisma = { $executeRaw: jest.fn() };
  const job = new PurgeClosedContentReportsJob(boss as never, prisma as never);
  type Handler = (jobs: unknown[]) => Promise<void>;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  it('registers a daily schedule and a handler', async () => {
    await job.onApplicationBootstrap();
    expect(boss.schedule).toHaveBeenCalledWith(
      JOB_NAMES.PURGE_CLOSED_CONTENT_REPORTS,
      '17 4 * * *',
      null,
      { retryLimit: 3, retryBackoff: true },
    );
    expect(boss.work).toHaveBeenCalledWith(
      JOB_NAMES.PURGE_CLOSED_CONTENT_REPORTS,
      expect.any(Function),
    );
  });

  it('rethrows a failure so pg-boss retries', async () => {
    prisma.$executeRaw.mockRejectedValue(new Error('down'));
    await job.onApplicationBootstrap();
    const [, handler] = boss.work.mock.calls[0] as [string, Handler];
    await expect(
      handler([{ name: 'x', id: 'id', retryCount: 1 }]),
    ).rejects.toThrow('down');
  });
});

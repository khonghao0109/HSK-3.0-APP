import { Prisma } from '@prisma/client';

export const JOB_NAMES = {
  PURGE_EXPIRED_SESSIONS: 'session.purge-expired',
  SEND_EMAIL_VERIFICATION: 'mail.email-verification',
  SEND_PASSWORD_RESET: 'mail.password-reset',
  ANONYMIZE_ACCOUNT: 'privacy.anonymize-account',
  SEND_ACCOUNT_DELETION_SCHEDULED: 'mail.account-deletion-scheduled',
  DATA_EXPORT: 'privacy.data-export',
  PURGE_EXPIRED_EXPORTS: 'privacy.purge-expired-exports',
  PURGE_AI_QUOTA_LEDGER: 'ai.purge-quota-ledger',
  PURGE_CLOSED_CONTENT_REPORTS: 'content-report.purge-closed',
  SEND_STUDY_REMINDERS: 'mail.study-reminders',
  CMS_SCHEDULED_PUBLISH: 'cms.scheduled-publish',
  CMS_SCHEDULED_PUBLISH_SWEEP: 'cms.scheduled-publish-sweep',
} as const;

export interface JobDataMap {
  [JOB_NAMES.PURGE_EXPIRED_SESSIONS]: Record<string, never> | null;
  [JOB_NAMES.SEND_EMAIL_VERIFICATION]: { userId: number };
  [JOB_NAMES.SEND_PASSWORD_RESET]: { userId: number };
  [JOB_NAMES.ANONYMIZE_ACCOUNT]: { requestId: number };
  [JOB_NAMES.SEND_ACCOUNT_DELETION_SCHEDULED]: { requestId: number };
  [JOB_NAMES.DATA_EXPORT]: { exportId: number };
  [JOB_NAMES.PURGE_EXPIRED_EXPORTS]: Record<string, never> | null;
  [JOB_NAMES.PURGE_AI_QUOTA_LEDGER]: Record<string, never> | null;
  [JOB_NAMES.PURGE_CLOSED_CONTENT_REPORTS]: Record<string, never> | null;
  [JOB_NAMES.SEND_STUDY_REMINDERS]: Record<string, never> | null;
  [JOB_NAMES.CMS_SCHEDULED_PUBLISH]: { scheduleId: number };
  [JOB_NAMES.CMS_SCHEDULED_PUBLISH_SWEEP]: Record<string, never> | null;
}

export type JobName = keyof JobDataMap;

export interface SendJobOptions {
  singletonKey?: string;
  startAfter?: number | string | Date;
  tx?: Prisma.TransactionClient;
}

export const JobQueuePort = Symbol('JobQueuePort');
export const PG_BOSS_INSTANCE = Symbol('PG_BOSS_INSTANCE');

export interface JobQueuePort {
  send<T extends JobName>(
    name: T,
    data: JobDataMap[T],
    options?: SendJobOptions,
  ): Promise<string | null>;
}

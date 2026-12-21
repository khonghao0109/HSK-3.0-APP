import { queryDisposableDb, sqlLiteral } from './disposable-db';

/**
 * Placement shows in onboarding once the HSK 1 rung has enough published
 * questions (PLACEMENT_MIN_POOL_PER_RUNG). Other specs (exam, admin question
 * bank) publish HSK1–3 questions and keep them, so a spec that needs a known
 * pool drafts the others for its run and publishes them again after it.
 * Returns the ids it drafted, for `restorePlacementPool`.
 */
export function hidePlacementPool(keepPrefix?: string): string {
  const keep = keepPrefix
    ? `AND content NOT LIKE ${sqlLiteral(`${keepPrefix} %`)}`
    : '';
  return queryDisposableDb(`
    UPDATE "Question" SET status = 'draft'::"ContentStatus"
    WHERE status = 'published'::"ContentStatus" ${keep}
      AND "levelId" IN (SELECT id FROM "Level" WHERE code IN ('HSK1', 'HSK2', 'HSK3'))
    RETURNING id`)
    .split('\n')
    .filter((id) => /^\d+$/u.test(id.trim()))
    .join(',');
}

export function restorePlacementPool(ids: string): void {
  if (ids === '') return;
  queryDisposableDb(
    `UPDATE "Question" SET status = 'published'::"ContentStatus" WHERE id IN (${ids})`,
  );
}

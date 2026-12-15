import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { CATEGORIES_BY_TARGET, reportWhen } from './report-values';

describe('report values (Q519)', () => {
  it('has the category table of the backend', () => {
    const spec = JSON.parse(
      readFileSync('../backend/openapi.json', 'utf8'),
    ) as { paths: Record<string, { post: Record<string, unknown> }> };
    expect(CATEGORIES_BY_TARGET).toEqual(
      spec.paths['/api/v1/content-reports']?.post['x-categories-by-target'],
    );
  });

  it('shows times in Viet Nam', () => {
    expect(reportWhen('2026-12-15T18:05:00.000Z')).toBe('16/12/2026 01:05');
    expect(reportWhen('x')).toBe('x');
  });
});

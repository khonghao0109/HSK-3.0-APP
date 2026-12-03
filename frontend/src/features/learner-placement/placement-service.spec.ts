// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { backend } from '@/lib/api/server-backend';

import {
  getLatestPlacementResult,
  getPlacementReview,
} from './placement-service';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api/server-backend', () => ({ backend: { request: vi.fn() } }));

const envelope = (data: unknown) => ({
  success: true,
  data,
  meta: { requestId: 'r', timestamp: 't' },
});

describe('placement server reads', () => {
  beforeEach(() => vi.mocked(backend.request).mockReset());

  it('reads latest-result and review with the learner token', async () => {
    vi.mocked(backend.request).mockResolvedValue(envelope(null));
    await expect(getLatestPlacementResult('tok')).resolves.toBeNull();
    vi.mocked(backend.request).mockResolvedValue(
      envelope({ id: 7, items: [] }),
    );
    await expect(getPlacementReview('tok', 7)).resolves.toEqual({
      id: 7,
      items: [],
    });
    expect(vi.mocked(backend.request).mock.calls).toEqual([
      ['/api/v1/onboarding/placements/latest-result', { token: 'tok' }],
      ['/api/v1/onboarding/placements/7/review', { token: 'tok' }],
    ]);
  });

  it('fails closed on snapshot keys, like the BFF', async () => {
    vi.mocked(backend.request).mockResolvedValue(
      envelope({ id: 7, items: [], detailSnapshot: {} }),
    );
    await expect(getPlacementReview('tok', 7)).rejects.toThrow(/forbidden/);
    await expect(getLatestPlacementResult('tok')).rejects.toThrow(/forbidden/);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import { getLearningHome } from '@/features/learner-home/learning-home-service';
import { getCurrentGoal } from '@/features/onboarding/onboarding-service';

import { readShellLearner } from './shell-learner';

vi.mock('server-only', () => ({}));
vi.mock('@/features/learner-auth/server-learner-session', () => ({
  getServerLearnerSession: vi.fn(),
}));
vi.mock('@/features/learner-home/learning-home-service', () => ({
  getLearningHome: vi.fn(),
}));
vi.mock('@/features/onboarding/onboarding-service', () => ({
  getCurrentGoal: vi.fn(),
}));

const session = {
  state: 'learner' as const,
  user: { id: 7, email: 'minh.tran@example.test', role: 'user' as const },
  token: 'token',
};
/** Only the field that is read of each backend answer. */
const home = (greetingName: string | null) =>
  vi.mocked(getLearningHome).mockResolvedValue({ greetingName } as never);

describe('readShellLearner (Q545)', () => {
  beforeEach(() => {
    vi.mocked(getServerLearnerSession).mockResolvedValue(session);
    home('Minh Anh');
    vi.mocked(getCurrentGoal).mockResolvedValue({
      targetLevel: { code: 'HSK7_9' },
    } as never);
  });

  it('gives the display name and the target level', async () => {
    expect(await readShellLearner()).toEqual({
      name: 'Minh Anh',
      target: 'HSK 7–9',
    });
  });

  it.each([null, '  '])('shortens the email when the name is %j', async (n) => {
    home(n);
    expect((await readShellLearner())?.name).toBe('minh.tran');
  });

  it('keeps what it could read when a call fails', async () => {
    vi.mocked(getLearningHome).mockRejectedValue(new Error('down'));
    vi.mocked(getCurrentGoal).mockRejectedValue(new Error('down'));
    expect(await readShellLearner()).toEqual({
      name: 'minh.tran',
      target: null,
    });
  });

  it('does not hold the page for a read that hangs', async () => {
    vi.useFakeTimers();
    vi.mocked(getLearningHome).mockReturnValue(new Promise(() => undefined));
    const learner = readShellLearner();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await learner).toEqual({ name: 'minh.tran', target: 'HSK 7–9' });
    vi.useRealTimers();
  });

  it('is empty without a session and never throws', async () => {
    vi.mocked(getServerLearnerSession).mockResolvedValue({
      state: 'unauthenticated',
      token: null,
    });
    expect(await readShellLearner()).toBeNull();
    vi.mocked(getServerLearnerSession).mockRejectedValue(new Error('down'));
    expect(await readShellLearner()).toBeNull();
  });
});

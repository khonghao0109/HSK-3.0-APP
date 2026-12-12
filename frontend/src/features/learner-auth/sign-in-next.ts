/**
 * Where sign-in may send the learner afterwards (Q73, F3, R7). Exact matches
 * only, never a path or anchor taken from the request: no open redirect.
 * No Zod here: client components import it.
 */
export const SIGN_IN_TARGETS = [
  '/verify-email',
  '/learn/profile',
  '/learn/profile#nhac-hoc',
] as const;

export type SignInTarget = (typeof SIGN_IN_TARGETS)[number];

export function isSignInTarget(value: unknown): value is SignInTarget {
  return (SIGN_IN_TARGETS as readonly unknown[]).includes(value);
}

/** `?next=` plus the optional `?anchor=` (only `nhac-hoc`, only on the profile). */
export function signInTarget(
  next: unknown,
  anchor: unknown,
): SignInTarget | undefined {
  if (next === 'verify-email') return '/verify-email';
  if (next === '/learn/profile') {
    return anchor === 'nhac-hoc' ? '/learn/profile#nhac-hoc' : '/learn/profile';
  }
  return undefined;
}

/** The `next`/`anchor` parameters that give `target` back through `signInTarget`. */
export function signInParams(target: SignInTarget): Record<string, string> {
  if (target === '/verify-email') return { next: 'verify-email' };
  if (target === '/learn/profile#nhac-hoc') {
    return { next: '/learn/profile', anchor: 'nhac-hoc' };
  }
  return { next: '/learn/profile' };
}

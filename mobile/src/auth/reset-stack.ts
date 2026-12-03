import { router } from 'expo-router';

/**
 * Auth transitions (sign-in, sign-up, sign-out) start a fresh stack: `replace` alone swaps only
 * the top screen, so Android's Back led from onboarding to welcome, or after sign-out to the
 * signed-in screens still underneath (K4).
 */
export function resetTo(path: string) {
  if (router.canDismiss()) router.dismissAll();
  router.replace(path);
}

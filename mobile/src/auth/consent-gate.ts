export type ConsentOutcome = 'accepted' | 'nothing-to-accept' | 'dismissed';

/**
 * Decides whether a 403 CONSENT_REQUIRED opens the consent screen. Guards against loops:
 * one screen at a time, and after the screen found nothing to accept (server and consent list
 * disagree) further 403s show an error instead of redirecting again until something is accepted.
 * Screens waiting behind the consent screen subscribe and reload when it closes.
 */
export function createConsentGate(openScreen: () => void) {
  let open = false;
  let deadEnd = false;
  const listeners = new Set<() => void>();
  return {
    onConsentRequired(): 'redirected' | 'show-error' {
      if (deadEnd) return 'show-error';
      if (!open) {
        open = true;
        try {
          openScreen();
        } catch {
          open = false;
          return 'show-error';
        }
      }
      return 'redirected';
    },
    /** Idempotent: only the first close after an open counts (unmount also calls it). */
    closed(outcome: ConsentOutcome) {
      if (!open) return;
      open = false;
      if (outcome === 'nothing-to-accept') deadEnd = true;
      if (outcome === 'accepted') deadEnd = false;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type ConsentGate = ReturnType<typeof createConsentGate>;

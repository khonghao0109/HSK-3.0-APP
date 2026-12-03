import { createConsentGate } from '../auth/consent-gate';

describe('consent gate', () => {
  it('opens the consent screen once while it is showing', () => {
    const open = jest.fn();
    const gate = createConsentGate(open);
    expect(gate.onConsentRequired()).toBe('redirected');
    expect(gate.onConsentRequired()).toBe('redirected');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('opens again after the user accepted and a new version is required', () => {
    const open = jest.fn();
    const gate = createConsentGate(open);
    gate.onConsentRequired();
    gate.closed('accepted');
    gate.onConsentRequired();
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('stops redirecting when the consent screen had nothing to accept (no loop)', () => {
    const open = jest.fn();
    const gate = createConsentGate(open);
    gate.onConsentRequired();
    gate.closed('nothing-to-accept');
    expect(gate.onConsentRequired()).toBe('show-error');
    expect(gate.onConsentRequired()).toBe('show-error');
    expect(open).toHaveBeenCalledTimes(1);
  });
});

/**
 * §4.8: what `/onboarding/status` asks the placement module. A token instead
 * of the class keeps onboarding free of an import cycle (placement `apply`
 * reuses the onboarding goal/plan writers).
 */
export const PLACEMENT_AVAILABILITY = Symbol('PLACEMENT_AVAILABILITY');

export interface PlacementStatus {
  /** Flag on and a usable first rung: the profile entry (§1.1, any course). */
  placementEnabled: boolean;
  /** Enabled and not on a textbook course: the onboarding step (Q374). */
  placementAvailable: boolean;
}

export interface PlacementAvailability {
  statusFor(userId: number): Promise<PlacementStatus>;
}

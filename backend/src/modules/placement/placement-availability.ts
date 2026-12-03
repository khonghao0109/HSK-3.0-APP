/**
 * §4.8: what `/onboarding/status` asks the placement module. A token instead
 * of the class keeps onboarding free of an import cycle (placement `apply`
 * reuses the onboarding goal/plan writers).
 */
export const PLACEMENT_AVAILABILITY = Symbol('PLACEMENT_AVAILABILITY');

export interface PlacementAvailability {
  isAvailableFor(userId: number): Promise<boolean>;
}

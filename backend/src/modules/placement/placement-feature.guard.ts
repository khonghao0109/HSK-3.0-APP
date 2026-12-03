import { CanActivate, Inject, Injectable } from '@nestjs/common';

import { placementDisabled } from './placement-errors';

export const PLACEMENT_ENABLED = Symbol('PLACEMENT_ENABLED');

/** `PLACEMENT_ENABLED=true` turns A.6b on (default off). */
export const readPlacementEnabled = (): boolean =>
  process.env.PLACEMENT_ENABLED === 'true';

/** Read once when the module is built. */
export const placementEnabledProvider = {
  provide: PLACEMENT_ENABLED,
  useFactory: readPlacementEnabled,
};

/** Runs before JWT so a disabled feature answers 404 to everyone. */
@Injectable()
export class PlacementFeatureGuard implements CanActivate {
  constructor(@Inject(PLACEMENT_ENABLED) private readonly enabled: boolean) {}

  canActivate(): boolean {
    if (!this.enabled) throw placementDisabled();
    return true;
  }
}

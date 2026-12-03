import { Module } from '@nestjs/common';

import { PLACEMENT_AVAILABILITY } from './placement-availability';
import { PlacementController } from './placement.controller';
import {
  PlacementFeatureGuard,
  placementEnabledProvider,
} from './placement-feature.guard';
import { PlacementService } from './placement.service';

@Module({
  controllers: [PlacementController],
  providers: [
    PlacementService,
    PlacementFeatureGuard,
    placementEnabledProvider,
    { provide: PLACEMENT_AVAILABILITY, useExisting: PlacementService },
  ],
  exports: [PLACEMENT_AVAILABILITY],
})
export class PlacementModule {}

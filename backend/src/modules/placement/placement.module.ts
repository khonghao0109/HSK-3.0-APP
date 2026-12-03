import { Module } from '@nestjs/common';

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
  ],
})
export class PlacementModule {}

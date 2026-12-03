import { Module } from '@nestjs/common';

import { PlacementModule } from '../placement/placement.module';
import { LearningPlansController } from './learning-plans.controller';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

@Module({
  imports: [PlacementModule],
  controllers: [OnboardingController, LearningPlansController],
  providers: [OnboardingService],
  exports: [OnboardingService],
})
export class OnboardingModule {}

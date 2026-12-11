import { Module } from '@nestjs/common';

import { LearnerVideoController } from './learner-video.controller';
import { LearnerVideoService } from './learner-video.service';

@Module({
  controllers: [LearnerVideoController],
  providers: [LearnerVideoService],
})
export class LearnerVideoModule {}

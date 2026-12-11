import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { ParsePositiveSafeIntegerPipe } from '../../common/pipes/parse-positive-safe-integer.pipe';

import {
  LearnerVideoDetailDto,
  LearnerVideoDto,
  LearnerVideosQueryDto,
} from './learner-video.dto';
import { LearnerVideoService } from './learner-video.service';

/**
 * M3.8a A3: learner video list and detail (any signed-in role, no admin
 * variant). Behind the global consent gate like other learning routes.
 */
@Controller('learning/videos')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class LearnerVideoController {
  constructor(private readonly videos: LearnerVideoService) {}

  @Get()
  @ApiEnvelope([LearnerVideoDto], { paginated: true })
  list(@Query() query: LearnerVideosQueryDto) {
    return this.videos.list(query);
  }

  @Get(':videoId')
  @ApiEnvelope(LearnerVideoDetailDto)
  detail(@Param('videoId', ParsePositiveSafeIntegerPipe) videoId: number) {
    return this.videos.detail(videoId);
  }
}

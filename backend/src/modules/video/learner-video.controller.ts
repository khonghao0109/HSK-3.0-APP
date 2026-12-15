import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';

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

type AuthenticatedRequest = Request & { user: { id: number } };

/** Video reads (M3.8b V3), 60/min; only the test environment raises it. */
export const VIDEO_READ_LIMIT_PER_MINUTE = 60;

export function videoReadLimit(): number {
  return process.env.NODE_ENV === 'test' ? 1_000 : VIDEO_READ_LIMIT_PER_MINUTE;
}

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
  @Throttle({ default: { limit: videoReadLimit, ttl: 60_000 } })
  @ApiEnvelope([LearnerVideoDto], { paginated: true })
  list(@Query() query: LearnerVideosQueryDto) {
    return this.videos.list(query);
  }

  @Get(':videoId')
  @Throttle({ default: { limit: videoReadLimit, ttl: 60_000 } })
  @ApiEnvelope(LearnerVideoDetailDto)
  detail(
    @Req() request: AuthenticatedRequest,
    @Param('videoId', ParsePositiveSafeIntegerPipe) videoId: number,
  ) {
    return this.videos.detail(videoId, request.user.id);
  }
}

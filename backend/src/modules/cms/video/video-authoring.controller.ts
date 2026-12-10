import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';

import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { ApiEnvelope } from '../../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../../common/openapi/openapi.constants';
import { CmsActor } from '../cms-workflow';
import {
  ParseVideoSubtitlesDto,
  PreviewVideoSubtitlesDto,
  VideoSubtitlesResultDto,
} from '../dto/video-subtitles.dto';

import { VideoSubtitlesService } from './video-subtitles.service';

type AuthenticatedRequest = Request & { user: CmsActor };

/**
 * M3.8a video CMS. Same guards and default throttler as CmsController.
 * Static `videos/subtitles/*` routes stay above every `videos/:videoId` route.
 */
@Controller('admin/cms')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class VideoAuthoringController {
  constructor(private readonly subtitles: VideoSubtitlesService) {}

  @Post('videos/subtitles/parse')
  @ApiEnvelope(VideoSubtitlesResultDto)
  parseSubtitles(
    @Req() request: AuthenticatedRequest,
    @Body() dto: ParseVideoSubtitlesDto,
  ) {
    return this.subtitles.parse(request.user, dto);
  }

  @Post('videos/subtitles/preview')
  @ApiEnvelope(VideoSubtitlesResultDto)
  previewSubtitles(
    @Req() request: AuthenticatedRequest,
    @Body() dto: PreviewVideoSubtitlesDto,
  ) {
    return this.subtitles.preview(request.user, dto);
  }
}

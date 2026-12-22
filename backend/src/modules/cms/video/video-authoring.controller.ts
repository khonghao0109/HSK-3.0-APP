import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';

import { Roles } from '../../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { ApiEnvelope } from '../../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../../common/openapi/openapi.constants';
import { correlationId } from '../../../common/utils/request-correlation';
import { CmsActor } from '../cms-workflow';
import { ReviewRevisionDto } from '../dto/review-revision.dto';
import {
  AdminVideosQueryDto,
  CreateVideoDto,
  CreateVideoRevisionDto,
  UpdateVideoDto,
  VideoAdminDetailDto,
  VideoAdminListItemDto,
  VideoMutationResultDto,
  VideoReviewResultDto,
} from '../dto/video-authoring.dto';
import {
  DraftVideoSubtitlesDto,
  ParseVideoSubtitlesDto,
  PreviewVideoSubtitlesDto,
  VideoSubtitlesDraftDto,
  VideoSubtitlesResultDto,
} from '../dto/video-subtitles.dto';
import { ParsePositiveIntPipe } from '../pipes/parse-positive-int.pipe';

import { VideoAuthoringService } from './video-authoring.service';
import { VideoSubtitleDraftService } from './video-subtitle-draft.service';
import { VideoSubtitlesService } from './video-subtitles.service';

type AuthenticatedRequest = Request & { user: CmsActor };

/**
 * M3.8a video CMS. Same guards and default throttler as CmsController
 * (the YouTube draft has its own limit).
 * Static `videos/subtitles/*` routes stay above every `videos/:videoId` route.
 */
@Controller('admin/cms')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class VideoAuthoringController {
  constructor(
    private readonly subtitles: VideoSubtitlesService,
    private readonly videos: VideoAuthoringService,
    private readonly drafts: VideoSubtitleDraftService,
  ) {}

  @Post('videos/subtitles/parse')
  @ApiEnvelope(VideoSubtitlesResultDto)
  parseSubtitles(
    @Req() request: AuthenticatedRequest,
    @Body() dto: ParseVideoSubtitlesDto,
  ) {
    return this.subtitles.parse(request.user, dto);
  }

  /** M3.8d (Q561): 10 drafts an hour per admin; each one is a Gemini call. */
  @Post('videos/subtitles/draft-from-youtube')
  @Throttle({ default: { limit: 10, ttl: 60 * 60 * 1000 } })
  @ApiEnvelope(VideoSubtitlesDraftDto)
  draftSubtitles(
    @Req() request: AuthenticatedRequest,
    @Body() dto: DraftVideoSubtitlesDto,
  ) {
    return this.drafts.draft(request.user, dto);
  }

  @Post('videos/subtitles/preview')
  @ApiEnvelope(VideoSubtitlesResultDto)
  previewSubtitles(
    @Req() request: AuthenticatedRequest,
    @Body() dto: PreviewVideoSubtitlesDto,
  ) {
    return this.subtitles.preview(request.user, dto);
  }

  @Get('videos')
  @ApiEnvelope([VideoAdminListItemDto], { paginated: true })
  listVideos(
    @Req() request: AuthenticatedRequest,
    @Query() query: AdminVideosQueryDto,
  ) {
    return this.videos.listVideos(request.user, query);
  }

  @Get('videos/:videoId')
  @ApiEnvelope(VideoAdminDetailDto)
  getVideo(
    @Req() request: AuthenticatedRequest,
    @Param('videoId', ParsePositiveIntPipe) videoId: number,
  ) {
    return this.videos.getVideo(request.user, videoId);
  }

  @Post('videos')
  @ApiEnvelope(VideoMutationResultDto)
  createVideo(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateVideoDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.videos.createVideo(request.user, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Patch('videos/:videoId')
  @ApiEnvelope(VideoMutationResultDto)
  updateVideo(
    @Req() request: AuthenticatedRequest,
    @Param('videoId', ParsePositiveIntPipe) videoId: number,
    @Body() dto: UpdateVideoDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.videos.updateVideo(request.user, videoId, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('videos/:videoId/revisions')
  @ApiEnvelope(VideoMutationResultDto)
  createRevision(
    @Req() request: AuthenticatedRequest,
    @Param('videoId', ParsePositiveIntPipe) videoId: number,
    @Body() dto: CreateVideoRevisionDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.videos.createRevision(request.user, videoId, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('videos/:videoId/revisions/:revisionId/reviews')
  @ApiEnvelope(VideoReviewResultDto)
  reviewRevision(
    @Req() request: AuthenticatedRequest,
    @Param('videoId', ParsePositiveIntPipe) videoId: number,
    @Param('revisionId', ParsePositiveIntPipe) revisionId: number,
    @Body() dto: ReviewRevisionDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.videos.reviewRevision(request.user, videoId, revisionId, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('videos/:videoId/revisions/:revisionId/publish')
  @ApiEnvelope(VideoMutationResultDto)
  publishRevision(
    @Req() request: AuthenticatedRequest,
    @Param('videoId', ParsePositiveIntPipe) videoId: number,
    @Param('revisionId', ParsePositiveIntPipe) revisionId: number,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.videos.publishRevision(request.user, videoId, revisionId, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('videos/:videoId/archive')
  @ApiEnvelope(VideoMutationResultDto)
  archiveVideo(
    @Req() request: AuthenticatedRequest,
    @Param('videoId', ParsePositiveIntPipe) videoId: number,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.videos.archiveVideo(request.user, videoId, {
      correlationId: correlationId(requestId),
    });
  }
}

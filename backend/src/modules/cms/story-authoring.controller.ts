import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';

import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { correlationId } from '../../common/utils/request-correlation';

import { CmsActor } from './cms-workflow';
import {
  AdminStoriesQueryDto,
  StoryRevisionDto,
} from './dto/story-authoring.dto';
import { ReviewRevisionDto } from './dto/review-revision.dto';
import { ParsePositiveIntPipe } from './pipes/parse-positive-int.pipe';
import { StoryAuthoringService } from './story-authoring.service';

type AuthenticatedRequest = Request & { user: CmsActor };

/** M5.4: Story CMS (Q458). Same guards as CourseAuthoringController. */
@Controller('admin/cms')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class StoryAuthoringController {
  constructor(private readonly stories: StoryAuthoringService) {}

  @Get('stories')
  listStories(
    @Req() request: AuthenticatedRequest,
    @Query() query: AdminStoriesQueryDto,
  ) {
    return this.stories.listStories(request.user, query);
  }

  @Get('stories/:storyId')
  getStory(
    @Req() request: AuthenticatedRequest,
    @Param('storyId', ParsePositiveIntPipe) storyId: number,
  ) {
    return this.stories.getStory(request.user, storyId);
  }

  @Post('stories')
  createStory(
    @Req() request: AuthenticatedRequest,
    @Body() dto: StoryRevisionDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.stories.createStory(request.user, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('stories/:storyId/revisions')
  createStoryRevision(
    @Req() request: AuthenticatedRequest,
    @Param('storyId', ParsePositiveIntPipe) storyId: number,
    @Body() dto: StoryRevisionDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.stories.createStoryRevision(request.user, storyId, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('stories/:storyId/revisions/:revisionId/reviews')
  reviewStoryRevision(
    @Req() request: AuthenticatedRequest,
    @Param('storyId', ParsePositiveIntPipe) storyId: number,
    @Param('revisionId', ParsePositiveIntPipe) revisionId: number,
    @Body() dto: ReviewRevisionDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.stories.reviewStoryRevision(
      request.user,
      storyId,
      revisionId,
      dto,
      { correlationId: correlationId(requestId) },
    );
  }

  @Post('stories/:storyId/revisions/:revisionId/publish')
  publishStoryRevision(
    @Req() request: AuthenticatedRequest,
    @Param('storyId', ParsePositiveIntPipe) storyId: number,
    @Param('revisionId', ParsePositiveIntPipe) revisionId: number,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.stories.publishStoryRevision(
      request.user,
      storyId,
      revisionId,
      {
        correlationId: correlationId(requestId),
      },
    );
  }

  @Post('stories/:storyId/archive')
  archiveStory(
    @Req() request: AuthenticatedRequest,
    @Param('storyId', ParsePositiveIntPipe) storyId: number,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.stories.archiveStory(request.user, storyId, {
      correlationId: correlationId(requestId),
    });
  }
}

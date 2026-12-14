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
import { AdminWordsQueryDto, WordRevisionDto } from './dto/word-authoring.dto';
import { ReviewRevisionDto } from './dto/review-revision.dto';
import { ParsePositiveIntPipe } from './pipes/parse-positive-int.pipe';
import { WordAuthoringService } from './word-authoring.service';

type AuthenticatedRequest = Request & { user: CmsActor };

/** M5.4: Word CMS (Từ vựng). Same guards as CourseAuthoringController. */
@Controller('admin/cms')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class WordAuthoringController {
  constructor(private readonly words: WordAuthoringService) {}

  @Get('words')
  listWords(
    @Req() request: AuthenticatedRequest,
    @Query() query: AdminWordsQueryDto,
  ) {
    return this.words.listWords(request.user, query);
  }

  @Get('words/:wordId')
  getWord(
    @Req() request: AuthenticatedRequest,
    @Param('wordId', ParsePositiveIntPipe) wordId: number,
  ) {
    return this.words.getWord(request.user, wordId);
  }

  @Post('words')
  createWord(
    @Req() request: AuthenticatedRequest,
    @Body() dto: WordRevisionDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.words.createWord(request.user, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('words/:wordId/revisions')
  createWordRevision(
    @Req() request: AuthenticatedRequest,
    @Param('wordId', ParsePositiveIntPipe) wordId: number,
    @Body() dto: WordRevisionDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.words.createWordRevision(request.user, wordId, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('words/:wordId/revisions/:revisionId/reviews')
  reviewWordRevision(
    @Req() request: AuthenticatedRequest,
    @Param('wordId', ParsePositiveIntPipe) wordId: number,
    @Param('revisionId', ParsePositiveIntPipe) revisionId: number,
    @Body() dto: ReviewRevisionDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.words.reviewWordRevision(
      request.user,
      wordId,
      revisionId,
      dto,
      { correlationId: correlationId(requestId) },
    );
  }

  @Post('words/:wordId/revisions/:revisionId/publish')
  publishWordRevision(
    @Req() request: AuthenticatedRequest,
    @Param('wordId', ParsePositiveIntPipe) wordId: number,
    @Param('revisionId', ParsePositiveIntPipe) revisionId: number,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.words.publishWordRevision(request.user, wordId, revisionId, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('words/:wordId/archive')
  archiveWord(
    @Req() request: AuthenticatedRequest,
    @Param('wordId', ParsePositiveIntPipe) wordId: number,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.words.archiveWord(request.user, wordId, {
      correlationId: correlationId(requestId),
    });
  }
}

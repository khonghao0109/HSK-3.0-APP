import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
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
import { UpdateLevelDto } from './dto/level-authoring.dto';
import { LevelAuthoringService } from './level-authoring.service';
import { ParsePositiveIntPipe } from './pipes/parse-positive-int.pipe';

type AuthenticatedRequest = Request & { user: CmsActor };

/** M5.4: Level CMS (Q458). Same guards as CourseAuthoringController. */
@Controller('admin/cms')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class LevelAuthoringController {
  constructor(private readonly levels: LevelAuthoringService) {}

  @Get('levels')
  listLevels(@Req() request: AuthenticatedRequest) {
    return this.levels.listLevels(request.user);
  }

  @Get('levels/:levelId')
  getLevel(
    @Req() request: AuthenticatedRequest,
    @Param('levelId', ParsePositiveIntPipe) levelId: number,
  ) {
    return this.levels.getLevel(request.user, levelId);
  }

  @Patch('levels/:levelId')
  updateLevel(
    @Req() request: AuthenticatedRequest,
    @Param('levelId', ParsePositiveIntPipe) levelId: number,
    @Body() dto: UpdateLevelDto,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.levels.updateLevel(request.user, levelId, dto, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('levels/:levelId/publish')
  publishLevel(
    @Req() request: AuthenticatedRequest,
    @Param('levelId', ParsePositiveIntPipe) levelId: number,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.levels.publishLevel(request.user, levelId, {
      correlationId: correlationId(requestId),
    });
  }

  @Post('levels/:levelId/archive')
  archiveLevel(
    @Req() request: AuthenticatedRequest,
    @Param('levelId', ParsePositiveIntPipe) levelId: number,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.levels.archiveLevel(request.user, levelId, {
      correlationId: correlationId(requestId),
    });
  }
}

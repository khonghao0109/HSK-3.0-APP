import {
  Body,
  Controller,
  Headers,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader } from '@nestjs/swagger';
import { Request } from 'express';

import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { correlationId } from '../../common/utils/request-correlation';

import { CmsActor } from './cms-workflow';
import {
  CommitQuestionImportDto,
  PreviewQuestionImportDto,
} from './dto/question-import.dto';
import { QuestionImportService } from './question-import.service';

type AuthenticatedRequest = Request & { user: CmsActor };

/** M5.4 (Q99/Q114): nhập câu hỏi ở trang Nhập dữ liệu; câu vào ở `draft`. */
@Controller('admin/cms')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class QuestionImportController {
  constructor(private readonly imports: QuestionImportService) {}

  @Post('question-imports/preview')
  preview(
    @Req() request: AuthenticatedRequest,
    @Body() dto: PreviewQuestionImportDto,
  ) {
    return this.imports.preview(request.user, dto);
  }

  @Post('question-imports')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Replaying a key with the same request returns the original result.',
  })
  commit(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CommitQuestionImportDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Headers('x-request-id') requestId?: string,
  ) {
    return this.imports.commit(request.user, dto, idempotencyKey, {
      correlationId: correlationId(requestId),
    });
  }
}

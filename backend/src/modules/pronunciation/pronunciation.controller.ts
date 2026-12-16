import {
  BadRequestException,
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { SafeMediaUploadExceptionFilter } from '../cms/media-ingestion/safe-media-upload-exception.filter';
import { PronunciationConsentGuard } from './pronunciation-consent.guard';
import {
  PronunciationAssessmentBodyDto,
  PronunciationAssessmentDto,
} from './pronunciation.dto';
import { PronunciationService } from './pronunciation.service';

export const MAX_RECORDING_BYTES = 512 * 1024;

/** Recordings scored, 20/min for each learner; only the test environment raises it. */
export function pronunciationAssessmentLimit(): number {
  return process.env.NODE_ENV === 'test' ? 1_000 : 20;
}

@Controller('pronunciation')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth(OPENAPI_BEARER_AUTH)
export class PronunciationController {
  constructor(private readonly pronunciation: PronunciationService) {}

  /** M7.2 (Q500, Q505): the tones of a recorded word; nothing is stored. */
  @Post('assessments')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: pronunciationAssessmentLimit, ttl: 60_000 } })
  @UseGuards(PronunciationConsentGuard)
  @UseFilters(SafeMediaUploadExceptionFilter)
  @UseInterceptors(
    FileInterceptor('audio', {
      limits: {
        fileSize: MAX_RECORDING_BYTES,
        files: 1,
        fields: 1,
        fieldSize: 32,
        // Busboy stops at this count, so it allows one part less: the file and `wordId`.
        parts: 3,
        headerPairs: 32,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['audio', 'wordId'],
      properties: {
        audio: { type: 'string', format: 'binary' },
        wordId: { type: 'integer', minimum: 1 },
      },
    },
  })
  @ApiEnvelope(PronunciationAssessmentDto)
  assess(
    @Body() { wordId }: PronunciationAssessmentBodyDto,
    @UploadedFile() audio: { buffer: Buffer } | undefined,
  ): Promise<PronunciationAssessmentDto> {
    if (audio === undefined) throw new BadRequestException();
    return this.pronunciation.assess(wordId, audio.buffer);
  }
}

import { Controller, Get } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiSuccessResponse } from '../../common/interfaces/api-response.interface';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { LevelItemDto } from './dto/level-response.dto';
import { LearningService } from './learning.service';

/** Level reads (M3.8b V3): every learner page that lists levels reads them; 60/min; only the test environment raises it. */
export const LEVELS_READ_LIMIT_PER_MINUTE = 60;

export function levelsReadLimit(): number {
  return process.env.NODE_ENV === 'test' ? 1_000 : LEVELS_READ_LIMIT_PER_MINUTE;
}

@Controller('levels')
export class LevelsController {
  constructor(private readonly learningService: LearningService) {}

  @Get()
  @Throttle({ default: { limit: levelsReadLimit, ttl: 60_000 } })
  @ApiEnvelope([LevelItemDto])
  async getLevels(): Promise<ApiSuccessResponse<LevelItemDto[]>> {
    return this.learningService.getLevels();
  }
}

import {
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiParam, ApiQuery } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';

import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ApiEnvelope } from '../../common/openapi/api-envelope.decorator';
import { OPENAPI_BEARER_AUTH } from '../../common/openapi/openapi.constants';
import { ParsePositiveSafeIntegerPipe } from '../../common/pipes/parse-positive-safe-integer.pipe';
import { DictionaryService } from './dictionary.service';
import { strokesCacheControl } from './character-strokes';
import { DictionaryCharacterDetailDto } from './dto/character-detail-response.dto';
import { CharacterStrokesResponseDto } from './dto/character-strokes-response.dto';
import {
  DictionaryWordFullDetailDto,
  DictionaryWordSavedDto,
  DictionaryWordSaveResultDto,
} from './dto/dictionary-word-response.dto';
import { SavedWordDto, SavedWordsQueryDto } from './dto/saved-words.dto';

export const WORD_SAVE_LIMIT_PER_MINUTE = 60;

export function wordSaveLimit(): number {
  return process.env.NODE_ENV === 'test' ? 1_000 : WORD_SAVE_LIMIT_PER_MINUTE;
}

export const DICTIONARY_READ_LIMIT_PER_MINUTE = 120;

/** Search-as-you-type and word pages outrun the global 20/minute bucket. */
export function dictionaryReadLimit(): number {
  return process.env.NODE_ENV === 'test'
    ? 1_000
    : DICTIONARY_READ_LIMIT_PER_MINUTE;
}

type AuthenticatedRequest = Request & {
  user: { id: number; email: string; role: string };
};

@Controller('dictionary')
export class DictionaryController {
  constructor(private readonly dictionaryService: DictionaryService) {}

  @Get()
  @Throttle({ default: { limit: dictionaryReadLimit, ttl: 60_000 } })
  async search(@Query('query') query: string) {
    return this.dictionaryService.search(query);
  }

  @Get('characters/strokes')
  @Throttle({ default: { limit: dictionaryReadLimit, ttl: 60_000 } })
  @ApiQuery({
    name: 'hanzi',
    required: true,
    type: String,
    description:
      'Han characters written together: at most 16, at most 8 distinct; duplicates are removed in order.',
  })
  @ApiEnvelope(CharacterStrokesResponseDto)
  async getCharacterStrokes(
    @Query('hanzi') hanzi: unknown,
    @Res({ passthrough: true }) response: Response,
  ) {
    const reply = await this.dictionaryService.getCharacterStrokes(hanzi);
    response.setHeader('Cache-Control', strokesCacheControl(reply));
    return reply;
  }

  /** M3.4d: one Han character; keep it below `characters/strokes`. */
  @Get('characters/:hanzi')
  @Throttle({ default: { limit: dictionaryReadLimit, ttl: 60_000 } })
  @ApiParam({
    name: 'hanzi',
    type: String,
    description: 'Exactly one Han character, URL-encoded.',
  })
  @ApiEnvelope(DictionaryCharacterDetailDto)
  getCharacter(@Param('hanzi') hanzi: unknown) {
    return this.dictionaryService.getCharacter(hanzi);
  }

  /** Q481 Sổ từ: the caller's saved public words, newest first. */
  @Get('saved-words')
  @Throttle({ default: { limit: dictionaryReadLimit, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(OPENAPI_BEARER_AUTH)
  @Header('Cache-Control', 'no-store')
  @ApiEnvelope([SavedWordDto], { paginated: true })
  listSavedWords(
    @Req() request: AuthenticatedRequest,
    @Query() query: SavedWordsQueryDto,
  ) {
    return this.dictionaryService.listSavedWords(request.user.id, query);
  }

  @Get('words/:id')
  @Throttle({ default: { limit: dictionaryReadLimit, ttl: 60_000 } })
  @ApiEnvelope(DictionaryWordFullDetailDto)
  getWord(@Param('id', ParsePositiveSafeIntegerPipe) id: number) {
    return this.dictionaryService.getWord(id);
  }

  @Get('words/:id/save')
  @Throttle({ default: { limit: dictionaryReadLimit, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(OPENAPI_BEARER_AUTH)
  @ApiEnvelope(DictionaryWordSavedDto)
  getSaved(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) id: number,
  ) {
    return this.dictionaryService.getSaved(request.user.id, id);
  }

  @Post('words/:id/save')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(OPENAPI_BEARER_AUTH)
  @Throttle({ default: { limit: wordSaveLimit, ttl: 60_000 } })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Replaying a key with the same request returns the original result.',
  })
  @ApiEnvelope(DictionaryWordSaveResultDto)
  saveWord(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) id: number,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    return this.dictionaryService.saveWord(request.user.id, id, idempotencyKey);
  }

  @Delete('words/:id/save')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth(OPENAPI_BEARER_AUTH)
  @Throttle({ default: { limit: wordSaveLimit, ttl: 60_000 } })
  @ApiEnvelope(DictionaryWordSavedDto)
  unsaveWord(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParsePositiveSafeIntegerPipe) id: number,
  ) {
    return this.dictionaryService.unsaveWord(request.user.id, id);
  }
}

import { Injectable, UnprocessableEntityException } from '@nestjs/common';

import { assertAdminActor, CmsActor } from '../cms-workflow';
import {
  ParseVideoSubtitlesDto,
  PreviewVideoSubtitlesDto,
  VideoSubtitlesResultDto,
} from '../dto/video-subtitles.dto';

import { parseSrt } from './srt-parser';
import {
  SubtitleIssue,
  SubtitleLine,
  validateSubtitleLines,
} from './subtitle-lines';
import { VideoDictionaryService } from './video-dictionary.service';
import { segmentVideoLines } from './video-segmentation';

/** At most this many issues in `details.errors`; `errorsTotal` has the count. */
export const VIDEO_SUBTITLE_ERRORS_SHOWN = 100;

/**
 * "Tách phụ đề" (SRT) and "Tự tách từ" (manual lines) of the video editor:
 * validate, segment against the dictionary, write nothing.
 */
@Injectable()
export class VideoSubtitlesService {
  constructor(private readonly dictionary: VideoDictionaryService) {}

  async parse(
    actor: CmsActor,
    dto: ParseVideoSubtitlesDto,
  ): Promise<VideoSubtitlesResultDto> {
    assertAdminActor(actor);
    const { lines, issues } = parseSrt(dto.srt);
    if (issues.length > 0) throw subtitlesInvalid(issues);
    return this.segment(lines);
  }

  async preview(
    actor: CmsActor,
    dto: PreviewVideoSubtitlesDto,
  ): Promise<VideoSubtitlesResultDto> {
    assertAdminActor(actor);
    const lines: SubtitleLine[] = dto.lines.map((line) => ({
      startMs: line.startMs,
      endMs: line.endMs,
      hanzi: line.hanzi,
      pinyin: line.pinyin ?? null,
      meaningVi: line.meaningVi ?? null,
    }));
    const issues = validateSubtitleLines(lines);
    if (issues.length > 0) throw subtitlesInvalid(issues);
    return this.segment(lines);
  }

  private async segment(
    lines: SubtitleLine[],
  ): Promise<VideoSubtitlesResultDto> {
    const words = await segmentVideoLines(lines, await this.dictionary.load());
    return {
      lines: lines.map((line, index) => ({ lineIndex: index + 1, ...line })),
      words,
      subtitleDurationMs: lines[lines.length - 1].endMs,
    };
  }
}

function subtitlesInvalid(issues: SubtitleIssue[]) {
  return new UnprocessableEntityException({
    code: 'VIDEO_SUBTITLES_INVALID',
    message: 'Video subtitles are invalid.',
    errors: issues.slice(0, VIDEO_SUBTITLE_ERRORS_SHOWN),
    errorsTotal: issues.length,
  });
}

import { ApiProperty } from '@nestjs/swagger';

import { CharacterStrokesSourceDto } from './character-strokes-response.dto';
import {
  DictionaryRelatedWordDto,
  DictionaryWordAudioDto,
  DictionaryWordCharacterDto,
} from './dictionary-word-response.dto';

// Response model of GET /dictionary/characters/:hanzi (M3.4d).

/** The character as a word of its own: one per reading (好 hǎo, 好 hào). */
export class DictionaryCharacterEntryDto extends DictionaryRelatedWordDto {
  audio!: DictionaryWordAudioDto | null;
}

export class DictionaryCharacterDetailDto extends DictionaryWordCharacterDto {
  /** SVG paths, as in `GET /dictionary/characters/strokes`; `null` without stroke data. */
  @ApiProperty({ type: [String], nullable: true })
  strokes!: string[] | null;
  /** One entry per stroke: a list of `[x, y]` points. */
  @ApiProperty({
    nullable: true,
    type: 'array',
    items: {
      type: 'array',
      items: {
        type: 'array',
        items: { type: 'number' },
        minItems: 2,
        maxItems: 2,
      },
    },
  })
  medians!: number[][][] | null;
  /** Source of the strokes; `null` without stroke data. */
  strokeSource!: CharacterStrokesSourceDto | null;
  /** Public words that are exactly this character, HSK words first. */
  entries!: DictionaryCharacterEntryDto[];
  /** At most 20 public HSK words containing the character, lowest Level first, without `entries`. */
  words!: DictionaryRelatedWordDto[];
}

import { ApiProperty } from '@nestjs/swagger';

// Response model of GET /dictionary/translate (Q569).

export class DictionaryTranslateWordDto {
  id!: number;
  hanzi!: string;
  pinyin!: string;
}

export class DictionaryTranslationDto {
  /** The query after NFC and trim. */
  source!: string;
  /** Google Dịch's translation. */
  target!: string;
  /** Language Google detected in `source`; `null` when it named none. */
  @ApiProperty({ type: String, nullable: true })
  sourceLang!: string | null;
  @ApiProperty({ enum: ['zh-CN', 'vi'] })
  targetLang!: 'zh-CN' | 'vi';
  /** Pinyin of the Chinese translation from the app dictionary (unknown characters add none); `null` when `targetLang` is `vi`. */
  @ApiProperty({ type: String, nullable: true })
  pinyin!: string | null;
  /** Public dictionary words of the Chinese side, in reading order, each once. */
  words!: DictionaryTranslateWordDto[];
}

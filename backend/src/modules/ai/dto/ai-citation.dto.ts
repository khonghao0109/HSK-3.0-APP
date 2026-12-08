import { ApiProperty, getSchemaPath } from '@nestjs/swagger';

/**
 * A source of an answer (chat-spec §3.2): ids the client builds its route
 * from, and a `label` to show. Only sources a learner can open now are sent.
 */
export class AiWordCitationDto {
  @ApiProperty({ enum: ['word'] })
  type!: 'word';

  /** `<hanzi> <pinyin>`. */
  @ApiProperty({ maxLength: 120 })
  label!: string;

  @ApiProperty({ type: 'integer' })
  wordId!: number;
}

export class AiGrammarCitationDto {
  @ApiProperty({ enum: ['grammar'] })
  type!: 'grammar';

  /** Title of the grammar point; the app has no page for it. */
  @ApiProperty({ maxLength: 120 })
  label!: string;

  code!: string;
}

export class AiTopicCitationDto {
  @ApiProperty({ enum: ['topic'] })
  type!: 'topic';

  /** Title of the topic. */
  @ApiProperty({ maxLength: 120 })
  label!: string;

  @ApiProperty({ type: 'integer' })
  lessonId!: number;

  @ApiProperty({ type: 'integer' })
  topicId!: number;
}

export class AiLessonCitationDto {
  @ApiProperty({ enum: ['lesson'] })
  type!: 'lesson';

  /** Title of the lesson. */
  @ApiProperty({ maxLength: 120 })
  label!: string;

  @ApiProperty({ type: 'integer' })
  lessonId!: number;
}

export const AI_CITATION_MODELS = [
  AiWordCitationDto,
  AiGrammarCitationDto,
  AiTopicCitationDto,
  AiLessonCitationDto,
];

/** A list of citations, told apart by `type`. */
export const AI_CITATIONS_SCHEMA = {
  type: 'array' as const,
  items: {
    oneOf: AI_CITATION_MODELS.map((model) => ({ $ref: getSchemaPath(model) })),
  },
};

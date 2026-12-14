import { ApiProperty, type SchemaObject } from '@nestjs/swagger';

/** Q458: legacy `text` blocks plus `paragraph` blocks with pinyin/meaning. */
export type StoryContentBlock =
  | { type: 'text'; value: string }
  | {
      type: 'paragraph';
      hanzi: string;
      pinyin?: string | null;
      meaningVi?: string | null;
    };

export const STORY_CONTENT_BLOCK_SCHEMA: SchemaObject = {
  oneOf: [
    {
      type: 'object',
      required: ['type', 'value'],
      properties: {
        type: { type: 'string', enum: ['text'] },
        value: { type: 'string' },
      },
    },
    {
      type: 'object',
      required: ['type', 'hanzi'],
      properties: {
        type: { type: 'string', enum: ['paragraph'] },
        hanzi: { type: 'string' },
        pinyin: { type: 'string', nullable: true },
        meaningVi: { type: 'string', nullable: true },
      },
    },
  ],
};

export class StoryItemDto {
  id!: number;
  levelId!: number;
  title!: string;

  @ApiProperty({ type: 'array', items: STORY_CONTENT_BLOCK_SCHEMA })
  content!: StoryContentBlock[];

  slug!: string;
}

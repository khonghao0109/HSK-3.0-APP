import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Schema = {
  required?: string[];
  properties?: Record<string, { items?: unknown; maxLength?: number }>;
};

/** The contract clients generate their types from (chat-spec §3.2). */
describe('citations in the committed openapi.json', () => {
  const { schemas } = (
    JSON.parse(
      readFileSync(resolve(__dirname, '../../../../openapi.json'), 'utf8'),
    ) as { components: { schemas: Record<string, Schema | undefined> } }
  ).components;

  it('types the citations of an answer and of a history message as the four labelled sources', () => {
    for (const owner of ['AiChatAnswerDto', 'AiMessageDto'])
      expect([owner, schemas[owner]?.properties?.citations.items]).toEqual([
        owner,
        {
          oneOf: [
            { $ref: '#/components/schemas/AiWordCitationDto' },
            { $ref: '#/components/schemas/AiGrammarCitationDto' },
            { $ref: '#/components/schemas/AiTopicCitationDto' },
            { $ref: '#/components/schemas/AiLessonCitationDto' },
          ],
        },
      ]);
  });

  it('requires the label and the ids of every source', () => {
    expect(
      [
        'AiWordCitationDto',
        'AiGrammarCitationDto',
        'AiTopicCitationDto',
        'AiLessonCitationDto',
      ].map((name) => [
        [...(schemas[name]?.required ?? [])].sort(),
        schemas[name]?.properties?.label.maxLength,
      ]),
    ).toEqual([
      [['label', 'type', 'wordId'], 120],
      [['code', 'label', 'type'], 120],
      [['label', 'lessonId', 'topicId', 'type'], 120],
      [['label', 'lessonId', 'type'], 120],
    ]);
  });
});

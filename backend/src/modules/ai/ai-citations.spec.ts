import { toCitations } from './ai-citations';

describe('toCitations (chat-spec §3.2, §6.2)', () => {
  it('turns the four key shapes into citations, in order, and drops the rest', () => {
    expect(
      toCitations([
        'word:12',
        'bogus',
        'grammar:HSK1-G031',
        'topic:45:210',
        'lesson:45',
        'word:abc',
      ]),
    ).toEqual([
      { type: 'word', wordId: 12 },
      { type: 'grammar', code: 'HSK1-G031' },
      { type: 'topic', lessonId: 45, topicId: 210 },
      { type: 'lesson', lessonId: 45 },
    ]);
  });

  it('drops ids above the int4 range and grammar codes longer than 64 characters', () => {
    expect(
      toCitations([
        'word:2147483647',
        'word:2147483648',
        'lesson:99999999999999999999',
        'topic:2147483648:1',
        'topic:1:2147483648',
        `grammar:${'G'.repeat(64)}`,
        `grammar:${'G'.repeat(65)}`,
      ]),
    ).toEqual([
      { type: 'word', wordId: 2147483647 },
      { type: 'grammar', code: 'G'.repeat(64) },
    ]);
  });

  it('keeps the first twenty citations', () => {
    const keys = Array.from({ length: 30 }, (_, index) => [
      'junk',
      `word:${String(index + 1)}`,
    ]).flat();
    expect(toCitations(keys)).toEqual(
      Array.from({ length: 20 }, (_, index) => ({
        type: 'word',
        wordId: index + 1,
      })),
    );
  });
});

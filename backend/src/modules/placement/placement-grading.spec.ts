import { QuestionType, Skill } from '@prisma/client';

import { gradePlacementAnswer } from './placement-grading';

const base = {
  questionId: 1,
  questionVersion: 1,
  skill: Skill.reading,
  content: '?',
  explanation: null,
};

describe('gradePlacementAnswer reuses exam-scoring (spec §2.4)', () => {
  it('grades mcq by choice against correctAnswer.optionId', () => {
    const question = {
      ...base,
      type: QuestionType.mcq,
      answers: {
        options: [
          { id: 'a', text: '一' },
          { id: 'b', text: '二' },
        ],
      },
      correctAnswer: { optionId: 'b' },
    };
    expect(gradePlacementAnswer(question, { choice: 'b' })).toBe(true);
    expect(gradePlacementAnswer(question, { choice: 'a' })).toBe(false);
  });

  it('grades fill_blank with the exam text match (trim, NFKC, inner spaces)', () => {
    const question = {
      ...base,
      skill: Skill.writing,
      type: QuestionType.fill_blank,
      answers: {},
      correctAnswer: { acceptedTexts: ['的'] },
    };
    expect(gradePlacementAnswer(question, { text: ' 的 ' })).toBe(true);
    expect(gradePlacementAnswer(question, { text: '地' })).toBe(false);
  });

  it('grades true_false and arrange_sentence', () => {
    expect(
      gradePlacementAnswer(
        {
          ...base,
          type: QuestionType.true_false,
          answers: {},
          correctAnswer: { value: false },
        },
        { value: false },
      ),
    ).toBe(true);
    expect(
      gradePlacementAnswer(
        {
          ...base,
          type: QuestionType.arrange_sentence,
          answers: {
            tokens: [
              { id: 't1', text: '我' },
              { id: 't2', text: '好' },
            ],
          },
          correctAnswer: { tokenIds: ['t2', 't1'] },
        },
        { order: ['t1', 't2'] },
      ),
    ).toBe(false);
  });
});

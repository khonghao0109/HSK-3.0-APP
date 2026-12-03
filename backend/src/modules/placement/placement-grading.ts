import type { Prisma, QuestionType, Skill } from '@prisma/client';

import { scoreExamAttempt } from '../exam/exam-scoring';
import { EXAM_SNAPSHOT_SCHEMA_VERSION } from '../exam/exam-snapshot.builder';

export type PlacementGradableQuestion = {
  questionId: number;
  questionVersion: number;
  type: QuestionType;
  skill: Skill;
  content: string;
  answers: Prisma.JsonValue;
  correctAnswer: Prisma.JsonValue;
  explanation: string | null;
};

const KEY = 'placement';

/**
 * Grades one placement answer with the exam scorer itself (spec §2.4): the
 * question is wrapped in a one-question frozen payload, so mcq, true_false,
 * fill_blank (exam text match) and arrange_sentence follow exactly the exam
 * rules. Throws `ExamScoringError` for a question the exam cannot grade.
 */
export function gradePlacementAnswer(
  question: PlacementGradableQuestion,
  answer: Prisma.JsonValue,
): boolean {
  const result = scoreExamAttempt({
    payload: {
      schemaVersion: EXAM_SNAPSHOT_SCHEMA_VERSION,
      test: {
        id: 0,
        title: KEY,
        instruction: null,
        levelCode: KEY,
        durationMinutes: 0,
        passScore: null,
        maxScore: 100,
        scoringVersion: KEY,
      },
      sections: [
        {
          key: KEY,
          orderIndex: 1,
          skill: question.skill,
          title: KEY,
          instruction: null,
          maxScore: 100,
          groups: [
            {
              key: KEY,
              orderIndex: 1,
              title: null,
              instruction: null,
              content: null,
              audio: null,
              image: null,
              questions: [
                {
                  key: KEY,
                  orderIndex: 1,
                  questionId: question.questionId,
                  questionVersion: question.questionVersion,
                  type: question.type,
                  skill: question.skill,
                  content: question.content,
                  answers: question.answers,
                  audio: null,
                  image: null,
                  correctAnswer: question.correctAnswer,
                  explanation: question.explanation,
                },
              ],
            },
          ],
        },
      ],
    },
    answers: new Map([[KEY, answer]]),
    tagsByQuestionId: new Map(),
    passScore: null,
  });
  return result.questions[0]?.isCorrect === true;
}

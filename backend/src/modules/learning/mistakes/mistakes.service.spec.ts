import { MistakesService } from './mistakes.service';

describe('MistakesService', () => {
  it('asks for no exercise whose current type is speaking_repeat (Q531)', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = {
      lessonExerciseAttempt: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1,
            exerciseId: 7,
            attemptNumber: 1,
            isCorrect: false,
            submittedAt: new Date(0),
          },
        ]),
      },
      lessonExercise: { findMany },
    };

    const result = await new MistakesService(prisma as never).list(1, {
      page: 1,
      limit: 20,
      source: 'lesson',
      status: 'all',
    });

    expect(result.data).toEqual([]);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          type: { not: 'speaking_repeat' },
        }) as unknown,
      }),
    );
  });
});

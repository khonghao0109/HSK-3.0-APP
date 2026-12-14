import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { QuestionAuthoringService } from '../question-authoring.service';
import { TestAuthoringService } from '../test-authoring.service';
import { isBusinessPublishError } from './scheduled-publish.service';

/** FIX1 P2: only a lost race is retried; a stale `expectedUpdatedAt` is final. */
describe('isBusinessPublishError', () => {
  const conflict = (code: string) =>
    new ConflictException({ code, message: 'x' });

  it.each([
    ['CONTENT_CONCURRENT_UPDATE', false],
    ['TEST_CONCURRENT_UPDATE', true],
    ['QUESTION_CONCURRENT_UPDATE', true],
  ])('%s → %s', (code, expected) => {
    expect(isBusinessPublishError(conflict(code))).toBe(expected);
  });

  const actor = { id: 1, role: 'admin' };
  const context = { correlationId: 'scheduled-publish:1' };

  it.each(['P2034', '40001', '40P01'])(
    'retries when the question or test publish hits %s',
    async (code) => {
      const prisma = {
        $transaction: jest.fn().mockRejectedValue(
          new Prisma.PrismaClientKnownRequestError('db error', {
            code,
            clientVersion: 'test',
          }),
        ),
      };
      const questions = new QuestionAuthoringService(
        prisma as never,
        {} as never,
      );
      const tests = new TestAuthoringService(prisma as never, {} as never);
      for (const publish of [
        () => questions.publishQuestionRevision(actor, 1, 1, context),
        () =>
          tests.publishTest(
            actor,
            1,
            { expectedUpdatedAt: new Date(0).toISOString() },
            context,
          ),
      ]) {
        const error: unknown = await publish().catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ConflictException);
        expect(isBusinessPublishError(error)).toBe(false);
      }
    },
  );
});

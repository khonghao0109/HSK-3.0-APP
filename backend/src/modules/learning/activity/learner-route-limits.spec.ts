import { AuthController, authMeLimit } from '../../auth/auth.controller';
import {
  ExamController,
  examAnswerBatchLimit,
  examAnswerSaveLimit,
  examAttemptLimit,
  examAttemptReadLimit,
  examAttemptSubmitLimit,
  examMediaGrantLimit,
  examTestListLimit,
} from '../../exam/exam.controller';
import { MediaController } from '../../media/media.controller';
import {
  isNotMediaContentRoute,
  mediaContentIpLimit,
} from '../../media/media-content-ip-throttle';
import {
  grantTracker,
  mediaAccessLimit,
  mediaContentGrantLimit,
} from '../../media/media-content-throttle';
import {
  courseReadLimit,
  courseWriteLimit,
  LearningCourseController,
} from '../course/learning-course.controller';
import {
  MistakesController,
  mistakesReadLimit,
} from '../mistakes/mistakes.controller';
import {
  ReviewController,
  reviewGradeLimit,
  reviewQueueReadLimit,
  reviewSessionWriteLimit,
} from '../review/review.controller';
import {
  exerciseAttemptLimit,
  LessonActivityController,
} from './lesson-activity.controller';
import {
  LearnerVideoController,
  videoReadLimit,
} from '../../video/learner-video.controller';
import {
  PronunciationController,
  pronunciationAssessmentLimit,
} from '../../pronunciation/pronunciation.controller';
import { LevelsController, levelsReadLimit } from '../levels.controller';

function withNodeEnv(nodeEnv: string, run: () => void): void {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = nodeEnv;
  try {
    run();
  } finally {
    process.env.NODE_ENV = previous;
  }
}

describe('learner route limits', () => {
  it.each([
    ['production', 120, 60, 60, 60, 600, 120],
    ['test', 1_000, 1_000, 1_000, 1_000, 10_000, 1_000],
  ])(
    'resolves limits under NODE_ENV=%s',
    (
      nodeEnv,
      authMe,
      exerciseAttempt,
      examAttempt,
      contentGrant,
      contentIp,
      mediaAccess,
    ) => {
      withNodeEnv(nodeEnv, () => {
        expect(authMeLimit()).toBe(authMe);
        expect(exerciseAttemptLimit()).toBe(exerciseAttempt);
        expect(examAttemptLimit()).toBe(examAttempt);
        expect(mediaContentGrantLimit()).toBe(contentGrant);
        expect(mediaContentIpLimit()).toBe(contentIp);
        expect(mediaAccessLimit()).toBe(mediaAccess);
      });
    },
  );

  it('resolves the M4.2b exam answer limits under both environments (TL-130)', () => {
    const expected = [
      {
        nodeEnv: 'production',
        save: 240,
        batch: 60,
        read: 60,
        grants: 30,
        submit: 10,
      },
      {
        nodeEnv: 'test',
        save: 1_000,
        batch: 60,
        read: 60,
        grants: 30,
        submit: 1_000,
      },
    ];
    for (const row of expected) {
      withNodeEnv(row.nodeEnv, () => {
        expect(examAnswerSaveLimit()).toBe(row.save);
        expect(examAnswerBatchLimit()).toBe(row.batch);
        expect(examAttemptReadLimit()).toBe(row.read);
        expect(examMediaGrantLimit()).toBe(row.grants);
        expect(examAttemptSubmitLimit()).toBe(row.submit);
      });
    }
  });

  it('resolves the M4.5 exam list limit in every environment (B1)', () => {
    for (const nodeEnv of ['production', 'test']) {
      withNodeEnv(nodeEnv, () => {
        expect(examTestListLimit()).toBe(60);
      });
    }
  });

  it('resolves the M3.2 review queue limit in every environment', () => {
    for (const nodeEnv of ['production', 'test']) {
      withNodeEnv(nodeEnv, () => {
        expect(reviewQueueReadLimit()).toBe(60);
      });
    }
  });

  it('resolves the M3.2 review session limits in every environment', () => {
    for (const nodeEnv of ['production', 'test']) {
      withNodeEnv(nodeEnv, () => {
        expect(reviewSessionWriteLimit()).toBe(20);
        expect(reviewGradeLimit()).toBe(120);
      });
    }
  });

  it('resolves the M3.6 mistake book limit in every environment', () => {
    for (const nodeEnv of ['production', 'test']) {
      withNodeEnv(nodeEnv, () => {
        expect(mistakesReadLimit()).toBe(60);
      });
    }
  });

  it.each([
    ['production', 60],
    ['development', 60],
    ['test', 1_000],
  ])(
    'resolves the M3.8b video and level read limits under NODE_ENV=%s',
    (nodeEnv, limit) => {
      withNodeEnv(nodeEnv, () => {
        expect(videoReadLimit()).toBe(limit);
        expect(levelsReadLimit()).toBe(limit);
      });
    },
  );

  it('resolves the ADR-009 C3a course limits in every environment', () => {
    for (const nodeEnv of ['production', 'test']) {
      withNodeEnv(nodeEnv, () => {
        expect(courseReadLimit()).toBe(60);
        expect(courseWriteLimit()).toBe(20);
      });
    }
  });

  it.each([
    [
      'AuthController.getProfile',
      AuthController.prototype,
      'getProfile',
      authMeLimit,
    ],
    [
      'LessonActivityController.submitAttempt',
      LessonActivityController.prototype,
      'submitAttempt',
      exerciseAttemptLimit,
    ],
    [
      'ExamController.startAttempt',
      ExamController.prototype,
      'startAttempt',
      examAttemptLimit,
    ],
    [
      'ExamController.listTests',
      ExamController.prototype,
      'listTests',
      examTestListLimit,
    ],
    [
      'ExamController.saveAnswer',
      ExamController.prototype,
      'saveAnswer',
      examAnswerSaveLimit,
    ],
    [
      'ExamController.saveAnswers',
      ExamController.prototype,
      'saveAnswers',
      examAnswerBatchLimit,
    ],
    [
      'ExamController.getAttempt',
      ExamController.prototype,
      'getAttempt',
      examAttemptReadLimit,
    ],
    [
      'ExamController.getAttemptResult',
      ExamController.prototype,
      'getAttemptResult',
      examAttemptReadLimit,
    ],
    [
      'ExamController.getAttemptReview',
      ExamController.prototype,
      'getAttemptReview',
      examAttemptReadLimit,
    ],
    [
      'ExamController.getMediaGrants',
      ExamController.prototype,
      'getMediaGrants',
      examMediaGrantLimit,
    ],
    [
      'ExamController.submitAttempt',
      ExamController.prototype,
      'submitAttempt',
      examAttemptSubmitLimit,
    ],
    [
      'ReviewController.getQueue',
      ReviewController.prototype,
      'getQueue',
      reviewQueueReadLimit,
    ],
    [
      'ReviewController.getOverview',
      ReviewController.prototype,
      'getOverview',
      reviewQueueReadLimit,
    ],
    [
      'ReviewController.getCurrentSession',
      ReviewController.prototype,
      'getCurrentSession',
      reviewQueueReadLimit,
    ],
    [
      'ReviewController.createSession',
      ReviewController.prototype,
      'createSession',
      reviewSessionWriteLimit,
    ],
    [
      'ReviewController.completeSession',
      ReviewController.prototype,
      'completeSession',
      reviewSessionWriteLimit,
    ],
    [
      'ReviewController.gradeCard',
      ReviewController.prototype,
      'gradeCard',
      reviewGradeLimit,
    ],
    [
      'MistakesController.list',
      MistakesController.prototype,
      'list',
      mistakesReadLimit,
    ],
    [
      'MistakesController.summary',
      MistakesController.prototype,
      'summary',
      mistakesReadLimit,
    ],
    [
      'LearningCourseController.listCourses',
      LearningCourseController.prototype,
      'listCourses',
      courseReadLimit,
    ],
    [
      'LearningCourseController.getCourse',
      LearningCourseController.prototype,
      'getCourse',
      courseReadLimit,
    ],
    [
      'LearningCourseController.enroll',
      LearningCourseController.prototype,
      'enroll',
      courseWriteLimit,
    ],
    [
      'LearningCourseController.leave',
      LearningCourseController.prototype,
      'leave',
      courseWriteLimit,
    ],
    [
      'LearningCourseController.setCurrent',
      LearningCourseController.prototype,
      'setCurrent',
      courseWriteLimit,
    ],
    [
      'LearnerVideoController.list',
      LearnerVideoController.prototype,
      'list',
      videoReadLimit,
    ],
    [
      'LearnerVideoController.detail',
      LearnerVideoController.prototype,
      'detail',
      videoReadLimit,
    ],
    [
      'PronunciationController.assess',
      PronunciationController.prototype,
      'assess',
      pronunciationAssessmentLimit,
    ],
    [
      'LevelsController.getLevels',
      LevelsController.prototype,
      'getLevels',
      levelsReadLimit,
    ],
    [
      'MediaController.getContent',
      MediaController.prototype,
      'getContent',
      mediaContentGrantLimit,
    ],
    [
      'MediaController.createAccess',
      MediaController.prototype,
      'createAccess',
      mediaAccessLimit,
    ],
  ] as const)(
    '%s carries its own throttle metadata',
    (_name, proto, method, limit) => {
      const handler: unknown = Object.getOwnPropertyDescriptor(
        proto,
        method,
      )?.value;
      expect(
        Reflect.getMetadata('THROTTLER:LIMITdefault', handler as object),
      ).toBe(limit);
      expect(
        Reflect.getMetadata('THROTTLER:TTLdefault', handler as object),
      ).toBe(60_000);
    },
  );

  it('tracks only MediaController.getContent by grant', () => {
    const tracker = (method: string) =>
      Reflect.getMetadata(
        'THROTTLER:TRACKERdefault',
        Object.getOwnPropertyDescriptor(MediaController.prototype, method)
          ?.value as object,
      ) as unknown;

    expect(tracker('getContent')).toBe(grantTracker);
    expect(tracker('createAccess')).toBeUndefined();
  });

  it.each([
    [MediaController, 'getContent', false],
    [MediaController, 'createAccess', true],
    [AuthController, 'getProfile', true],
    [LessonActivityController, 'submitAttempt', true],
    [ExamController, 'startAttempt', true],
  ] as const)(
    'mediaContentIp skipIf for %p.%s is %p',
    (controller, method, skipped) => {
      const handler: unknown = Object.getOwnPropertyDescriptor(
        controller.prototype,
        method,
      )?.value;

      expect(
        isNotMediaContentRoute({
          getClass: () => controller,
          getHandler: () => handler,
        }),
      ).toBe(skipped);
    },
  );
});

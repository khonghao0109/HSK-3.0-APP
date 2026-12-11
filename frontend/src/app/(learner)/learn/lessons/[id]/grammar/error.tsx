'use client';

import {
  LessonUnitError,
  type LearnErrorProps,
} from '@/features/learner-shell/learn-error';

/** UI-UP 2a2: a unit flow fails in the `.w-focus` frame, a topic list in the web frame. */
export default function UnitError(props: LearnErrorProps) {
  return <LessonUnitError {...props} />;
}

import type { LessonState } from '../api/learning-contract';

export type Spot = 'c' | 'r' | 'l';

// PO 30/11/2026: center, right, center, left, so every pair touches the center (same as web).
const CYCLE: readonly Spot[] = ['c', 'r', 'c', 'l'];

export function spotOf(position: number): Spot {
  return CYCLE[(((position - 1) % 4) + 4) % 4] ?? 'c';
}

const STATE_TEXT: Record<LessonState, string> = {
  done: ', đã hoàn thành',
  current: ', đang học',
  available: ', có thể học',
  locked: ', đã khoá',
};

export type TrailNode = {
  spot: Spot;
  /** Visible line under the name. */
  label: string;
  /** Screen-reader name of the whole node. */
  accessibilityLabel: string;
  badge: 'check' | 'lock' | null;
  ring: boolean;
  percent: number;
};

/** How one lesson of GET /learning/path (or a course unit) is drawn on the trail. */
export function trailNode(
  lesson: { state: LessonState; position: number; title: string; completionPercent: number },
  availableLabel = 'Có thể học',
): TrailNode {
  const percent = Math.round(lesson.completionPercent);
  const label =
    lesson.state === 'done'
      ? 'Đã xong'
      : lesson.state === 'current'
        ? `Đang học · ${percent}%`
        : lesson.state === 'available'
          ? availableLabel
          : 'Chưa mở';
  return {
    spot: spotOf(lesson.position),
    label,
    accessibilityLabel: `Bài ${lesson.position}, ${lesson.title}${STATE_TEXT[lesson.state]}`,
    badge: lesson.state === 'done' ? 'check' : lesson.state === 'locked' ? 'lock' : null,
    ring: lesson.state === 'current' || (lesson.state === 'available' && percent > 0),
    percent,
  };
}

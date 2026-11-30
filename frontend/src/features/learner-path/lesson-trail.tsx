'use client';

import Link from 'next/link';

import { Icon } from '@/components/ui/icon';
import { wholePercent } from '@/features/learner-home/percent';
import { ToastButton } from '@/features/learner-shell/learner-toast';
import { TOAST_LOCKED } from '@/features/learner-shell/learner-toast-messages';

export type TrailState = 'done' | 'current' | 'available' | 'locked';

/** One lesson as both screens already parsed it (no fetch, no Zod here). */
export type TrailLesson = {
  id: number;
  title: string;
  position: number;
  state: TrailState;
  completionPercent: number;
  href: string;
};

type Spot = 'c' | 'r' | 'l';

// PO 30/11: center, right, center, left, so every pair touches the center.
const CYCLE: readonly Spot[] = ['c', 'r', 'c', 'l'];

const STATE_TEXT: Record<TrailState, string> = {
  done: ', đã hoàn thành',
  current: ', đang học',
  available: ', có thể học',
  locked: ', đã khoá',
};

// Paths in a 100×100 box: leave the node sideways (above its name), then
// come down into the next node's center.
const DOWN_RIGHT = 'M0 0C100 0 100 0 100 100';
const DOWN_LEFT = 'M100 0C0 0 0 0 0 100';
const CENTER_X: Record<Spot, number> = { l: 0, c: 1, r: 2 };

function spotOf(position: number): Spot {
  const index = (((position - 1) % 4) + 4) % 4;
  return CYCLE[index] ?? 'c';
}

function Connector({
  from,
  to,
  toCurrent,
}: {
  from: Spot;
  to: Spot;
  toCurrent: boolean;
}) {
  const half = from === 'l' || to === 'l' ? 'l' : 'r';
  const d = CENTER_X[to] > CENTER_X[from] ? DOWN_RIGHT : DOWN_LEFT;
  return (
    <svg
      className={`trail__link is-${half}${toCurrent ? ' to-current' : ''}`}
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <path d={d} />
    </svg>
  );
}

function Node({
  lesson,
  availableLabel,
}: {
  lesson: TrailLesson;
  availableLabel: string;
}) {
  const percent = wholePercent(lesson.completionPercent);
  const ring =
    lesson.state === 'current' || (lesson.state === 'available' && percent > 0);
  const badge =
    lesson.state === 'done'
      ? 'check'
      : lesson.state === 'locked'
        ? 'lock'
        : null;
  const label =
    lesson.state === 'done'
      ? 'Đã xong'
      : lesson.state === 'current'
        ? `Đang học · ${percent}%`
        : lesson.state === 'available'
          ? availableLabel
          : 'Chưa mở';
  const body = (
    <>
      <span className="trail__disc">
        {ring && (
          <svg className="trail__ring" aria-hidden="true" viewBox="0 0 36 36">
            <circle className="trail__track" cx="18" cy="18" r="16" />
            <circle
              className="trail__arc"
              cx="18"
              cy="18"
              r="16"
              pathLength="100"
              strokeDasharray={`${percent} 100`}
            />
          </svg>
        )}
        <span className="trail__no">
          <span className="sr-only">Bài </span>
          {lesson.position}
        </span>
        {badge && (
          <span className="trail__badge">
            <Icon name={badge} size={12} />
          </span>
        )}
      </span>
      <span className="trail__name">{lesson.title}</span>
      <span className="trail__sr sr-only">{STATE_TEXT[lesson.state]}</span>
      <span className="trail__label" aria-hidden="true">
        {label}
      </span>
    </>
  );

  // Q44: a locked lesson only explains why; open ones go to the lesson page.
  if (lesson.state === 'locked') {
    return (
      <ToastButton
        className="trail__node is-locked"
        message={TOAST_LOCKED}
        aria-disabled="true"
      >
        {body}
      </ToastButton>
    );
  }
  return (
    <Link
      className={`trail__node is-${lesson.state}`}
      href={lesson.href}
      aria-current={lesson.state === 'current' ? 'step' : undefined}
    >
      {body}
    </Link>
  );
}

/**
 * Lesson trail (PO 30/11/2026): round nodes zigzag center/right/center/left
 * on one curved line, the name under each node. Shared by /learn/path and the
 * course units; the connectors are decoration only.
 */
export function LessonTrail({
  lessons,
  availableLabel = 'Có thể học',
}: {
  lessons: TrailLesson[];
  availableLabel?: string | undefined;
}) {
  return (
    <ol className="trail">
      {lessons.map((lesson, index) => {
        const spot = spotOf(lesson.position);
        const next = lessons[index + 1];
        return (
          <li className={`trail__step is-${spot}`} key={lesson.id}>
            {next && (
              <Connector
                from={spot}
                to={spotOf(next.position)}
                toCurrent={next.state === 'current'}
              />
            )}
            <Node lesson={lesson} availableLabel={availableLabel} />
          </li>
        );
      })}
    </ol>
  );
}

'use client';

import { useId, useState } from 'react';

import { Icon } from '@/components/ui/icon';
import { LessonTrail } from '@/features/learner-path/lesson-trail';

import {
  nextCourseLesson,
  VOLUME_LABEL,
  type CourseLesson,
  type CourseUnit,
} from './course-model';

function UnitState({ unit }: { unit: CourseUnit }) {
  const has = (state: CourseLesson['state']) =>
    unit.lessons.some((lesson) => lesson.state === state);
  if (
    unit.lessons.length > 0 &&
    unit.lessons.every((l) => l.state === 'done')
  ) {
    return (
      <span className="crs-unit__state is-done">
        <Icon name="check-circle" size={16} />
        Đã xong
      </span>
    );
  }
  if (has('current')) {
    return <span className="crs-unit__state is-current">Đang học</span>;
  }
  if (has('available')) {
    return (
      <span className="crs-unit__state">
        <Icon name="play" size={16} />
        {unit.lessons[0]?.state === 'available' ? 'Đã mở bài đầu' : 'Đã mở'}
      </span>
    );
  }
  return (
    <span className="crs-unit__state">
      <Icon name="lock" size={16} />
      Chưa mở
    </span>
  );
}

/** Units of a course detail: one disclosure button per unit (aria-expanded). */
export function CourseUnits({ units }: { units: CourseUnit[] }) {
  const ids = useId();
  const [open, setOpen] = useState<ReadonlySet<number>>(() => {
    // PO 24/11: only the current lesson's unit (else the next open one's).
    const next = nextCourseLesson({ units });
    return new Set(next ? [next.unitIndex] : []);
  });

  function toggle(index: number) {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  return (
    <ol className="crs-units">
      {units.map((unit, index) => {
        const bodyId = `${ids}-u${index}`;
        const expanded = open.has(index);
        const done = unit.lessons.filter((l) => l.state === 'done').length;
        const volume = unit.volume ? VOLUME_LABEL[unit.volume] : null;
        return (
          <li className="crs-unit" key={`${unit.orderIndex}-${index}`}>
            <button
              className="crs-unit__head"
              type="button"
              aria-expanded={expanded}
              aria-controls={bodyId}
              onClick={() => toggle(index)}
            >
              <span>
                <span className="crs-unit__name">
                  {unit.title}
                  {volume && (
                    <span className="crs-vol">
                      <span lang="zh-Hans">{volume[0]}</span> {volume[1]}
                    </span>
                  )}
                </span>
                <span className="crs-unit__sub">
                  {`${unit.lessons.length} bài · ${done} đã xong`}
                </span>
              </span>
              <UnitState unit={unit} />
              <Icon name="chevron-down" className="crs-unit__chev" />
            </button>
            <div className="crs-unit__body" id={bodyId} hidden={!expanded}>
              <LessonTrail
                availableLabel="Đã mở"
                lessons={unit.lessons.map((lesson) => ({
                  ...lesson,
                  href: `/learn/lessons/${lesson.id}`,
                }))}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

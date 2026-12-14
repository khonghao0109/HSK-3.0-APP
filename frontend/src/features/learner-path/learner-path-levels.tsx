'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

import { EmptyState } from '@/components/ui/state';
import { levelLabel } from '@/features/learner-home/level-label';
import { percentClass } from '@/features/learner-home/percent';

import type {
  LessonState,
  PathLesson,
  PathLevel,
} from './learning-path-contract';
import { LessonTrail } from './lesson-trail';
import { PATH_LEVEL_CODES } from './path-level-codes';

function tabId(code: string): string {
  return `path-tab-${code}`;
}

/**
 * Level tabs (Q19), in order, default to the goal level; a level without
 * lessons has no tab (Q503). Tab changes are local state only; no network call.
 *
 * `midCard` is the M2.10d F4 copy of the "Bài tiếp theo" card for the
 * 1024–1279px layout. It is rendered between the tabs and the panel — right
 * above the lesson grid, where the eye sees it — so the DOM and the visual
 * order match (the ≥ 1280px copy stays after `main`).
 */
export function LearnerPathLevels({
  levels,
  initialCode,
  midCard = null,
}: {
  levels: PathLevel[];
  initialCode: string;
  midCard?: ReactNode;
}) {
  const codes = PATH_LEVEL_CODES.filter((code) =>
    levels.some((item) => item.code === code && item.lessons.length > 0),
  );
  const [chosen, setSelected] = useState<string>(initialCode);
  const selected =
    codes.find((code) => code === chosen) ?? codes[0] ?? PATH_LEVEL_CODES[0];
  const listRef = useRef<HTMLDivElement>(null);

  // Bring the selected tab into the scrolling strip without scrolling the page.
  useEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !tab) return;
    const listBox = list.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    if (tabBox.left < listBox.left || tabBox.right > listBox.right) {
      list.scrollLeft +=
        tabBox.left - listBox.left - (listBox.width - tabBox.width) / 2;
    }
  }, [selected]);

  function focusTab(code: string) {
    setSelected(code);
    listRef.current?.querySelector<HTMLElement>(`#${tabId(code)}`)?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const index = codes.findIndex((code) => code === selected);
    const last = codes.length - 1;
    const next =
      event.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : event.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    const code = next === null ? undefined : codes[next];
    if (!code) return;
    event.preventDefault();
    focusTab(code);
  }

  const level = levels.find((item) => item.code === selected);
  const label = levelLabel(selected);
  const lessons = [...(level?.lessons ?? [])].sort(
    (a, b) => a.position - b.position,
  );

  return (
    <>
      <div
        ref={listRef}
        className="path-tabs"
        role="tablist"
        aria-label="Cấp độ HSK"
        onKeyDown={onKeyDown}
      >
        {codes.map((code) => {
          const on = code === selected;
          return (
            <button
              key={code}
              id={tabId(code)}
              className="path-tab"
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls="path-panel"
              tabIndex={on ? 0 : -1}
              onClick={() => setSelected(code)}
            >
              {levelLabel(code)}
            </button>
          );
        })}
      </div>

      {midCard}

      <section
        className="path-panel"
        id="path-panel"
        role="tabpanel"
        aria-labelledby="path-title"
        tabIndex={level && lessons.length > 0 ? undefined : 0}
      >
        <h1 className="path-title" id="path-title">
          {`Lộ trình ${label}`}
        </h1>
        {level && lessons.length > 0 ? (
          <>
            <p className="path-sub">
              {`Hoàn thành ${level.lessonCount} bài để nắm vững ${label}`}
            </p>
            <LessonTrail
              lessons={lessons.map((lesson) => ({
                ...lesson,
                href: `/learn/lessons/${lesson.id}`,
              }))}
            />
          </>
        ) : (
          <EmptyState icon="lock" title={`${label} chưa mở.`} />
        )}
      </section>
      {level && lessons.length > 0 && (
        <PathSummary level={level} lessons={lessons} label={label} />
      )}
    </>
  );
}

/** Web "Tiến độ" card of the selected level (mẫu web/path.html). */
function PathSummary({
  level,
  lessons,
  label,
}: {
  level: PathLevel;
  lessons: PathLesson[];
  label: string;
}) {
  const count = (state: LessonState) =>
    lessons.filter((lesson) => lesson.state === state).length;
  const rows: Array<[string, string, number]> = [
    ['check-circle', 'Đã xong', count('done')],
    ['book-open', 'Đang học', count('current')],
    ['lock', 'Chưa mở', count('locked')],
  ];
  const available = count('available');
  if (available > 0) rows.splice(2, 0, ['book-open', 'Có thể học', available]);
  const share =
    level.lessonCount > 0
      ? (level.completedCount / level.lessonCount) * 100
      : 0;

  return (
    <section className="path-sum w-only" aria-labelledby="path-sum-title">
      <h2 className="path-sum__title" id="path-sum-title">
        {`Tiến độ ${label}`}
      </h2>
      <p className="path-sum__big">
        <b>{level.completedCount}</b>
        {`/${level.lessonCount} bài đã xong`}
      </p>
      <span className="path-sum__bar" aria-hidden="true">
        <span className={percentClass(share)} />
      </span>
      <ul className="path-sum__legend">
        {rows.map(([icon, text, value]) => (
          <li key={text}>
            <svg className="icon" aria-hidden="true">
              <use href={`#i-${icon}`} />
            </svg>
            {`${text}: `}
            <b>{value}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

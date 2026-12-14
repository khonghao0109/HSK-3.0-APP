import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import { LearnerPathLevels } from './learner-path-levels';
import type {
  LessonState,
  PathLesson,
  PathLevel,
} from './learning-path-contract';

function lesson(
  id: number,
  position: number,
  state: LessonState,
  title: string,
): PathLesson {
  return {
    id,
    title,
    slug: `lesson-${id}`,
    position,
    state,
    completionPercent: 0,
  };
}

const hsk3: PathLevel = {
  id: 3,
  code: 'HSK3',
  name: 'HSK 3',
  orderIndex: 3,
  lessonCount: 12,
  completedCount: 1,
  // Deliberately out of position order.
  lessons: [
    lesson(30, 3, 'available', 'Mua sắm'),
    lesson(10, 1, 'done', 'Chào hỏi'),
    lesson(40, 4, 'locked', 'Du lịch'),
    lesson(20, 2, 'current', 'Gia đình'),
  ],
};

const hsk2Empty: PathLevel = {
  id: 2,
  code: 'HSK2',
  name: 'HSK 2',
  orderIndex: 2,
  lessonCount: 0,
  completedCount: 0,
  lessons: [],
};

const level = (code: string, orderIndex: number): PathLevel => ({
  ...hsk3,
  id: orderIndex,
  code,
  orderIndex,
  lessonCount: 1,
  completedCount: 0,
  lessons: [lesson(orderIndex * 100, 1, 'current', `Bài ${code}`)],
});
/** Every level has lessons. */
const all: PathLevel[] = [
  level('HSK1', 1),
  level('HSK2', 2),
  hsk3,
  level('HSK4', 4),
  level('HSK5', 5),
  level('HSK6', 6),
  level('HSK7_9', 7),
];

const LABELS = [
  'HSK 1',
  'HSK 2',
  'HSK 3',
  'HSK 4',
  'HSK 5',
  'HSK 6',
  'HSK 7–9',
];

function renderLevels(initialCode: string, levels: PathLevel[] = all) {
  return render(
    <LearnerToastProvider>
      <LearnerPathLevels levels={levels} initialCode={initialCode} />
    </LearnerToastProvider>,
  );
}

function selectedTab() {
  return screen
    .getAllByRole('tab')
    .filter((tab) => tab.getAttribute('aria-selected') === 'true');
}

function tile(title: string) {
  const name = screen.getByText(title, { selector: '.trail__name' });
  const button = name.closest<HTMLElement>('a, button');
  if (!button) throw new Error(`no tile for ${title}`);
  return button;
}

describe('LearnerPathLevels', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    fetchSpy = vi.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('renders exactly seven tabs in level order', () => {
    renderLevels('HSK3');
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(LABELS);
  });

  it('selects initialCode by default with roving tabIndex', () => {
    renderLevels('HSK3');
    const tabs = screen.getAllByRole('tab');
    tabs.forEach((tab, index) => {
      expect(tab).toHaveAttribute('aria-controls', 'path-panel');
      expect(tab).toHaveAttribute(
        'aria-selected',
        index === 2 ? 'true' : 'false',
      );
      expect(tab.tabIndex).toBe(index === 2 ? 0 : -1);
    });
  });

  it('falls back to HSK 1 for an unknown initialCode', () => {
    renderLevels('HSK10');
    expect(selectedTab().map((tab) => tab.textContent)).toEqual(['HSK 1']);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Lộ trình HSK 1' }),
    ).toBeInTheDocument();
  });

  it('shows no tab for a level without lessons, present or missing in the data (Q503)', () => {
    renderLevels('HSK1', [level('HSK1', 1), hsk2Empty, hsk3]);
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'HSK 1',
      'HSK 3',
    ]);
    const first = screen.getByRole('tab', { name: 'HSK 1' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'HSK 3' })).toHaveFocus();
    expect(screen.queryByText(/chưa mở/)).toBeNull();
  });

  it('opens the first level when the goal level is hidden (Q503)', () => {
    renderLevels('HSK5', [level('HSK1', 1), hsk3]);
    expect(selectedTab().map((tab) => tab.textContent)).toEqual(['HSK 1']);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Lộ trình HSK 1' }),
    ).toBeInTheDocument();
  });

  it('with no lessons at all uses the shared empty state (UI-UP 2a1)', () => {
    const { container } = renderLevels('HSK2', [hsk2Empty]);
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    const title = screen.getByText('HSK 1 chưa mở.', { selector: 'p' });
    expect(title).toHaveClass('state__title');
    const panel = screen.getByRole('tabpanel');
    expect(panel).toContainElement(title);
    expect(panel).toHaveAttribute('tabindex', '0');
    expect(container.querySelector('ol')).toBeNull();
  });

  it('lists lessons in position order with the lesson count', () => {
    const { container } = renderLevels('HSK3');
    expect(
      screen.getByRole('heading', { level: 1, name: 'Lộ trình HSK 3' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Hoàn thành 12 bài để nắm vững HSK 3'),
    ).toBeInTheDocument();
    expect(screen.queryByText('HSK 3 chưa mở.')).toBeNull();
    const buttons = container.querySelectorAll('ol.trail > li > .trail__node');
    expect(
      Array.from(buttons).map(
        (button) => button.querySelector('.trail__name')?.textContent,
      ),
    ).toEqual(['Chào hỏi', 'Gia đình', 'Mua sắm', 'Du lịch']);
  });

  it('moves selection and focus with arrow, Home and End keys', () => {
    renderLevels('HSK1');
    const tabs = screen.getAllByRole('tab');
    const expectSelected = (index: number) => {
      expect(selectedTab()).toEqual([tabs[index]]);
      expect(tabs[index]).toHaveFocus();
    };
    const first = tabs[0];
    if (!first) throw new Error('missing tab');
    first.focus();

    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expectSelected(1);
    fireEvent.keyDown(document.activeElement ?? first, { key: 'ArrowLeft' });
    expectSelected(0);
    fireEvent.keyDown(document.activeElement ?? first, { key: 'ArrowLeft' });
    expectSelected(6);
    fireEvent.keyDown(document.activeElement ?? first, { key: 'ArrowRight' });
    expectSelected(0);
    fireEvent.keyDown(document.activeElement ?? first, { key: 'End' });
    expectSelected(6);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Lộ trình HSK 7–9' }),
    ).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? first, { key: 'Home' });
    expectSelected(0);
  });

  it('selects a tab on click without fetching', () => {
    renderLevels('HSK1');
    fireEvent.click(screen.getByRole('tab', { name: 'HSK 3' }));
    expect(selectedTab().map((tab) => tab.textContent)).toEqual(['HSK 3']);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Lộ trình HSK 3' }),
    ).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tab', { name: 'HSK 3' }), {
      key: 'ArrowRight',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ['done', 'Chào hỏi', 'i-check', ', đã hoàn thành'],
    ['current', 'Gia đình', null, ', đang học'],
    ['available', 'Mua sắm', null, ', có thể học'],
    ['locked', 'Du lịch', 'i-lock', ', đã khoá'],
  ])('renders a %s tile', (state, title, icon, srText) => {
    renderLevels('HSK3');
    const button = tile(title);
    expect(button.getAttribute('class')).toBe(`trail__node is-${state}`);
    // PO 30/11: round node (number, state badge, progress ring) then name.
    const children = Array.from(button.children);
    expect(children.map((child) => child.getAttribute('class'))).toEqual([
      'trail__disc',
      'trail__name',
      'trail__sr sr-only',
      'trail__label',
    ]);
    const stateIcon = button.querySelector('.trail__badge use');
    if (icon) {
      expect(stateIcon?.getAttribute('href')).toBe(`#${icon}`);
    } else {
      expect(stateIcon).toBeNull();
    }
    expect(button.querySelector('.trail__label')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    expect(button.querySelector('.trail__sr')?.textContent).toBe(srText);
  });

  it.each(['altKey', 'ctrlKey', 'metaKey'])(
    'ignores arrow, Home and End keys while %s is held',
    (modifier) => {
      renderLevels('HSK1');
      const first = screen.getAllByRole('tab')[0];
      if (!first) throw new Error('missing tab');
      first.focus();
      for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) {
        fireEvent.keyDown(first, { key, [modifier]: true });
      }
      expect(selectedTab()).toEqual([first]);
      expect(first).toHaveFocus();
    },
  );

  it('leaves a panel with lessons out of the tab order', () => {
    renderLevels('HSK3');
    expect(screen.getByRole('tabpanel')).not.toHaveAttribute('tabindex');
  });

  it('marks the current lesson as the step', () => {
    renderLevels('HSK3');
    expect(tile('Gia đình')).toHaveAttribute('aria-current', 'step');
    expect(tile('Mua sắm')).not.toHaveAttribute('aria-current');
  });

  it('keeps a locked tile focusable and toasts the lock message', () => {
    renderLevels('HSK3');
    const locked = tile('Du lịch');
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked).not.toHaveAttribute('disabled');
    fireEvent.click(locked);
    expect(
      within(screen.getByRole('status')).getByText(
        'Hoàn thành bài trước để mở khoá.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('Tính năng sắp ra mắt.')).toBeNull();
  });

  it.each([
    ['Chào hỏi', 10],
    ['Gia đình', 20],
    ['Mua sắm', 30],
  ])('links open tile %s to its lesson page', (title, id) => {
    renderLevels('HSK3');
    const link = tile(title);
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', `/learn/lessons/${id}`);
    expect(link).not.toHaveAttribute('aria-disabled');
    fireEvent.click(link);
    expect(screen.queryByText('Tính năng sắp ra mắt.')).toBeNull();
  });

  it('keeps the locked tile a button, not a link', () => {
    renderLevels('HSK3');
    const locked = tile('Du lịch');
    expect(locked.tagName).toBe('BUTTON');
    expect(locked).not.toHaveAttribute('href');
  });

  it('uses no inline style', () => {
    const { container } = renderLevels('HSK3');
    expect(container.querySelector('[style]')).toBeNull();
  });

  it('shows the web state line of each tile (M2.10a)', () => {
    renderLevels('HSK3', [
      {
        ...hsk3,
        lessons: hsk3.lessons.map((item) =>
          item.state === 'current'
            ? { ...item, completionPercent: 37.6 }
            : item,
        ),
      },
    ]);
    const label = (title: string) => tile(title).querySelector('.trail__label');
    expect(label('Chào hỏi')).toHaveTextContent(/^Đã xong$/u);
    expect(label('Gia đình')).toHaveTextContent(/^Đang học · 38%$/u);
    expect(label('Mua sắm')).toHaveTextContent(/^Có thể học$/u);
    expect(label('Du lịch')).toHaveTextContent(/^Chưa mở$/u);
    expect(label('Chào hỏi')).toHaveAttribute('aria-hidden', 'true');
    // PO 30/11: the progress bar became the node ring.
    expect(tile('Gia đình').querySelector('.trail__arc')).toHaveAttribute(
      'stroke-dasharray',
      '38 100',
    );
    expect(tile('Chào hỏi').querySelector('.trail__arc')).toBeNull();
  });

  it('summarises the selected level in the web progress card', () => {
    renderLevels('HSK3', [level('HSK2', 2), hsk3]);
    const card = screen.getByRole('region', { name: 'Tiến độ HSK 3' });
    expect(card).toHaveClass('path-sum', 'w-only');
    expect(card.querySelector('.path-sum__big')).toHaveTextContent(
      /^1\/12 bài đã xong$/u,
    );
    // 1 of 12 lessons done → 8%.
    expect(card.querySelector('.path-sum__bar > span')).toHaveClass('pct-8');
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Đã xong: 1', 'Đang học: 1', 'Có thể học: 1', 'Chưa mở: 1']);

    fireEvent.click(screen.getByRole('tab', { name: 'HSK 2' }));
    expect(
      screen.getByRole('region', { name: 'Tiến độ HSK 2' }),
    ).toHaveTextContent('0/1 bài đã xong');
  });
});

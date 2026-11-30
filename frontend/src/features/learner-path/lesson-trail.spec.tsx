import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { LearnerToastProvider } from '@/features/learner-shell/learner-toast';

import { LessonTrail, type TrailLesson } from './lesson-trail';

const step = (
  position: number,
  state: TrailLesson['state'],
  completionPercent = 0,
  title = `Bài học ${position}`,
): TrailLesson => ({
  id: position * 10,
  title,
  position,
  state,
  completionPercent,
  href: `/learn/lessons/${position * 10}`,
});

const LESSONS: TrailLesson[] = [
  step(1, 'done', 100, 'Chào hỏi'),
  step(2, 'current', 40, 'Lời chào lịch sự, cảm ơn, xin lỗi'),
  step(3, 'available', 15),
  step(4, 'locked'),
  step(5, 'available'),
];

function renderTrail(lessons = LESSONS, availableLabel?: string) {
  return render(
    <LearnerToastProvider>
      <LessonTrail lessons={lessons} availableLabel={availableLabel} />
    </LearnerToastProvider>,
  );
}

const items = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('ol.trail > li'));
const node = (li: Element) => li.querySelector<HTMLElement>('.trail__node');

describe('LessonTrail (M2.14a, PO 30/11)', () => {
  it('renders one li per lesson in the given order', () => {
    const { container } = renderTrail();
    expect(
      items(container).map(
        (li) => li.querySelector('.trail__name')?.textContent,
      ),
    ).toEqual([
      'Chào hỏi',
      'Lời chào lịch sự, cảm ơn, xin lỗi',
      'Bài học 3',
      'Bài học 4',
      'Bài học 5',
    ]);
    expect(
      items(container).map((li) => li.querySelector('.trail__no')?.textContent),
    ).toEqual(['Bài 1', 'Bài 2', 'Bài 3', 'Bài 4', 'Bài 5']);
  });

  it('places nodes on the center, right, center, left cycle by position', () => {
    const { container } = renderTrail();
    expect(items(container).map((li) => li.className)).toEqual([
      'trail__step is-c',
      'trail__step is-r',
      'trail__step is-c',
      'trail__step is-l',
      'trail__step is-c',
    ]);
  });

  it.each([
    [0, 'done', ', đã hoàn thành', 'Đã xong'],
    [1, 'current', ', đang học', 'Đang học · 40%'],
    [2, 'available', ', có thể học', 'Có thể học'],
    [3, 'locked', ', đã khoá', 'Chưa mở'],
  ] as const)('marks node %i as %s', (index, state, srText, label) => {
    const { container } = renderTrail();
    const li = items(container)[index] as Element;
    const el = node(li) as HTMLElement;
    expect(el).toHaveClass('trail__node', `is-${state}`);
    expect(el.querySelector('.trail__sr')).toHaveTextContent(srText);
    expect(el.querySelector('.trail__sr')).toHaveClass('sr-only');
    const visible = el.querySelector('.trail__label');
    expect(visible).toHaveTextContent(label);
    expect(visible).toHaveAttribute('aria-hidden', 'true');
    if (state === 'current') {
      expect(el).toHaveAttribute('aria-current', 'step');
    } else {
      expect(el).not.toHaveAttribute('aria-current');
    }
  });

  it('shows a check on done and a lock on locked nodes', () => {
    const { container } = renderTrail();
    const icon = (index: number) =>
      node(items(container)[index] as Element)
        ?.querySelector('.trail__badge use')
        ?.getAttribute('href');
    expect(icon(0)).toBe('#i-check');
    expect(icon(3)).toBe('#i-lock');
    expect(icon(1)).toBeUndefined();
  });

  it('keeps locked lessons as aria-disabled buttons that toast', () => {
    renderTrail();
    const locked = screen.getByRole('button', { name: /Bài học 4/ });
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked).not.toHaveAttribute('disabled');
    expect(screen.queryByRole('link', { name: /Bài học 4/ })).toBeNull();
    fireEvent.click(locked);
    expect(
      within(screen.getByRole('status')).getByText(
        'Hoàn thành bài trước để mở khoá.',
      ),
    ).toBeInTheDocument();
  });

  it('links open lessons to their href', () => {
    renderTrail();
    expect(screen.getByRole('link', { name: /Chào hỏi/ })).toHaveAttribute(
      'href',
      '/learn/lessons/10',
    );
  });

  it('draws the progress ring for current and started lessons, clamped 0–100', () => {
    const { container } = renderTrail([
      step(1, 'current', 140),
      step(2, 'available', -5),
      step(3, 'available', 37.6),
      step(4, 'done', 100),
    ]);
    const arc = (index: number) =>
      node(items(container)[index] as Element)?.querySelector('.trail__arc') ??
      null;
    expect(arc(0)).toHaveAttribute('pathLength', '100');
    expect(arc(0)).toHaveAttribute('stroke-dasharray', '100 100');
    expect(arc(1)).toBeNull();
    expect(arc(2)).toHaveAttribute('stroke-dasharray', '38 100');
    expect(arc(3)).toBeNull();
    expect(
      node(items(container)[0] as Element)?.querySelector('.trail__ring'),
    ).toHaveAttribute('aria-hidden', 'true');
  });

  it('hides the connectors and draws one between each pair', () => {
    const { container } = renderTrail();
    const links = Array.from(container.querySelectorAll('.trail__link'));
    expect(links).toHaveLength(LESSONS.length - 1);
    for (const link of links) {
      expect(link).toHaveAttribute('aria-hidden', 'true');
      expect(link).toHaveAttribute('focusable', 'false');
    }
    expect(items(container).at(-1)?.querySelector('.trail__link')).toBeNull();
    // c→r lives on the right half, r→c too; c→l and l→c on the left half.
    expect(links.map((link) => link.getAttribute('class'))).toEqual([
      'trail__link is-r to-current',
      'trail__link is-r',
      'trail__link is-l',
      'trail__link is-l',
    ]);
  });

  it('takes the open-lesson label from the screen', () => {
    const { container } = renderTrail(LESSONS, 'Đã mở');
    expect(
      node(items(container)[2] as Element)?.querySelector('.trail__label'),
    ).toHaveTextContent('Đã mở');
  });

  it('uses no inline style', () => {
    const { container } = renderTrail();
    expect(container.querySelector('[style]')).toBeNull();
  });
});

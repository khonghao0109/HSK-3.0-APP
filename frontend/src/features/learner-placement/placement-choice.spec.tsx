import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { PlacementChoice } from './placement-choice';

const goal = {
  learningPurpose: 'communication' as const,
  targetBand: 3,
  dailyMinutes: 15,
  reminderEnabled: true,
  reminderTime: '19:00',
};

function summaryValue(term: string): string {
  const dt = screen.getByText(term, { selector: 'dt' });
  return dt.nextElementSibling?.textContent ?? '';
}

describe('PlacementChoice (onboarding 4/5 and 5/5)', () => {
  it('shows the two entries of the mockup, placement preselected', () => {
    render(<PlacementChoice goal={goal} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Bạn muốn bắt đầu thế nào?',
    );
    const group = screen.getByRole('radiogroup', {
      name: 'Chọn cách bắt đầu học',
    });
    const [placement, plan] = within(group).getAllByRole('radio');
    expect(placement).toHaveAttribute('aria-checked', 'true');
    expect(placement).toHaveTextContent('Làm bài xếp trình độ');
    expect(placement).toHaveTextContent('~15 phút · tối đa 20 câu');
    expect(plan).toHaveAttribute('aria-checked', 'false');
    expect(plan).toHaveTextContent('Lộ trình HSK 3');
    expect(document.body.textContent).not.toMatch(/HSK 1|500 từ/);
    expect(summaryValue('Mục tiêu')).toBe('Giao tiếp');
    expect(summaryValue('Trình độ mục tiêu')).toBe('HSK 3');
    expect(summaryValue('Mỗi ngày')).toBe('15 phút');
    expect(summaryValue('Giờ học')).toBe('19:00');
    expect(summaryValue('Cách bắt đầu')).toBe('Làm bài xếp trình độ');
    for (const link of screen.getAllByRole('link', { name: 'Quay lại' })) {
      expect(link).toHaveAttribute(
        'href',
        '/onboarding/plan?purpose=communication&band=3',
      );
    }
  });

  it('marks the current step of both navs, also after the confirmation opens', async () => {
    const user = userEvent.setup();
    const { container } = render(<PlacementChoice goal={goal} />);
    const current = () =>
      [...container.querySelectorAll('[aria-current="step"]')].map(
        (item) => item.textContent,
      );
    expect(current()).toEqual(['4/5', '4/5Bước 4 trên 5']);
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(current()).toEqual(['5/5', '5/5Bước 5 trên 5']);
  });

  it('lets the learner skip: "Làm sau" and the plan card go to /learn without any request', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<PlacementChoice goal={goal} />);
    expect(screen.getByRole('link', { name: 'Làm sau' })).toHaveAttribute(
      'href',
      '/learn',
    );
    const placement = screen.getByRole('radio', {
      name: /Làm bài xếp trình độ/,
    });
    placement.focus();
    await user.keyboard('{ArrowDown}');
    const plan = screen.getByRole('radio', { name: /Lộ trình HSK 3/ });
    expect(plan).toHaveFocus();
    expect(plan).toHaveAttribute('aria-checked', 'true');
    expect(summaryValue('Cách bắt đầu')).toBe('Lộ trình HSK 3');
    expect(
      screen.getByRole('link', { name: 'Bắt đầu học HSK 3' }),
    ).toHaveAttribute('href', '/learn');
    expect(screen.queryByRole('button', { name: 'Tiếp tục' })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('confirms before the test and can go back', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(<PlacementChoice goal={goal} />);
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('Sẵn sàng bắt đầu!');
    expect(heading).toHaveFocus();
    expect(
      screen.getByText('Làm bài xếp trình độ (~15 phút, tối đa 20 câu)'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Bài kiểm tra không tính điểm đạt\/chưa đạt/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Làm bài ngay' })).toHaveAttribute(
      'href',
      '/onboarding/placement/test',
    );
    expect(
      screen.getByRole('link', {
        name: 'Học lộ trình HSK 3 thay vì làm bài',
      }),
    ).toHaveAttribute('href', '/learn');
    expect(
      screen.getByText(/làm bài xếp trình độ sau trong Hồ sơ/),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('HSK 1');

    const [back] = screen.getAllByRole('button', { name: 'Quay lại' });
    if (!back) throw new Error('no back button');
    await user.click(back);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
      'Bạn muốn bắt đầu thế nào?',
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('follows the goal level on every Q382 string', async () => {
    const user = userEvent.setup();
    render(<PlacementChoice goal={{ ...goal, targetBand: 5 }} />);
    await user.click(screen.getByRole('radio', { name: /Lộ trình HSK 5/ }));
    expect(summaryValue('Trình độ mục tiêu')).toBe('HSK 5');
    expect(summaryValue('Cách bắt đầu')).toBe('Lộ trình HSK 5');
    expect(
      screen.getByRole('link', { name: 'Bắt đầu học HSK 5' }),
    ).toHaveAttribute('href', '/learn');
    await user.click(
      screen.getByRole('radio', { name: /Làm bài xếp trình độ/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(screen.getByText(/học theo lộ trình HSK/)).toHaveTextContent(
      'học theo lộ trình HSK 5 ngay',
    );
    expect(
      screen.getByRole('link', { name: 'Học lộ trình HSK 5 thay vì làm bài' }),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('HSK 3');
  });
});

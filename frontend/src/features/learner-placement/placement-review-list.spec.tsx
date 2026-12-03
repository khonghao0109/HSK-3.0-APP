import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { PlacementReview } from './placement-result-model';
import { PlacementReviewList } from './placement-review-list';

const review: PlacementReview = {
  id: 7,
  items: [
    {
      index: 1,
      type: 'mcq',
      skill: 'reading',
      content: '他在哪儿？',
      answers: {
        options: [
          { id: 'a', text: '学校' },
          { id: 'b', text: '商店' },
        ],
      },
      image: { mediaId: 12, kind: 'image' },
      learnerAnswer: { choice: 'b' },
      correctAnswer: { optionId: 'a' },
      isCorrect: false,
      explanation: 'Vì câu hỏi nhắc tới trường học.',
    },
    {
      index: 2,
      type: 'true_false',
      skill: 'reading',
      content: '天气很好。',
      answers: {},
      image: null,
      learnerAnswer: { value: true },
      correctAnswer: { value: true },
      isCorrect: true,
      explanation: null,
    },
    {
      index: 3,
      type: 'fill_blank',
      skill: 'writing',
      content: '我___茶。',
      answers: {},
      image: null,
      learnerAnswer: { text: '吃' },
      correctAnswer: { acceptedTexts: ['喝', '饮'] },
      isCorrect: false,
      explanation: null,
    },
    {
      index: 4,
      type: 'arrange_sentence',
      skill: 'writing',
      content: '排列句子',
      answers: {
        tokens: [
          { id: 't1', text: '我' },
          { id: 't2', text: '好' },
        ],
      },
      image: null,
      learnerAnswer: { order: ['t2', 't1'] },
      correctAnswer: { tokenIds: ['t1', 't2'] },
      isCorrect: false,
      explanation: null,
    },
  ],
};

function item(n: number) {
  const heading = screen.getByRole('heading', {
    level: 2,
    name: new RegExp(`^Câu ${String(n)} `),
  });
  const found = heading.closest('li');
  if (!found) throw new Error(`no item ${String(n)}`);
  return within(found);
}

function answer(n: number, term: string): string | null | undefined {
  return item(n).getByText(term, { selector: 'dt' }).nextElementSibling
    ?.textContent;
}

describe('PlacementReviewList (Q378)', () => {
  it('shows each question with both answers, the verdict in words and the explanation', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        success: true,
        data: { src: '/api/learner/media/12/content?x' },
      }),
    );
    render(<PlacementReviewList review={review} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Xem lại từng câu',
    );
    expect(screen.getByText('Bạn trả lời đúng 1/4 câu.')).toBeInTheDocument();
    const items = screen
      .getByRole('list', { name: 'Các câu đã làm' })
      .querySelectorAll(':scope > li');
    expect(items).toHaveLength(4);

    // The question itself, not only its answers.
    for (const [index, entry] of review.items.entries()) {
      expect(items[index]).toHaveTextContent(entry.content);
    }
    const [yes, no] = item(2)
      .getByRole('list', { name: 'Các phương án' })
      .querySelectorAll('li');
    expect(yes).toHaveTextContent('Bạn chọn');
    expect(yes).toHaveTextContent('Đáp án đúng');
    expect(no).not.toHaveTextContent(/Bạn chọn|Đáp án đúng/);
    expect(item(1).getByText('Sai')).toBeInTheDocument();
    expect(
      item(2).getByText('Đúng', { selector: '.prv-verdict span' }),
    ).toBeInTheDocument();
    const [school, shop] = item(1)
      .getByRole('list', { name: 'Các phương án' })
      .querySelectorAll('li');
    expect(school).toHaveTextContent('学校');
    expect(school).toHaveTextContent('Đáp án đúng');
    expect(school).not.toHaveTextContent('Bạn chọn');
    expect(shop).toHaveTextContent('Bạn chọn');
    expect(shop).not.toHaveTextContent('Đáp án đúng');
    expect(
      item(1).getByText('Vì câu hỏi nhắc tới trường học.', { exact: false }),
    ).toBeInTheDocument();
    expect(item(2).queryByText(/Giải thích/)).toBeNull();
  });

  it('writes out the answers of fill blank and arrange questions', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));
    render(<PlacementReviewList review={review} />);
    expect(answer(3, 'Bạn trả lời')).toBe('吃');
    expect(answer(3, 'Đáp án đúng')).toBe('喝 hoặc 饮');
    expect(answer(4, 'Bạn trả lời')).toBe('好我');
    expect(answer(4, 'Đáp án đúng')).toBe('我好');
  });

  it('says so when a stored answer cannot be read', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));
    render(
      <PlacementReviewList
        review={{
          id: 7,
          items: [{ ...review.items[2]!, learnerAnswer: null }],
        }}
      />,
    );
    expect(answer(3, 'Bạn trả lời')).toBe('Không đọc được đáp án.');
  });

  it('asks the media BFF for the picture of a question', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      Response.json({
        success: true,
        data: { src: '/api/learner/media/12/content?expires=1&signature=a' },
      }),
    );
    render(<PlacementReviewList review={review} />);
    const picture = await screen.findByRole('img', {
      name: 'Hình minh hoạ câu 1',
    });
    expect(picture).toHaveAttribute(
      'src',
      '/api/learner/media/12/content?expires=1&signature=a',
    );
    expect(String(fetchSpy.mock.calls[0]?.[0])).toBe(
      '/api/learner/media/12/access',
    );
  });

  it('links back to the result', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({}));
    render(<PlacementReviewList review={review} />);
    for (const link of screen.getAllByRole('link', {
      name: 'Quay lại kết quả',
    })) {
      expect(link).toHaveAttribute('href', '/onboarding/placement/result');
    }
  });
});

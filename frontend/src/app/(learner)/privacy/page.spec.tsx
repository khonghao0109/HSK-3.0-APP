import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AI_CHAT } from '@/features/learner-ai/ai-values';
import { PRIVACY_AI_NOTES } from '@/features/privacy/privacy-feature-notes';

import PrivacyPage from './page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}));

const LEAD =
  'Chính sách bảo mật đầy đủ đang được hoàn thiện. Dưới đây là cách một số tính năng xử lý dữ liệu của bạn.';

describe('/privacy (M7.4d4, Q442-Q445)', () => {
  it('pins the approved sentences of the AI section', () => {
    expect(PRIVACY_AI_NOTES.title).toBe('Trợ lý AI');
    expect(PRIVACY_AI_NOTES.items).toHaveLength(12);
    expect(PRIVACY_AI_NOTES.items[5]).toBe(AI_CHAT.note);
    expect(PRIVACY_AI_NOTES.items[6]).toBe(
      'Google có thể dùng nội dung này để cải thiện sản phẩm và giữ nó ít nhất 55 ngày để phát hiện lạm dụng; dữ liệu có thể được xử lý ở ngoài Việt Nam.',
    );
    expect(PRIVACY_AI_NOTES.items[8]).toBe(
      'Bạn xoá được từng cuộc trò chuyện trong danh sách, hoặc xoá toàn bộ ở Hồ sơ, mục "Xoá lịch sử chat AI"; mục ở Hồ sơ vẫn dùng được khi trợ lý đã bị tắt. Khi bạn xoá, Hán Lộ xoá ngay khỏi dữ liệu đang dùng và không khôi phục lại được; bản đã gửi tới Google không xoá được từ Hán Lộ.',
    );
  });

  it('shows the lead and the AI section on the narrow and the wide tree, for everyone (Q444)', () => {
    const { container } = render(<PrivacyPage />);
    expect(container).not.toHaveTextContent('Nội dung đang được cập nhật.');
    expect(screen.getAllByText(LEAD)).toHaveLength(2);
    const sections = screen
      .getAllByRole('heading', {
        level: 2,
        name: 'Các tính năng xử lý dữ liệu',
      })
      .map((heading) => heading.closest('section'));
    expect(
      sections.map((section) => !!section?.closest('.legal__doc')),
    ).toEqual([false, true]);
    expect(sections[0]).toHaveClass('m-only');
    expect(sections[1]).not.toHaveClass('m-only');
    for (const section of sections) {
      if (!section) throw new Error('no section');
      expect(section).toHaveClass('legal-notes');
      expect(
        within(section).getByRole('heading', { level: 3, name: 'Trợ lý AI' }),
      ).toBeVisible();
      expect(
        within(section)
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual(PRIVACY_AI_NOTES.items);
    }
  });
});

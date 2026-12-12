import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AI_CHAT } from '@/features/learner-ai/ai-values';
import {
  PRIVACY_AI_NOTES,
  PRIVACY_CAMERA_NOTES,
} from '@/features/privacy/privacy-feature-notes';

import PrivacyPage from './page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}));

const LEAD =
  'Chính sách bảo mật đầy đủ đang được hoàn thiện. Dưới đây là cách một số tính năng xử lý dữ liệu của bạn.';

// Q446, word for word (PO 11/12/2026); sentence 1 is Q441; sentence 7 is Q466 (M7.5a).
const CAMERA = [
  'Hán Lộ dùng camera để chụp chữ Hán rồi nhận chữ ngay trên máy. Ảnh không được gửi đi.',
  'Bạn cũng có thể chọn một ảnh có sẵn bằng trình chọn ảnh của máy; app không xin quyền vào thư viện ảnh và chỉ đọc đúng ảnh bạn chọn.',
  'Ảnh chỉ nằm tạm trên máy trong lúc nhận chữ rồi bị xoá ngay; ảnh không được lưu vào thư viện ảnh và không được gửi đi. Chỉ chữ bạn chọn rồi bấm "Tra cứu từ điển" mới được gửi tới từ điển của Hán Lộ, như khi bạn gõ tìm.',
  'Trên Android, việc nhận chữ dùng Google ML Kit chạy trên máy. ML Kit gửi cho Google số liệu kỹ thuật (loại máy, phiên bản app, hiệu năng, mã lỗi) kèm một mã theo lượt cài app; không gửi ảnh hay chữ nhận được.',
  'Trên iPhone, việc nhận chữ dùng Apple Vision có sẵn trong máy.',
  'Trên Android, khi máy còn cho hỏi quyền camera, app giải thích bằng tiếng Việt trước khi hệ thống xin quyền; trên iPhone, hộp xin quyền của hệ thống hiện câu ở trên. Bạn tắt quyền camera trong cài đặt của máy bất cứ lúc nào.',
  'Nét bạn viết chỉ được dùng trên máy để nhận chữ, không được lưu hay gửi đi.',
];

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

  it('pins the camera sentences: the six of Q446 (M7.5b B2) and the handwriting one of Q466 (M7.5a)', () => {
    expect(PRIVACY_CAMERA_NOTES.title).toBe('Tra từ bằng camera');
    expect(PRIVACY_CAMERA_NOTES.items).toEqual(CAMERA);
  });

  it('says in sentence 1 what the iPhone camera dialog says (Q441, the expo-camera plugin of mobile/app.json)', () => {
    const app = JSON.parse(
      readFileSync(resolve(process.cwd(), '../mobile/app.json'), 'utf8'),
    ) as { expo: { plugins: unknown[] } };
    const camera = app.expo.plugins.find(
      (plugin): plugin is [string, { cameraPermission: string }] =>
        Array.isArray(plugin) && plugin[0] === 'expo-camera',
    );
    expect(PRIVACY_CAMERA_NOTES.items[0]).toBe(camera?.[1].cameraPermission);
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
        within(section)
          .getAllByRole('heading', { level: 3 })
          .map((heading) => heading.textContent),
      ).toEqual(['Trợ lý AI', 'Tra từ bằng camera', 'Nhắc học']);
      expect(
        within(section)
          .getAllByRole('list')
          .map((list) =>
            within(list)
              .getAllByRole('listitem')
              .map((item) => item.textContent),
          ),
      ).toEqual([
        PRIVACY_AI_NOTES.items,
        CAMERA,
        // Q487 (M7.3)
        [
          'Nhắc học được đặt lịch ngay trên máy bạn; Hán Lộ không gửi mã thiết bị lên máy chủ.',
        ],
      ]);
    }
  });
});

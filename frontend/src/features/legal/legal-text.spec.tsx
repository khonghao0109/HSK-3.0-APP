import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import PrivacyPage from '@/app/(learner)/privacy/page';
import TermsPage from '@/app/(learner)/terms/page';
import { AI_CHAT } from '@/features/learner-ai/ai-values';

import { parseLegalMarkdown } from './legal-markdown';
import { LEGAL_TEXT } from './legal-text.generated';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}));

const root = resolve(process.cwd(), '..');
const sha256 = (bytes: Buffer | string) =>
  createHash('sha256').update(bytes).digest('hex');
const DOCUMENTS = [
  { type: 'terms', title: 'Điều khoản sử dụng', Page: TermsPage },
  { type: 'privacy', title: 'Chính sách bảo mật', Page: PrivacyPage },
] as const;

/** The source without its markup: what a reader must be able to see. */
const plain = (markdown: string) =>
  markdown
    .replace(/^\|( --- \|)+$/gm, '')
    .replace(/^(#{1,3} |- )/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|\|/g, '')
    .replace(/\s+/g, '');

describe.each(DOCUMENTS)('/$type (M2.1f)', ({ type, title, Page }) => {
  const file = readFileSync(resolve(root, `docs/legal/${type}-v1.0.md`));

  it('carries the exact bytes that legal:register-version hashes', () => {
    expect(sha256(LEGAL_TEXT[type])).toBe(sha256(file));
  });

  it('shows every character of that text, once, with one main and one h1', () => {
    const { container } = render(<Page />);
    const document = container.querySelector('.legal__text');
    expect(document?.textContent?.replace(/\s+/g, '')).toBe(
      plain(file.toString('utf8')),
    );
    expect(container.querySelectorAll('main')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
    expect(container).not.toHaveTextContent('đang được cập nhật');
    expect(container).not.toHaveTextContent('đang được hoàn thiện');
  });

  it('is the version written for the thesis and names no decision or module code', () => {
    const text = file.toString('utf8');
    expect(text).toContain('**Phiên bản 1.0');
    expect(text).toContain('**Bản dùng cho đồ án.**');
    expect(text).not.toMatch(/\b[QM]\d|CẦN LEGAL|CẦN PO\/LEGAL/);
  });

  it('marks the current document in the list of documents', () => {
    render(<Page />);
    const toc = screen.getByRole('navigation', { name: 'Tài liệu pháp lý' });
    expect(within(toc).getByRole('link', { name: title })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

describe('approved feature sentences kept in the privacy text', () => {
  const lists = parseLegalMarkdown(LEGAL_TEXT.privacy);
  const items = (heading: string) => {
    const index = lists.findIndex(
      (block) => block.kind === 'heading' && block.text === heading,
    );
    const list = lists[index + 1];
    if (list?.kind !== 'list') throw new Error(`no list under ${heading}`);
    return list.items.map((item) => item.map((part) => part.text).join(''));
  };

  it('"Trợ lý AI": 12 sentences, the sixth is the chat note (Q404), Q442 and Q443 unchanged', () => {
    const ai = items('Trợ lý AI');
    expect(ai).toHaveLength(12);
    expect(ai[5]).toBe(AI_CHAT.note);
    expect(ai[6]).toBe(
      'Google có thể dùng nội dung này để cải thiện sản phẩm và giữ nó ít nhất 55 ngày để phát hiện lạm dụng; dữ liệu có thể được xử lý ở ngoài Việt Nam.',
    );
    expect(ai[8]).toContain('bản đã gửi tới Google không xoá được từ Hán Lộ.');
  });

  it('"Nhắc học": the sentence of Q487 word for word, and the M7.3 numbers', () => {
    const reminder = items('Nhắc học').join('\n');
    expect(reminder).toContain(
      'Nhắc học được đặt lịch ngay trên máy bạn; Hán Lộ không gửi mã thiết bị lên máy chủ.',
    );
    // REMINDER_DAYS (mobile) and APP_REMINDER_DAYS (backend).
    expect(reminder).toContain('9 ngày tới');
    expect(reminder).toContain('Trong 8 ngày kể từ mốc đó');
    // ReminderSync (mobile): on start, then on return once an hour; opt-out link 30 days (M5.8).
    expect(reminder).toContain(
      'lúc bạn quay lại ứng dụng đang chạy sẵn nếu lần đồng bộ trước đã quá một giờ',
    );
    expect(reminder).toContain('link dùng được trong 30 ngày');
  });

  it('"Tra từ bằng camera": 7 sentences (Q446, Q466), the first is the iPhone dialog (Q441)', () => {
    const camera = items('Tra từ bằng camera');
    const app = JSON.parse(
      readFileSync(resolve(root, 'mobile/app.json'), 'utf8'),
    ) as { expo: { plugins: unknown[] } };
    const plugin = app.expo.plugins.find(
      (entry): entry is [string, { cameraPermission: string }] =>
        Array.isArray(entry) && entry[0] === 'expo-camera',
    );
    expect(camera).toHaveLength(7);
    expect(camera[0]).toBe(plugin?.[1].cameraPermission);
    expect(camera[6]).toBe(
      'Khi có mạng, toạ độ nét bạn viết được gửi tới Google để nhận chữ, không kèm tài khoản hay thông tin định danh, và không được lưu trên hệ thống Hán Lộ. Khi không có mạng, nét chỉ được dùng trên máy.',
    );
  });
});

describe('parseLegalMarkdown', () => {
  it('keeps plain brackets and reads bold and links', () => {
    expect(
      parseLegalMarkdown('Thay bằng [email], **ngay** [đây](/terms).'),
    ).toEqual([
      {
        kind: 'paragraph',
        content: [
          { text: 'Thay bằng [email], ' },
          { text: 'ngay', bold: true },
          { text: ' ' },
          { text: 'đây', href: '/terms' },
          { text: '.' },
        ],
      },
    ]);
  });

  it.each([
    '> trích dẫn',
    '1. một',
    '#### sâu',
    'dòng một\ndòng hai',
    '| a | b |\n| --- | --- |\n| c |',
    'dùng `mã`',
    '[xấu](javascript:alert)',
  ])('refuses what the pages cannot show: %s', (text) => {
    expect(() => parseLegalMarkdown(text)).toThrow(/legal text/);
  });
});

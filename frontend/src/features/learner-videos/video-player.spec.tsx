import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { VideoPlayer } from './video-player';
import type { LearnerVideoDetail } from './video-values';
import { resetYoutubeApiForTest } from './youtube-api';

const video: LearnerVideoDetail = {
  id: 7,
  title: 'Chào hỏi 你好',
  channel: 'Hán Lộ Daily',
  description: null,
  youtubeVideoId: 'dQw4w9WgXcQ',
  level: { id: 1, code: 'HSK1', name: 'HSK 1' },
  subtitleDurationMs: 8000,
  lineCount: 1,
  lines: [
    {
      startMs: 1000,
      endMs: 3000,
      hanzi: '你好',
      pinyin: 'nǐ hǎo',
      meaningVi: 'Xin chào',
    },
  ],
  words: [],
};

const apiScripts = () =>
  document.querySelectorAll('script[src="https://www.youtube.com/iframe_api"]');

afterEach(() => {
  resetYoutubeApiForTest();
  document.head.innerHTML = '';
});

describe('VideoPlayer facade', () => {
  it('has "Báo lỗi nội dung" with the video as its content (Q519)', () => {
    render(<VideoPlayer video={video} />);
    expect(
      screen.getAllByRole('button', { name: 'Báo lỗi nội dung' }),
    ).toHaveLength(1);
  });

  it('asks nothing of Google until "Phát video" is pressed (khảo sát §2.1)', async () => {
    const user = userEvent.setup();
    render(<VideoPlayer video={video} />);
    expect(
      screen.getByRole('group', { name: 'Khung phát video' }),
    ).toHaveTextContent('00:08');
    expect(apiScripts()).toHaveLength(0);
    expect(document.querySelector('iframe')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Phát video' }));
    expect(apiScripts()).toHaveLength(1);
  });

  it('offers "Mở trên YouTube" from the checked id when the script cannot load', async () => {
    const user = userEvent.setup();
    render(<VideoPlayer video={video} />);
    await user.click(screen.getByRole('button', { name: 'Phát video' }));
    apiScripts()[0]?.dispatchEvent(new Event('error'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Không tải được trình phát YouTube');
    const link = screen.getByRole('link', { name: 'Mở trên YouTube' });
    expect(link).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    );
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link).toHaveAttribute('target', '_blank');
  });
});

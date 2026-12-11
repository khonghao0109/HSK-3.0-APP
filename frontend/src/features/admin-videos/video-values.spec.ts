import { describe, expect, it } from 'vitest';

import { subtitleBadge, videoDuration, videoReviewBadge } from './video-values';

describe('video values', () => {
  it('formats the subtitle duration as mm:ss, h:mm:ss from one hour (Q424)', () => {
    expect(videoDuration(null)).toBe('—');
    expect(videoDuration(0)).toBe('00:00');
    expect(videoDuration(138_999)).toBe('02:18');
    expect(videoDuration(3_725_000)).toBe('1:02:05');
  });

  it('labels the subtitle column x/y with the mockup badges', () => {
    expect(subtitleBadge({ lineCount: 0, completeLineCount: 0 })).toEqual({
      text: '0/— dòng',
      label: 'Chưa có',
      tone: 'muted',
    });
    expect(subtitleBadge({ lineCount: 28, completeLineCount: 18 })).toEqual({
      text: '18/28 dòng',
      label: 'Đang tách',
      tone: 'draft',
    });
    expect(subtitleBadge({ lineCount: 24, completeLineCount: 24 })).toEqual({
      text: '24/24 dòng',
      label: 'Đã tách',
      tone: 'ok',
    });
  });

  it('shows the review state, and "Đã lưu trữ" for an archived video', () => {
    expect(
      videoReviewBadge({ status: 'published', reviewState: 'approved' }),
    ).toEqual({ label: 'Đã duyệt', tone: 'ok' });
    expect(
      videoReviewBadge({ status: 'draft', reviewState: 'pending' }),
    ).toEqual({ label: 'Chờ duyệt', tone: 'draft' });
    expect(videoReviewBadge({ status: 'draft', reviewState: 'draft' })).toEqual(
      { label: 'Bản nháp', tone: 'draft' },
    );
    expect(
      videoReviewBadge({ status: 'draft', reviewState: 'rejected' }),
    ).toEqual({ label: 'Từ chối', tone: 'danger' });
    expect(
      videoReviewBadge({ status: 'archived', reviewState: 'approved' }),
    ).toEqual({ label: 'Đã lưu trữ', tone: 'muted' });
  });
});

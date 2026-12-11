import type { AdminBadgeTone } from '@/features/admin-shell/admin-labels';

/**
 * Plain values for the admin video screens (M3.8a Pha B): no Zod, so client
 * components may import them (frontend/AGENTS.md, client-bundle-guard).
 */

export const VIDEO_STATUSES = ['draft', 'published', 'archived'] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

/** Backend `reviewState`: latest revision and its latest review (A.8d). */
export const VIDEO_REVIEW_STATES = [
  'draft',
  'pending',
  'approved',
  'changes_requested',
  'rejected',
] as const;
export type VideoReviewState = (typeof VIDEO_REVIEW_STATES)[number];

/** Labels of admin/videos.html; "Cần sửa", "Từ chối" as in the CMS review labels. */
export const VIDEO_REVIEW_STATE_LABEL: Record<VideoReviewState, string> = {
  draft: 'Bản nháp',
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  changes_requested: 'Cần sửa',
  rejected: 'Từ chối',
};

/** The "Trạng thái duyệt" badge: an archived video shows "Đã lưu trữ" (mockup). */
export function videoReviewBadge(video: {
  status: VideoStatus;
  reviewState: VideoReviewState;
}): { label: string; tone: AdminBadgeTone } {
  if (video.status === 'archived')
    return { label: 'Đã lưu trữ', tone: 'muted' };
  const tone: AdminBadgeTone =
    video.reviewState === 'approved'
      ? 'ok'
      : video.reviewState === 'rejected'
        ? 'danger'
        : 'draft';
  return { label: VIDEO_REVIEW_STATE_LABEL[video.reviewState], tone };
}

/** "Phụ đề (đã tách)": y = 0 "Chưa có", x < y "Đang tách", x = y "Đã tách" (A.8d). */
export function subtitleBadge(video: {
  lineCount: number;
  completeLineCount: number;
}): { text: string; label: string; tone: AdminBadgeTone } {
  if (video.lineCount === 0)
    return { text: '0/— dòng', label: 'Chưa có', tone: 'muted' };
  const text = `${video.completeLineCount}/${video.lineCount} dòng`;
  return video.completeLineCount < video.lineCount
    ? { text, label: 'Đang tách', tone: 'draft' }
    : { text, label: 'Đã tách', tone: 'ok' };
}

/** Subtitle duration (Q424) as mm:ss, or h:mm:ss from one hour; "—" without lines. */
export function videoDuration(ms: number | null): string {
  if (ms === null) return '—';
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${String(minutes).padStart(2, '0')}:${seconds}`;
}

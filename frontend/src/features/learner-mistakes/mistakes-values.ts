import type { components } from '@/lib/api/backend-generated-types';
import { reviewCellHref } from '@/features/learner-exam/exam-review-model';
import { levelLabel } from '@/features/learner-home/level-label';

// Zod-free: the list and session islands are client components (AGENTS.md).

export type MistakeItem = components['schemas']['MistakeItemDto'];
export type MistakeSummary = components['schemas']['MistakeSummaryDto'];
export type MistakeStatus = 'open' | 'fixed';
export type MistakeFilter =
  | { kind: 'all' }
  | { kind: 'lesson'; lessonId: number }
  | { kind: 'level'; levelCode: string };

export const MISTAKES_PAGE_SIZE = 20;
/** Mockup "Câu 1 trên 10": one session reviews at most ten exercises. */
export const SESSION_MAX = 10;
export const MISTAKES_HREF = '/learn/review/mistakes';
const SESSION_HREF = `${MISTAKES_HREF}/session`;

/** A.7d `levelCode` values. */
export const LEVEL_CODE = /^HSK(?:[1-6]|7_9)$/u;
const ID = /^[1-9]\d{0,9}$/u;

export const MISTAKES_TEXT = {
  title: 'Sổ lỗi',
  lead: 'Các câu bạn làm sai trong bài luyện tập và thi thử được gom về đây để ôn lại.',
  count: (n: number) => `${String(n)} câu sai`,
  fixedCount: (n: number) => `${String(n)} câu đã sửa`,
  countUnit: 'câu sai',
  fixedUnit: 'câu đã sửa',
  start: 'Ôn lại câu sai',
  listTitle: 'Câu sai đã ghi',
  chipsLabel: 'Lọc câu sai theo bài hoặc cấp',
  statusLabel: 'Lọc câu sai theo trạng thái',
  all: 'Tất cả',
  fixed: 'Đã sửa',
  sortNote: 'Câu sai được xếp theo số lần sai và ngày sai gần nhất.',
  wrongTimes: (n: number) => `Sai ${String(n)} lần`,
  more: 'Xem thêm',
  emptyTitle: 'Chưa có câu sai nào',
  emptyText:
    'Các câu bạn làm sai trong bài luyện tập và thi thử sẽ được gom về đây để ôn lại.',
  emptyCta: 'Về Ôn tập',
  filteredEmpty: 'Không có câu nào khớp bộ lọc này.',
  filteredCta: 'Xem tất cả',
  note: 'Sổ lỗi chỉ lưu câu trả lời sai, không lưu câu đã đúng.',
  loading: 'Đang tải sổ lỗi',
  back: 'Quay lại Ôn tập',
} as const;

export function filterKey(filter: MistakeFilter): string {
  if (filter.kind === 'lesson') return `lesson:${String(filter.lessonId)}`;
  if (filter.kind === 'level') return `level:${filter.levelCode}`;
  return 'all';
}

function filterParams(filter: MistakeFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (filter.kind === 'lesson') params.set('lessonId', String(filter.lessonId));
  if (filter.kind === 'level') params.set('levelCode', filter.levelCode);
  return params;
}

/** BFF query of `GET /api/learner/mistakes`. */
export function listQuery(
  filter: MistakeFilter,
  status: MistakeStatus,
  page: number,
): string {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(MISTAKES_PAGE_SIZE),
    status,
  });
  for (const [key, value] of filterParams(filter)) params.set(key, value);
  return params.toString();
}

export function summaryQuery(status: MistakeStatus, source?: 'lesson'): string {
  return new URLSearchParams(
    source ? { status, source } : { status },
  ).toString();
}

/**
 * G3: "Ôn lại câu sai" only when the chosen filter has a lesson mistake to
 * redo. `lessonOnly` is the summary read with `source=lesson`; exam mistakes
 * are review only (Q454).
 */
export function canReview(
  lessonOnly: MistakeSummary,
  filter: MistakeFilter,
): boolean {
  switch (filter.kind) {
    case 'all':
      return lessonOnly.total > 0;
    case 'lesson':
      return lessonOnly.lessons.some(
        (lesson) => lesson.id === filter.lessonId && lesson.count > 0,
      );
    case 'level':
      return lessonOnly.levels.some(
        (level) => level.levelCode === filter.levelCode && level.count > 0,
      );
  }
}

export type FilterChip = { key: string; label: string; filter: MistakeFilter };

export function filterChips(summary: MistakeSummary): FilterChip[] {
  const chips: FilterChip[] = [
    { key: 'all', label: MISTAKES_TEXT.all, filter: { kind: 'all' } },
  ];
  for (const lesson of summary.lessons) {
    const filter: MistakeFilter = { kind: 'lesson', lessonId: lesson.id };
    chips.push({
      key: filterKey(filter),
      label: `Bài ${String(lesson.orderIndex)} · ${lesson.title}`,
      filter,
    });
  }
  for (const level of summary.levels) {
    const filter: MistakeFilter = { kind: 'level', levelCode: level.levelCode };
    chips.push({
      key: filterKey(filter),
      label: levelLabel(level.levelCode),
      filter,
    });
  }
  return chips;
}

export function sessionHref(filter: MistakeFilter, start?: number): string {
  const params = filterParams(filter);
  if (start !== undefined) params.set('start', String(start));
  const query = params.toString();
  return query ? `${SESSION_HREF}?${query}` : SESSION_HREF;
}

/**
 * Open lesson rows start the session there; exam rows open the stored review
 * of that question (Q454: review only). A fixed lesson row has no target.
 */
export function mistakeHref(item: MistakeItem): string | null {
  if (item.source === 'exam') {
    const order = /^q([1-9]\d*)$/u.exec(item.ai.questionKey ?? '')?.[1];
    return order
      ? reviewCellHref(item.ai.attemptId, 'all', Number(order))
      : null;
  }
  return item.fixed ? null : sessionHref({ kind: 'all' }, item.id);
}

export function sourceLabel(item: MistakeItem): string {
  if (item.lesson) {
    return `Bài ${String(item.lesson.orderIndex)} · ${item.lesson.title}`;
  }
  return item.test?.title ?? '';
}

export function mistakeRowLabel(item: MistakeItem, date: string): string {
  const verb = item.source === 'exam' ? 'Xem lại câu sai' : 'Ôn câu sai';
  // The visible "Đã sửa" badge must be heard too (review 11/12).
  const fixed = item.fixed ? `, ${MISTAKES_TEXT.fixed}` : '';
  return `${verb}: ${item.preview} ${sourceLabel(item)}, ngày ${date}, sai ${String(item.wrongCount)} lần${fixed}`;
}

export function wrongBadgeTone(count: number): 'danger' | 'neutral' {
  return count > 1 ? 'danger' : 'neutral';
}

const DATE = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

/** `dd/mm/yyyy` in the browser's time zone. */
export function formatMistakeDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : DATE.format(date);
}

/** Open lesson items in list order, the `start` item first, at most ten. */
export function buildSessionQueue(
  items: readonly MistakeItem[],
  start: number | null,
): MistakeItem[] {
  const open = items.filter(
    (item) => item.source === 'lesson' && !item.fixed && item.lesson,
  );
  const first = open.find((item) => item.id === start);
  const ordered = first
    ? [first, ...open.filter((item) => item !== first)]
    : open;
  return ordered.slice(0, SESSION_MAX);
}

export type SessionParams = {
  start: number | null;
  lessonId: number | null;
  levelCode: string | null;
};

type Query = Record<string, string | string[] | undefined>;

function readId(value: string | string[] | undefined): number | null {
  if (typeof value !== 'string' || !ID.test(value)) return null;
  const id = Number(value);
  return id <= 2_147_483_647 ? id : null;
}

export function parseSessionParams(query: Query): SessionParams {
  const level = query.levelCode;
  return {
    start: readId(query.start),
    lessonId: readId(query.lessonId),
    levelCode:
      typeof level === 'string' && LEVEL_CODE.test(level) ? level : null,
  };
}

/**
 * Kicker type label. Trắc nghiệm / Nghe hiểu as the lesson player's kicker,
 * Điền từ as the mockup, the other two as the exercise type names.
 */
const TYPE_LABELS: Record<string, string> = {
  mcq: 'Trắc nghiệm',
  listening_choice: 'Nghe hiểu',
  fill_blank: 'Điền từ',
  arrange_sentence: 'Sắp xếp câu',
  matching: 'Ghép cặp',
  dictation: 'Nghe chép',
};

export function exerciseTypeLabel(type: string): string | null {
  return TYPE_LABELS[type] ?? null;
}

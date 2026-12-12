/**
 * Sổ lỗi (M3.6, mobile Pha 5a): the decisions and copy of web learner-mistakes/mistakes-values.ts and
 * mistakes-session-model.ts, so both clients read and say the same (Q453–Q456).
 */
import type { components } from '../api/backend-generated-types';
import { levelLabel } from '../learn/format';

export type MistakeItem = components['schemas']['MistakeItemDto'];
export type MistakeSummary = components['schemas']['MistakeSummaryDto'];
export type MistakeStatus = 'open' | 'fixed';
export type MistakeFilter = { kind: 'all' } | { kind: 'lesson'; lessonId: number } | { kind: 'level'; levelCode: string };

export const MISTAKES_PAGE_SIZE = 20;
/** Mockup "Câu 1 trên 10": one session reviews at most ten exercises. */
export const SESSION_MAX = 10;
const SESSION_ROUTE = '/review/mistakes-session';
/** A.7d `levelCode` values. */
const LEVEL_CODE = /^HSK(?:[1-6]|7_9)$/u;
const ID = /^[1-9]\d{0,9}$/u;

export const MISTAKES_TEXT = {
  title: 'Sổ lỗi',
  count: (n: number) => `${n} câu sai`,
  fixedCount: (n: number) => `${n} câu đã sửa`,
  start: 'Ôn lại câu sai',
  chipsLabel: 'Lọc câu sai theo bài hoặc cấp',
  all: 'Tất cả',
  fixed: 'Đã sửa',
  wrongTimes: (n: number) => `Sai ${n} lần`,
  more: 'Xem thêm',
  emptyTitle: 'Chưa có câu sai nào',
  emptyText: 'Các câu bạn làm sai trong bài luyện tập và thi thử sẽ được gom về đây để ôn lại.',
  emptyCta: 'Về Ôn tập',
  filteredEmpty: 'Không có câu nào khớp bộ lọc này.',
  filteredCta: 'Xem tất cả',
  note: 'Sổ lỗi chỉ lưu câu trả lời sai, không lưu câu đã đúng.',
  back: 'Quay lại Ôn tập',
} as const;

export const SESSION_TEXT = {
  title: 'Ôn câu sai',
  exit: 'Thoát phiên ôn câu sai',
  progress: 'Tiến độ ôn câu sai',
  later: 'Câu này sẽ quay lại ở phiên ôn sau. Bạn chưa thể làm lại ngay trong phiên này.',
  back: 'Về sổ lỗi',
  next: 'Tiếp tục',
  skipped: 'Câu này hiện không ôn được nên được bỏ qua.',
  doneTitle: (n: number) => `Bạn đã ôn xong ${n} câu`,
  doneText: ({ right, wrong, skipped }: Tally) => `Đúng ${right} · Chưa đúng ${wrong}${skipped > 0 ? ` · Bỏ qua ${skipped}` : ''}`,
  empty: 'Không có câu sai nào để ôn.',
} as const;

export const filterKey = (filter: MistakeFilter) =>
  filter.kind === 'lesson' ? `lesson:${filter.lessonId}` : filter.kind === 'level' ? `level:${filter.levelCode}` : 'all';

const filterParams = (filter: MistakeFilter): Record<string, string> =>
  filter.kind === 'lesson' ? { lessonId: String(filter.lessonId) } : filter.kind === 'level' ? { levelCode: filter.levelCode } : {};

export const listPath = (filter: MistakeFilter, status: MistakeStatus, page: number) =>
  `/learning/mistakes?${new URLSearchParams({ page: String(page), limit: String(MISTAKES_PAGE_SIZE), status, ...filterParams(filter) }).toString()}`;

export const summaryPath = (status: MistakeStatus, source?: 'lesson') => `/learning/mistakes/summary?status=${status}${source ? `&source=${source}` : ''}`;

/** "Ôn lại câu sai" only when the chosen filter has a lesson mistake to redo (web canReview; exam ones are review only, Q454). */
export function canReview(lessonOnly: MistakeSummary, filter: MistakeFilter): boolean {
  if (filter.kind === 'all') return lessonOnly.total > 0;
  if (filter.kind === 'lesson') return lessonOnly.lessons.some((lesson) => lesson.id === filter.lessonId && lesson.count > 0);
  return lessonOnly.levels.some((level) => level.levelCode === filter.levelCode && level.count > 0);
}

export type FilterChip = { key: string; label: string; filter: MistakeFilter };

export function filterChips(summary: MistakeSummary): FilterChip[] {
  const filters: [string, MistakeFilter][] = [
    [MISTAKES_TEXT.all, { kind: 'all' }],
    ...summary.lessons.map((lesson): [string, MistakeFilter] => [`Bài ${lesson.orderIndex} · ${lesson.title}`, { kind: 'lesson', lessonId: lesson.id }]),
    ...summary.levels.map((level): [string, MistakeFilter] => [levelLabel(level.levelCode), { kind: 'level', levelCode: level.levelCode }]),
  ];
  return filters.map(([label, filter]) => ({ key: filterKey(filter), label, filter }));
}

export const sessionPath = (filter: MistakeFilter, start?: number) => ({
  pathname: SESSION_ROUTE,
  params: { ...filterParams(filter), ...(start === undefined ? {} : { start: String(start) }) },
});

/** Open lesson rows start the session there; exam rows open the review of that attempt (Q454: review only). */
export function mistakeTarget(item: MistakeItem): { kind: 'session'; start: number } | { kind: 'exam'; attemptId: number; questionKey: string } | null {
  if (item.source === 'exam') return item.ai.questionKey ? { kind: 'exam', attemptId: item.ai.attemptId, questionKey: item.ai.questionKey } : null;
  return item.fixed ? null : { kind: 'session', start: item.id };
}

export const sourceLabel = (item: MistakeItem) => (item.lesson ? `Bài ${item.lesson.orderIndex} · ${item.lesson.title}` : (item.test?.title ?? ''));

export const mistakeRowLabel = (item: MistakeItem, date: string) =>
  `${item.source === 'exam' ? 'Xem lại câu sai' : 'Ôn câu sai'}: ${item.preview} ${sourceLabel(item)}, ngày ${date}, sai ${item.wrongCount} lần${item.fixed ? `, ${MISTAKES_TEXT.fixed}` : ''}`;

/** Open lesson items in list order, the `start` item first, at most ten. */
export function buildSessionQueue(items: readonly MistakeItem[], start: number | null): MistakeItem[] {
  const open = items.filter((item) => item.source === 'lesson' && !item.fixed && item.lesson);
  const first = open.find((item) => item.id === start);
  return (first ? [first, ...open.filter((item) => item !== first)] : open).slice(0, SESSION_MAX);
}

export type SessionParams = { start: number | null; lessonId: number | null; levelCode: string | null };

const readId = (value: unknown) => (typeof value === 'string' && ID.test(value) && Number(value) <= 2_147_483_647 ? Number(value) : null);

export function parseSessionParams(query: Record<string, string | string[] | undefined>): SessionParams {
  const level = query.levelCode;
  return { start: readId(query.start), lessonId: readId(query.lessonId), levelCode: typeof level === 'string' && LEVEL_CODE.test(level) ? level : null };
}

export type Tally = { right: number; wrong: number; skipped: number };

/** `answers`: exercise id → whether its attempt in this session was right; every other item was skipped. */
export function sessionTally(total: number, answers: ReadonlyMap<number, boolean>): Tally {
  const right = [...answers.values()].filter(Boolean).length;
  return { right, wrong: answers.size - right, skipped: total - answers.size };
}

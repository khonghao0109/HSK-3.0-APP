// Zod-free values of the learner AI screens (client components import these).
// Strings: copy.md M7.4d2 Pha A, Q411, mobile `ai-model.ts` LIST/CHAT.

export const AI_TEXT = {
  title: 'Trợ lý AI',
  lead: 'Hỏi về từ vựng, ngữ pháp trong bài học.',
  list: 'Hội thoại của bạn',
  fresh: 'Cuộc trò chuyện mới',
  more: 'Xem thêm cuộc trò chuyện',
  emptyTitle: 'Chưa có cuộc trò chuyện nào',
  emptyText: 'Hỏi trợ lý về từ vựng, ngữ pháp hoặc cách dùng từ trong bài học.',
  gone: 'Cuộc trò chuyện này không còn nữa.',
  assistant: 'Trợ lý Hán Lộ',
  back: 'Quay lại danh sách hội thoại',
  log: 'Cuộc trò chuyện với trợ lý',
  older: 'Xem tin nhắn cũ hơn',
  sent: 'Đã gửi',
  outOfCurriculum: 'Ngoài giáo trình',
  incomplete: 'Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.',
  sources: 'Nguồn bài học',
  // The web learner's generic load error (`app/(learner)/error.tsx`).
  loadError:
    'Không thể kết nối hoặc máy chủ đang gặp sự cố. Vui lòng thử lại sau.',
  retry: 'Thử lại',
} as const;

const KINDS = ['assistant', 'roleplay', 'explain', 'coach'] as const;
export const KIND_LABELS: Partial<Record<Conversation['kind'], string>> = {
  roleplay: 'Nhập vai',
  coach: 'Nhận xét',
  explain: 'Hỏi AI',
};

export type Conversation = {
  id: number;
  kind: (typeof KINDS)[number];
  createdAt: string;
  title: string | null;
  preview: string | null;
};
/** A citation the screen shows: labelled; `href` null when no web page exists. */
export type Source = { label: string; href: string | null };
export type Message = {
  id: number;
  role: 'user' | 'model';
  text: string;
  sources: Source[];
  incomplete: boolean;
  outOfCurriculum: boolean;
  createdAt: string;
};
export type Page<T> = { items: T[]; nextCursor: number | null };

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : null;
const isId = (value: unknown): value is number =>
  Number.isInteger(value) && Number(value) > 0;
const isText = (value: unknown): value is string => typeof value === 'string';
const isKind = (value: unknown): value is Conversation['kind'] =>
  KINDS.some((kind) => kind === value);
const isTextOrNull = (value: unknown): value is string | null =>
  value === null || isText(value);

function readPage<T>(
  body: unknown,
  item: (value: Fields) => T | null,
): Page<T> | null {
  const root = fields(body);
  const data = root?.success === true ? fields(root.data) : null;
  if (!data || !Array.isArray(data.items)) return null;
  const { nextCursor } = data;
  if (nextCursor !== null && !isId(nextCursor)) return null;
  const items = data.items.flatMap((value) => {
    const row = fields(value);
    const read = row && item(row);
    return read ? [read] : [];
  });
  return items.length === data.items.length ? { items, nextCursor } : null;
}

export const readConversationsPage = (body: unknown) =>
  readPage<Conversation>(body, (v) =>
    isId(v.id) &&
    isKind(v.kind) &&
    isText(v.createdAt) &&
    isTextOrNull(v.title) &&
    isTextOrNull(v.preview)
      ? {
          id: v.id,
          kind: v.kind,
          createdAt: v.createdAt,
          title: v.title,
          preview: v.preview,
        }
      : null,
  );

/** Links come from ids only, never from the label; unknown types are dropped. */
function sourceOf(value: unknown): Source[] {
  const v = fields(value);
  if (!v || !isText(v.label) || !v.label.trim()) return [];
  if (v.type === 'word' && isId(v.wordId))
    return [{ label: v.label, href: `/learn/dictionary/${v.wordId}` }];
  if ((v.type === 'lesson' || v.type === 'topic') && isId(v.lessonId))
    return [{ label: v.label, href: `/learn/lessons/${v.lessonId}` }];
  return v.type === 'grammar' ? [{ label: v.label, href: null }] : [];
}

export const readMessagesPage = (body: unknown) =>
  readPage<Message>(body, (v) =>
    isId(v.id) &&
    (v.role === 'user' || v.role === 'model') &&
    isText(v.text) &&
    Array.isArray(v.citations) &&
    typeof v.incomplete === 'boolean' &&
    typeof v.outOfCurriculum === 'boolean' &&
    isText(v.createdAt)
      ? {
          id: v.id,
          role: v.role,
          text: v.text,
          sources: v.citations.flatMap(sourceOf),
          incomplete: v.incomplete,
          outOfCurriculum: v.outOfCurriculum,
          createdAt: v.createdAt,
        }
      : null,
  );

const VIETNAM = { timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23' } as const;
const clock = new Intl.DateTimeFormat('en-GB', {
  ...VIETNAM,
  hour: '2-digit',
  minute: '2-digit',
});
const day = new Intl.DateTimeFormat('en-GB', {
  ...VIETNAM,
  day: 'numeric',
  month: 'numeric',
  year: 'numeric',
});
const DAY_MS = 86_400_000;

function dayOf(date: Date) {
  const parts = day.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((entry) => entry.type === type)?.value);
  return {
    d: part('day'),
    m: part('month'),
    index: Math.floor(
      Date.UTC(part('year'), part('month') - 1, part('day')) / DAY_MS,
    ),
  };
}

export const timeOf = (iso: string) => clock.format(new Date(iso));

export type ConversationGroup = {
  label: string;
  rows: (Conversation & { when: string })[];
};

/** Mobile `conversationRows`: "Hôm nay", "7 ngày qua", "Trước đó", route order kept. */
export function conversationGroups(
  items: readonly Conversation[],
  now: Date,
): ConversationGroup[] {
  const today = dayOf(now).index;
  const groups: ConversationGroup[] = [];
  for (const conversation of items) {
    const made = dayOf(new Date(conversation.createdAt));
    const age = today - made.index;
    const label = age <= 0 ? 'Hôm nay' : age <= 7 ? '7 ngày qua' : 'Trước đó';
    const when =
      age <= 0
        ? timeOf(conversation.createdAt)
        : age === 1
          ? 'Hôm qua'
          : age <= 7
            ? `${age} ngày trước`
            : `${made.d}/${made.m}`;
    if (groups.at(-1)?.label !== label) groups.push({ label, rows: [] });
    groups.at(-1)?.rows.push({ ...conversation, when });
  }
  return groups;
}

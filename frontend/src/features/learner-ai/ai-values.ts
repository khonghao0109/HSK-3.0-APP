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
  first: 'Đặt câu hỏi đầu tiên',
  gone: 'Cuộc trò chuyện này không còn nữa.',
  assistant: 'Trợ lý Hán Lộ',
  back: 'Quay lại danh sách hội thoại',
  log: 'Cuộc trò chuyện với trợ lý',
  older: 'Xem tin nhắn cũ hơn',
  sent: 'Đã gửi',
  outOfCurriculum: 'Ngoài giáo trình',
  incomplete: 'Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.',
  sources: 'Nguồn bài học',
  retry: 'Thử lại',
  loadingList: 'Đang tải hội thoại',
  loadingChat: 'Đang tải tin nhắn',
  // Q437: under every finished answer; said in the chat's polite region.
  copy: 'Sao chép',
  copied: 'Đã sao chép',
  copyFailed: 'Không sao chép được',
  // Q560: a learner without AI access sees the entry, locked.
  beta: 'Đang thử nghiệm',
  lockedNote: 'Trợ lý AI đang thử nghiệm, chưa mở cho tài khoản của bạn.',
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
export type Rating = 'helpful' | 'unclear' | 'report';
const RATINGS: readonly Rating[] = ['helpful', 'unclear', 'report'];
export type Message = {
  id: number;
  role: 'user' | 'model';
  text: string;
  sources: Source[];
  incomplete: boolean;
  outOfCurriculum: boolean;
  createdAt: string;
  /** The learner's saved feedback (`feedbackRating`); null when none. */
  rating: Rating | null;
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
          rating: RATINGS.find((rating) => rating === v.feedbackRating) ?? null,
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

/** The `items` of a `citations` event, shown as the history shows them. */
export const sourcesOf = (items: unknown): Source[] =>
  Array.isArray(items) ? items.flatMap(sourceOf) : [];

export type NextAction = { label: string; href: string };

/** `done.nextActions` (Q399): only `review` targets, on a path fixed here; never a URL from the data. */
export const actionsOf = (items: unknown): NextAction[] =>
  Array.isArray(items)
    ? items.flatMap((value) => {
        const v = fields(value);
        return v &&
          isText(v.label) &&
          v.label.trim() &&
          fields(v.target)?.type === 'review'
          ? [{ label: v.label, href: '/learn/review' }]
          : [];
      })
    : [];

/** Mobile `hourOf`: the hour, with the date when it is not today. */
function hourOf(iso: string, now: Date): string {
  const then = dayOf(new Date(iso));
  return then.index === dayOf(now).index
    ? timeOf(iso)
    : `${timeOf(iso)} ${then.d}/${then.m}`;
}

export type ChatStatus = {
  remaining?: number;
  limit?: number;
  resetsAt?: string;
  pausedUntil?: string;
  tutorEnabled?: boolean;
};

/** `GET /api/learner/ai/status` body: what the chat shows; nothing when unreadable. */
export function readStatus(body: unknown): ChatStatus {
  const root = fields(body);
  const data = root?.success === true ? fields(root.data) : null;
  if (data?.available !== true) return {};
  const count = (v: unknown) =>
    Number.isInteger(v) && Number(v) >= 0 ? Number(v) : undefined;
  const text = (v: unknown) => (isText(v) ? v : undefined);
  return {
    remaining: count(data.remaining),
    limit: count(data.limit),
    resetsAt: text(data.resetsAt),
    pausedUntil: text(data.pausedUntil),
    tutorEnabled:
      typeof data.tutorEnabled === 'boolean' ? data.tutorEnabled : undefined,
  };
}

/** Window event (detail: the id) when a chat gets its id: the list reads page 1 again. */
export const AI_CREATED = 'hsk:ai-created';

/** Q390: the daily turns when the status gives no `limit`. */
export const DAILY_TURNS = 10;

// Chat strings: copy.md "Chuỗi dùng", mobile `ai-model.ts` CHAT.
export const AI_CHAT = {
  // "Hỏi AI" (Q388, Q406, Q408): mobile exam-review-model.ts:23, ai-model.ts:35, :66-69, :73.
  askAi: 'Hỏi AI',
  askAiAbout: (n: number) => `Hỏi AI về Câu ${n}`,
  asking: (n: number) => `Đang hỏi về Câu ${n} của bài thi.`,
  askingExercise: (n: number) => `Đang hỏi về Câu ${n} của bài luyện tập.`,
  suggestions: ['Vì sao câu này sai?', 'Giải thích đáp án đúng'],
  contextMissing: 'Không tìm thấy câu hỏi này. Hãy quay lại và thử lại.',
  contextRefused: 'Chưa thể hỏi về câu này.',
  backToQuestion: 'Quay lại',
  input: 'Câu hỏi cho trợ lý',
  placeholder: 'Hỏi thêm điều bạn thắc mắc…',
  send: 'Gửi',
  sendLabel: 'Gửi câu hỏi',
  typing: 'Trợ lý đang trả lời',
  note: 'Tài khoản thử. Đừng nhập thông tin cá nhân. Nội dung được gửi tới Google và có thể được người của Google đọc. AI có thể mắc lỗi.',
  empty: 'Hãy nhập câu hỏi trước khi gửi.',
  toList: 'Về danh sách hội thoại',
  home: 'Về Trang chủ',
  openProfile: 'Mở Hồ sơ',
  quotaTitle: 'Đã hết hạn mức hôm nay',
  offTitle: 'Trợ lý AI đang tạm tắt',
  off: 'Trợ lý AI đang tạm tắt để bảo trì.',
  fine: 'Khi AI tạm tắt hoặc hết hạn mức, các phần khác của app (học bài, tra từ, ôn tập) vẫn hoạt động bình thường.',
  busy: 'Trợ lý đang bận. Thử lại sau ít phút. Lượt của bạn không bị trừ.',
  limited: 'Bạn gửi quá nhanh. Thử lại sau một phút.',
  exam: 'Bạn đang có bài thi chưa nộp. Nộp bài rồi quay lại hỏi trợ lý nhé.',
  inProgress: 'Câu hỏi này đang được trả lời. Chờ một chút rồi thử lại.',
  reused:
    'Câu hỏi này đã được gửi trước đó nhưng không còn câu trả lời. Hãy gửi lại như một câu hỏi mới.',
  tutorOff: 'Giảng viên AI đang tắt. Bật lại ở Hồ sơ để nhận nhận xét.',
  // B3 start cards: mobile ai-model.ts:74-85.
  coach: 'Nhận xét',
  coachHint: 'Giảng viên AI nhận xét tiến độ học của bạn',
  coachMessage: 'Nhận xét tiến độ học của mình',
  roleplay: 'Nhập vai',
  roleplayHint: 'Luyện hội thoại theo tình huống bạn chọn',
  scenario: 'Tình huống muốn luyện',
  scenarioExample: 'Ví dụ: tập gọi món',
  scenarioEmpty: 'Hãy nhập tình huống trước khi bắt đầu.',
  start: 'Bắt đầu',
  cancel: 'Huỷ',
  failed: 'Chưa gửi được câu hỏi. Thử lại sau ít phút.',
  network: 'Không kết nối được. Kiểm tra mạng rồi thử lại.',
} as const;

// Mobile `ai-model.ts` CHAT (feedback, report) and LIST (delete one).
export const AI_FEEDBACK = {
  group: 'Bạn thấy câu trả lời thế nào?',
  ratings: { helpful: 'Hữu ích', unclear: 'Chưa rõ', report: 'Báo cáo' },
  thanks: 'Cảm ơn bạn! Phản hồi đã được ghi nhận.',
  reported: 'Đã gửi báo cáo. Cảm ơn bạn đã giúp Hán Lộ tốt hơn.',
  failed: 'Chưa gửi được phản hồi. Thử lại sau ít phút.',
  reportTitle: 'Báo cáo câu trả lời',
  reason: 'Lý do',
  reasons: [
    'Thông tin sai',
    'Không liên quan câu hỏi',
    'Nội dung không phù hợp',
  ],
  note: 'Mô tả thêm (không bắt buộc)',
  noteExample: 'Ví dụ: ví dụ minh hoạ dùng sai cấu trúc…',
  cancel: 'Huỷ',
  send: 'Gửi',
} as const;

export const AI_LIST_DELETE = {
  remove: 'Xoá cuộc trò chuyện',
  title: 'Xoá cuộc trò chuyện này?',
  body: 'Toàn bộ tin nhắn trong cuộc trò chuyện sẽ bị xoá vĩnh viễn.',
  cancel: 'Huỷ',
  confirm: 'Xoá',
  failed: 'Chưa xoá được. Thử lại sau ít phút.',
} as const;

export const pausedText = (until: string, now = new Date()) =>
  `Trợ lý đang tạm nghỉ vì hết lượt dùng chung. Thử lại sau ${hourOf(until, now)}. Lượt của bạn không bị trừ.`;

/** Q404 quota line. */
export const turnsText = (remaining: number, limit: number, resetsAt: string) =>
  `Còn ${remaining}/${limit} lượt hôm nay. Làm mới lúc ${timeOf(resetsAt)}.`;

export type RefusalDetails = {
  resetsAt?: string;
  retryAt?: string;
  // Read like mobile: no countdown is shown.
  retryAfterSeconds?: number;
};

/**
 * What the chat does about a refused send. `retry` resends the same
 * `clientEventId`; `again` gives the question back to send as a new one;
 * `quota` and `off` replace the composer; `leave` and `missing` navigate.
 */
export type Refusal =
  | { kind: 'leave' }
  | { kind: 'missing' }
  | { kind: 'retry' | 'again' | 'note'; text: string }
  | { kind: 'tutor'; text: string; button: string }
  | { kind: 'quota'; title: string; text: string; button: string; fine: string }
  | {
      kind: 'off';
      title: string;
      text: string;
      button: string;
      home: string;
      fine: string;
    };

export const NETWORK_REFUSAL: Refusal = {
  kind: 'retry',
  text: AI_CHAT.network,
};

export function refusalOf(
  code: string | undefined,
  details: RefusalDetails,
  limit: number,
  now = new Date(),
): Refusal {
  const retry = (text: string): Refusal => ({ kind: 'retry', text });
  switch (code) {
    case 'AI_CHAT_NOT_AVAILABLE':
      return { kind: 'leave' };
    case 'AI_CONVERSATION_NOT_FOUND':
      return { kind: 'missing' };
    case 'AI_CONTEXT_NOT_FOUND':
      return { kind: 'note', text: AI_CHAT.contextMissing };
    case 'AI_CONTEXT_NOT_ALLOWED':
      return { kind: 'note', text: AI_CHAT.contextRefused };
    case 'AI_TUTOR_DISABLED':
      return {
        kind: 'tutor',
        text: AI_CHAT.tutorOff,
        button: AI_CHAT.openProfile,
      };
    case 'AI_DAILY_QUOTA_EXCEEDED':
      return {
        kind: 'quota',
        title: AI_CHAT.quotaTitle,
        text: details.resetsAt
          ? `Bạn đã dùng hết ${limit} câu hỏi hôm nay. Hạn mức làm mới lúc ${timeOf(details.resetsAt)}.`
          : AI_CHAT.quotaTitle,
        button: AI_CHAT.toList,
        fine: AI_CHAT.fine,
      };
    case 'AI_DISABLED':
      return {
        kind: 'off',
        title: AI_CHAT.offTitle,
        text: AI_CHAT.off,
        button: AI_TEXT.retry,
        home: AI_CHAT.home,
        fine: AI_CHAT.fine,
      };
    case 'AI_PROVIDER_BUSY':
      return retry(
        details.retryAt ? pausedText(details.retryAt, now) : AI_CHAT.busy,
      );
    case 'AI_RATE_LIMITED':
      return retry(AI_CHAT.limited);
    case 'AI_CHAT_BLOCKED_DURING_EXAM':
      return retry(AI_CHAT.exam);
    case 'AI_TURN_IN_PROGRESS':
      return retry(AI_CHAT.inProgress);
    case 'AI_EVENT_REUSED':
      return { kind: 'again', text: AI_CHAT.reused };
    default:
      return retry(AI_CHAT.failed);
  }
}

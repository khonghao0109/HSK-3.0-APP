/**
 * Chat AI on mobile (M7.4d3 Pha A): every sentence and what a refusal means for the screen.
 * A = docs/ui_reference/mobile/assistant.html, L = assistant-list.html, S = assistant-states.html,
 * SPEC = docs/ai/chat-spec.md, PO = approved by the PO on 07/12/2026 (none of the three sources had it).
 */
import { AiChatError } from './ai-api';
import type { AiConversation, AiMessage } from '../api/ai-contract';
import { ApiError, NetworkError } from '../auth/session';
import { RIGHTS } from '../profile/profile-model';

const VIETNAM = { timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23' } as const;
const clock = new Intl.DateTimeFormat('en-GB', { ...VIETNAM, hour: '2-digit', minute: '2-digit' });
const day = new Intl.DateTimeFormat('en-GB', { ...VIETNAM, day: 'numeric', month: 'numeric', year: 'numeric' });
const DAY_MS = 86_400_000;

/** Calendar days in Việt Nam, as everywhere else in the app (profile-model `when`). */
function dayOf(date: Date) {
  const parts = day.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((entry) => entry.type === type)?.value);
  return { d: part('day'), m: part('month'), index: Math.floor(Date.UTC(part('year'), part('month') - 1, part('day')) / DAY_MS) };
}

/** "14:05". */
export const timeOf = (iso: string) => clock.format(new Date(iso));

/** When a pause ends: the hour, with the date when it is not today (a quota resets at the next midnight and needs none): "15:00", "15:00 8/12". */
export function hourOf(iso: string, now = new Date()): string {
  const then = dayOf(new Date(iso));
  return then.index === dayOf(now).index ? timeOf(iso) : `${timeOf(iso)} ${then.d}/${then.m}`;
}

export const CHAT = {
  title: 'Trợ lý Hán Lộ', // A
  back: 'Quay lại danh sách hội thoại', // PO
  backToQuestion: 'Quay lại', // PO (09/12/2026): the chat was opened by "Hỏi AI", the question is underneath, not the list
  toList: 'Về danh sách hội thoại', // S
  about: 'Giới thiệu trợ lý AI', // A
  aboutText: 'Trợ lý dùng AI và nguồn bài học Hán Lộ để trả lời.', // A
  log: 'Cuộc trò chuyện với trợ lý', // A
  input: 'Câu hỏi cho trợ lý', // A
  placeholder: 'Hỏi thêm điều bạn thắc mắc…', // A
  send: 'Gửi câu hỏi', // A
  empty: 'Hãy nhập câu hỏi trước khi gửi.', // A
  typing: 'Trợ lý đang trả lời', // A
  // SPEC §8, chosen by the PO over the mockup's sentence.
  note: 'Tài khoản thử. Đừng nhập thông tin cá nhân. Nội dung được gửi tới Google và có thể được người của Google đọc. AI có thể mắc lỗi.',
  sources: 'Nguồn bài học', // A
  outOfCurriculum: 'Ngoài giáo trình', // SPEC §2.1
  incomplete: 'Câu trả lời bị ngắt giữa chừng. Lượt này vẫn được tính.', // PO
  turns: (remaining: number, limit: number, resetsAt: string) => `Còn ${remaining}/${limit} lượt hôm nay. Làm mới lúc ${timeOf(resetsAt)}.`, // PO
  retry: 'Thử lại', // S
  home: 'Về Trang chủ', // S
  quotaTitle: 'Đã hết hạn mức hôm nay', // S
  quota: (limit: number, resetsAt: string) => `Bạn đã dùng hết ${limit} câu hỏi hôm nay. Hạn mức làm mới lúc ${timeOf(resetsAt)}.`, // S
  offTitle: 'Trợ lý AI đang tạm tắt', // S
  off: 'Trợ lý AI đang tạm tắt để bảo trì.', // S, its first sentence only (the backend has no time to give); PO
  paused: (until: string) => `Trợ lý đang tạm nghỉ vì hết lượt dùng chung. Thử lại sau ${hourOf(until)}. Lượt của bạn không bị trừ.`, // SPEC §5
  busy: 'Trợ lý đang bận. Thử lại sau ít phút. Lượt của bạn không bị trừ.', // PO
  limited: 'Bạn gửi quá nhanh. Thử lại sau một phút.', // PO
  exam: 'Bạn đang có bài thi chưa nộp. Nộp bài rồi quay lại hỏi trợ lý nhé.', // PO
  inProgress: 'Câu hỏi này đang được trả lời. Chờ một chút rồi thử lại.', // PO
  reused: 'Câu hỏi này đã được gửi trước đó nhưng không còn câu trả lời. Hãy gửi lại như một câu hỏi mới.', // PO
  failed: 'Chưa gửi được câu hỏi. Thử lại sau ít phút.', // PO
  network: RIGHTS.network,
  // Pha B. PO = approved by the PO on 08/12/2026; A = assistant.html.
  asking: (n: number) => `Đang hỏi về Câu ${n} của bài thi.`, // PO
  askingExercise: (n: number) => `Đang hỏi về Câu ${n} của bài luyện tập.`, // PO (08/12/2026, Pha C); the two ready questions are those of the exam
  suggestions: ['Vì sao câu này sai?', 'Giải thích đáp án đúng'], // PO
  contextMissing: 'Không tìm thấy câu hỏi này. Hãy quay lại và thử lại.', // PO (09/12/2026, Q408): one sentence for an exam question and an exercise
  older: 'Xem tin nhắn cũ hơn', // PO (09/12/2026, Pha D)
  olderLoading: 'Đang tải tin nhắn cũ hơn…', // PO (09/12/2026, Pha D)
  olderFailed: 'Chưa tải được tin nhắn cũ hơn.', // PO (09/12/2026, Pha D); with "Thử lại"
  contextRefused: 'Chưa thể hỏi về câu này.', // PO
  coach: 'Nhận xét', // SPEC §2
  coachHint: 'Giảng viên AI nhận xét tiến độ học của bạn', // PO
  coachMessage: 'Nhận xét tiến độ học của mình', // PO: the learner's message of the opening coach turn
  tutorOff: 'Giảng viên AI đang tắt. Bật lại ở Hồ sơ để nhận nhận xét.', // PO
  openProfile: 'Mở Hồ sơ', // PO
  roleplay: 'Nhập vai', // SPEC §2
  roleplayHint: 'Luyện hội thoại theo tình huống bạn chọn', // PO
  scenario: 'Tình huống muốn luyện', // PO
  scenarioExample: 'Ví dụ: tập gọi món', // PO (Q388's example)
  scenarioEmpty: 'Hãy nhập tình huống trước khi bắt đầu.', // PO
  start: 'Bắt đầu', // PO
  cancel: 'Huỷ', // A
  feedback: 'Bạn thấy câu trả lời thế nào?', // A
  ratings: { helpful: 'Hữu ích', unclear: 'Chưa rõ', report: 'Báo cáo' }, // A
  thanks: 'Cảm ơn bạn! Phản hồi đã được ghi nhận.', // A; PO 08/12: also after "Chưa rõ", in place of A's promise of a clearer explanation
  reported: 'Đã gửi báo cáo. Cảm ơn bạn đã giúp Hán Lộ tốt hơn.', // A
  feedbackFailed: 'Chưa gửi được phản hồi. Thử lại sau ít phút.', // PO
  reportTitle: 'Báo cáo câu trả lời', // A
  reportReason: 'Lý do', // A
  reportReasons: ['Thông tin sai', 'Không liên quan câu hỏi', 'Nội dung không phù hợp'], // A
  reportNote: 'Mô tả thêm (không bắt buộc)', // A
  reportNoteExample: 'Ví dụ: ví dụ minh hoạ dùng sai cấu trúc…', // A
  reportSend: 'Gửi', // A
  fine: 'Khi AI tạm tắt hoặc hết hạn mức, các phần khác của app (học bài, tra từ, ôn tập) vẫn hoạt động bình thường.', // S
} as const;

/** Q560 (PO 21/12/2026): `/assistant` for an account the chat is not open to. */
export const LOCKED = {
  badge: 'Đang thử nghiệm', // TL
  notice: 'Trợ lý AI đang thử nghiệm, chưa mở cho tài khoản của bạn.', // PO Q560
} as const;

export const LIST = {
  title: 'Trợ lý AI', // L
  back: 'Quay lại Trang chủ', // L
  fresh: 'Cuộc trò chuyện mới', // L; also a row whose conversation has no message yet (`title: null`)
  today: 'Hôm nay', // L
  week: '7 ngày qua', // L
  older: 'Trước đó', // PO
  yesterday: 'Hôm qua', // L
  daysAgo: (days: number) => `${days} ngày trước`, // L
  emptyTitle: 'Chưa có cuộc trò chuyện nào', // L
  emptyText: 'Hỏi trợ lý về từ vựng, ngữ pháp hoặc cách dùng từ trong bài học.', // L
  first: 'Đặt câu hỏi đầu tiên', // L
  remove: 'Xoá cuộc trò chuyện', // PO
  removeTitle: 'Xoá cuộc trò chuyện này?', // PO
  removeBody: 'Toàn bộ tin nhắn trong cuộc trò chuyện sẽ bị xoá vĩnh viễn.', // PO
  cancel: 'Huỷ', // PO
  removeConfirm: 'Xoá', // PO
  removeFailed: 'Chưa xoá được. Thử lại sau ít phút.', // PO
  kinds: { roleplay: 'Nhập vai', coach: 'Nhận xét', explain: 'Hỏi AI' }, // PO (Pha B): the small label of a row; a plain conversation has none
  gone: 'Cuộc trò chuyện này không còn nữa.', // PO (Pha B): the chat came back here from a conversation deleted elsewhere
} as const;

export const PROFILE_AI = {
  tutor: 'Giảng viên AI', // PO
  tutorHint: 'Cho phép trợ lý dùng số liệu học đã khử định danh của bạn để nhận xét tiến độ. Tắt bất cứ lúc nào.', // PO
  clearRow: 'Xoá lịch sử chat AI', // SPEC §1.2
  clearHelper: 'Xoá vĩnh viễn mọi cuộc trò chuyện với trợ lý', // PO
  clearTitle: 'Xoá lịch sử chat AI?', // PO
  clearBody: 'Mọi cuộc trò chuyện với trợ lý sẽ bị xoá vĩnh viễn. Không thể khôi phục.', // PO
  cancel: 'Huỷ', // PO
  clearConfirm: 'Xoá lịch sử', // PO
  cleared: 'Đã xoá lịch sử chat AI.', // PO
  clearFailed: 'Chưa xoá được lịch sử. Thử lại sau ít phút.', // PO
} as const;

/** Q390, for a status that came without `limit`. */
const DAILY_TURNS = 10;
export const limitOf = (status: { limit?: number }) => status.limit ?? DAILY_TURNS;

/**
 * What the screen does about a failed send (§6.1): `leave` when the chat is gone for this account,
 * `silent` when another screen takes over (401), else a sentence. `retry` keeps the same
 * `clientEventId`; `again` gives the question back to send as a new event; `quota` and `off` are
 * the two states of assistant-states.html.
 */
export type Refusal =
  | { kind: 'leave' }
  | { kind: 'missing' }
  | { kind: 'silent' }
  | { kind: 'retry'; text: string }
  | { kind: 'again'; text: string }
  | { kind: 'off'; text: string }
  /** Said once, nothing to retry: the context of the turn was refused. `tutor` adds the way to the switch in Hồ sơ. */
  | { kind: 'note'; text: string }
  | { kind: 'tutor'; text: string }
  | { kind: 'quota'; resetsAt: string | null };

export function refusalOf(error: unknown): Refusal {
  if (error instanceof NetworkError) return { kind: 'retry', text: CHAT.network };
  const failure = error instanceof ApiError ? error : null;
  const details = error instanceof AiChatError ? error.details : {};
  if (failure?.status === 401) return { kind: 'silent' };
  switch (failure?.code) {
    case 'AI_CHAT_NOT_AVAILABLE':
      return { kind: 'leave' };
    case 'AI_CONVERSATION_NOT_FOUND':
      return { kind: 'missing' };
    case 'AI_CONTEXT_NOT_FOUND':
      return { kind: 'note', text: CHAT.contextMissing };
    case 'AI_CONTEXT_NOT_ALLOWED':
      return { kind: 'note', text: CHAT.contextRefused };
    case 'AI_TUTOR_DISABLED':
      return { kind: 'tutor', text: CHAT.tutorOff };
    case 'AI_DAILY_QUOTA_EXCEEDED':
      return { kind: 'quota', resetsAt: details.resetsAt ?? null };
    case 'AI_DISABLED':
      return { kind: 'off', text: CHAT.off };
    case 'AI_PROVIDER_BUSY':
      return { kind: 'retry', text: details.retryAt ? CHAT.paused(details.retryAt) : CHAT.busy };
    case 'AI_RATE_LIMITED':
      return { kind: 'retry', text: CHAT.limited };
    case 'AI_CHAT_BLOCKED_DURING_EXAM':
      return { kind: 'retry', text: CHAT.exam };
    case 'AI_TURN_IN_PROGRESS':
      return { kind: 'retry', text: CHAT.inProgress };
    case 'AI_EVENT_REUSED':
      return { kind: 'again', text: CHAT.reused };
    default:
      return { kind: 'retry', text: CHAT.failed };
  }
}

/** Only a source the backend named is shown (the label comes with M7.4c5); the app never makes one up. */
export const namedSources = (citations: AiMessage['citations']) => citations.flatMap((citation) => (citation.label ? { ...citation, label: citation.label } : []));
export type NamedSource = ReturnType<typeof namedSources>[number];

export type ConversationRow = { type: 'label'; key: string; text: string } | { type: 'conversation'; key: string; conversation: AiConversation; when: string };

/** The list of assistant-list.html: "Hôm nay", "7 ngày qua", then the rest, newest first as the route gives them. */
export function conversationRows(items: readonly AiConversation[], now = new Date()): ConversationRow[] {
  const today = dayOf(now).index;
  const rows: ConversationRow[] = [];
  let group = '';
  for (const conversation of items) {
    const made = dayOf(new Date(conversation.createdAt));
    const age = today - made.index;
    const label = age <= 0 ? LIST.today : age <= 7 ? LIST.week : LIST.older;
    if (label !== group) rows.push({ type: 'label', key: label, text: (group = label) });
    const when = age <= 0 ? timeOf(conversation.createdAt) : age === 1 ? LIST.yesterday : age <= 7 ? LIST.daysAgo(age) : `${made.d}/${made.m}`;
    rows.push({ type: 'conversation', key: String(conversation.id), conversation, when });
  }
  return rows;
}

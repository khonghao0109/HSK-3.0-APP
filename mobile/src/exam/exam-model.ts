/**
 * Pure model of the exam room (web exam-take-model, exam-pre-submit-review-model and the room copy of
 * exam-take.tsx), M7.7c Pha E. Works on the parsed attempt; never fetches. The lock and timer lines
 * live in exam-clock.ts.
 */
import type { ExamAnswer, ExamGroup, ExamMedia, ExamQuestion, ExamSection, ExamSkill } from '../api/exam-contract';
import { STATE_TEXT } from '../learn/load-text';
import { optionLabel } from '../placement/placement-model';

export type FlatQuestion = {
  /** Position in the whole exam, 1-based. */
  number: number;
  section: ExamSection;
  group: ExamGroup;
  question: ExamQuestion;
};

/** What the answer area holds; a question reads only the field of its type. */
export type ExamDraft = { choice: string | null; value: boolean | null; text: string; order: string[] };
export const EMPTY_EXAM_DRAFT: ExamDraft = { choice: null, value: null, text: '', order: [] };

/** The learner's side of one question, as the panel and the counts need it. */
export type ExamAnswerState = { answer: ExamAnswer | null; isFlagged: boolean };

export const EXAM_FILL_BLANK_MAX_CODE_POINTS = 200;
export const EXAM_FILL_BLANK_TOO_LONG = 'Câu trả lời tối đa 200 ký tự.';
export const EXAM_UNSUPPORTED_TYPE = 'Dạng câu này chưa hỗ trợ trong bài thi.';

export const EXAM_SKILL_LABELS: Record<ExamSkill, string> = { listening: 'Nghe', reading: 'Đọc', writing: 'Viết', speaking: 'Nói' };

export function flattenQuestions(sections: readonly ExamSection[]): FlatQuestion[] {
  const flat: FlatQuestion[] = [];
  for (const section of sections) {
    for (const group of section.groups) {
      for (const question of group.questions) flat.push({ number: flat.length + 1, section, group, question });
    }
  }
  return flat;
}

/** The first question without an answer; the first one when all are answered. */
export function initialQuestionIndex(flat: readonly FlatQuestion[], answers: readonly { questionKey: string; answer: unknown }[]): number {
  const answered = new Set(answers.filter((row) => row.answer !== null).map((row) => row.questionKey));
  return Math.max(0, flat.findIndex((entry) => !answered.has(entry.question.key)));
}

export function isSupportedType(type: ExamQuestion['type']): boolean {
  return type === 'mcq' || type === 'true_false' || type === 'fill_blank' || type === 'arrange_sentence';
}

export function draftOf(answer: ExamAnswer | null): ExamDraft {
  if (answer === null) return EMPTY_EXAM_DRAFT;
  if ('choice' in answer) return { ...EMPTY_EXAM_DRAFT, choice: answer.choice };
  if ('value' in answer) return { ...EMPTY_EXAM_DRAFT, value: answer.value };
  if ('text' in answer) return { ...EMPTY_EXAM_DRAFT, text: answer.text };
  return { ...EMPTY_EXAM_DRAFT, order: [...answer.order] };
}

/** What a save sends for the draft: null clears; with `error` nothing is sent at all. */
export function answerOf(question: ExamQuestion, draft: ExamDraft): { answer: ExamAnswer | null; error?: string } {
  if (question.type === 'mcq') return { answer: draft.choice ? { choice: draft.choice } : null };
  if (question.type === 'true_false') return { answer: draft.value === null ? null : { value: draft.value } };
  if (question.type === 'fill_blank') {
    const text = draft.text.trim();
    if ([...text].length > EXAM_FILL_BLANK_MAX_CODE_POINTS) return { answer: null, error: EXAM_FILL_BLANK_TOO_LONG };
    return { answer: text ? { text } : null };
  }
  if (question.type === 'arrange_sentence') {
    // The server takes an order only with every token in it.
    return { answer: draft.order.length === (question.answers.tokens?.length ?? 0) ? { order: [...draft.order] } : null };
  }
  return { answer: null };
}

export function examCounts(flat: readonly FlatQuestion[], states: ReadonlyMap<string, ExamAnswerState>) {
  const mine = flat.map((entry) => states.get(entry.question.key));
  const answered = mine.filter((state) => state && state.answer !== null).length;
  return { total: flat.length, answered, unanswered: flat.length - answered, flagged: mine.filter((state) => state?.isFlagged).length };
}

/**
 * Q387: the section whose file plays. The first one with audio; it changes only when a question of
 * another section with audio is viewed (a section without audio leaves the current file playing).
 */
export function listeningSectionKey(sections: readonly ExamSection[], viewed: ExamSection | undefined, current: string | undefined): string | undefined {
  if (viewed?.audio) return viewed.key;
  return current ?? sections.find((section) => section.audio)?.key;
}

const sectionLabel = (section: ExamSection) => `Phần ${section.orderIndex} · ${EXAM_SKILL_LABELS[section.skill]}`;
export const questionKicker = (entry: FlatQuestion) => sectionLabel(entry.section);

const FALLBACK_PROMPTS: Partial<Record<ExamQuestion['type'], string>> = {
  mcq: 'Chọn đáp án đúng.',
  true_false: 'Chọn Đúng hoặc Sai.',
  fill_blank: 'Điền vào chỗ trống.',
  arrange_sentence: 'Sắp xếp thành câu đúng.',
};

/** The group instruction, else the section one, else the line of the type. */
export function questionPrompt(entry: FlatQuestion): string {
  const instruction = entry.group.instruction ?? entry.section.instruction;
  if (instruction?.trim()) return instruction;
  if (entry.question.type === 'mcq' && entry.section.skill === 'listening') return 'Nghe và chọn đáp án đúng.';
  return FALLBACK_PROMPTS[entry.question.type] ?? '';
}

/** mcq options (true_false: `true` / `false`), lettered by position as the web shows them. */
export function examOptions(question: ExamQuestion): { id: string; text: string }[] {
  const options =
    question.type === 'true_false'
      ? [
          { id: 'true', text: 'Đúng' },
          { id: 'false', text: 'Sai' },
        ]
      : (question.answers.options ?? []);
  return options.map((option, position) => {
    const { letter, text } = optionLabel(option.text, position);
    return { id: option.id, text: text === null ? letter : `${letter}. ${text}` };
  });
}

export const questionImage = (entry: FlatQuestion): ExamMedia | null => entry.question.image ?? entry.group.image;
/** Q123: the clip of the question, else the one of its group. The section file (Q387) is not a clip. */
export const questionAudio = (entry: FlatQuestion): ExamMedia | null => entry.question.audio ?? entry.group.audio;
export const imageAlt = (entry: FlatQuestion) => questionImage(entry)?.altText ?? `Hình minh hoạ câu ${entry.number}`;

/** One state per cell of "Danh sách câu", said in words (not by colour alone). */
export function panelCellLabel(number: number, state: { current: boolean; answered: boolean; flagged: boolean }): string {
  return `Câu ${number}, ${state.current ? 'câu hiện tại' : state.flagged ? 'đánh dấu' : state.answered ? 'đã làm' : 'chưa làm'}`;
}

/** Flagged comes last so "Câu 12, chưa trả lời, đã đánh dấu" reads well aloud (Q225). */
export function reviewCellLabel(number: number, answered: boolean, flagged: boolean): string {
  return `Câu ${number}, ${answered ? 'đã trả lời' : 'chưa trả lời'}${flagged ? ', đã đánh dấu' : ''}`;
}

export type ReviewCell = { index: number; number: number; questionKey: string; answered: boolean; flagged: boolean; label: string };
export type ReviewSection = { key: string; title: string; cells: ReviewCell[] };

/** The pre-submit "Xem lại" grid: only the learner's own state, by section. */
export function reviewSections(flat: readonly FlatQuestion[], states: ReadonlyMap<string, ExamAnswerState>): ReviewSection[] {
  const sections: ReviewSection[] = [];
  flat.forEach((entry, index) => {
    const state = states.get(entry.question.key);
    const answered = !!state && state.answer !== null;
    const flagged = state?.isFlagged === true;
    let section = sections.find((item) => item.key === entry.section.key);
    if (!section) sections.push((section = { key: entry.section.key, title: sectionLabel(entry.section), cells: [] }));
    section.cells.push({ index, number: entry.number, questionKey: entry.question.key, answered, flagged, label: reviewCellLabel(entry.number, answered, flagged) });
  });
  return sections;
}

/** The fixed lines of the room, verbatim from the web. */
export const EXAM_ROOM = {
  quit: 'Thoát bài thi',
  progress: 'Tiến độ bài thi',
  saved: 'Đã lưu',
  saving: 'Đang lưu…',
  unsaved: 'Chưa lưu',
  offline: 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại. Bài làm sẽ được lưu khi có mạng lại.',
  retry: 'Thử lại',
  nav: 'Điều hướng câu hỏi',
  previous: 'Câu trước',
  flag: 'Đánh dấu',
  next: 'Câu sau',
  submit: 'Nộp bài',
  list: 'Danh sách câu',
  legendDone: 'Đã làm',
  legendTodo: 'Chưa làm',
  legendFlagged: 'Đánh dấu',
  review: 'Xem lại',
  empty: 'Không có câu hỏi trong bài thi này.',
  viewResult: 'Xem kết quả',
  backToIntro: 'Về màn giới thiệu đề',
  quitTitle: 'Thoát bài thi?',
  quitStay: 'Tiếp tục làm',
  quitLeave: 'Thoát',
  submitTitle: 'Nộp bài?',
  submitNoEdit: 'Sau khi nộp, bạn không thể sửa bài.',
  submitting: 'Đang nộp bài…',
  submitOffline: STATE_TEXT.offline,
  submitError: 'Không nộp được. Thử lại.',
  reviewTitle: 'Xem lại bài thi',
  reviewHeading: 'Chọn câu hỏi để xem lại',
  reviewSummary: 'Tổng quan bài làm',
  reviewLegend: 'Chú thích trạng thái câu',
  reviewAnswered: 'Đã trả lời',
  reviewUnanswered: 'Chưa trả lời',
  reviewFlagged: 'Đánh dấu',
  reviewTipLabel: 'Mẹo:',
  reviewTip: 'Nhấn số câu để quay lại câu đó.',
  reviewBack: 'Quay lại bài thi',
  reviewContinue: 'Tiếp tục làm bài',
} as const;

const QUIT_BODY = 'Đồng hồ vẫn chạy khi bạn thoát. Bài làm đã được lưu, bạn có thể quay lại làm tiếp trước khi hết giờ.';

/** The clip of a question (Q123), verbatim from the web exam-take.tsx. */
export const EXAM_CLIP = {
  speedGroup: 'Tốc độ phát phần nghe',
  speeds: { '0.75': '0,75×', '1': '1×' },
  speedNote: (label: string) => `Tốc độ ${label}`,
  play: 'Phát',
  playing: 'Đang phát',
  heard: 'Đã nghe',
  error: 'Không tải được âm thanh.',
} as const;

/** The lines of the room that carry a number. */
export const roomCopy = {
  count: (number: number, total: number) => `Câu ${number}/${total}`,
  openList: (number: number, total: number) => `Câu ${number} trên ${total}. Mở danh sách câu hỏi`,
  flagged: (number: number, on: boolean) => `${on ? 'Đã đánh dấu' : 'Đã bỏ đánh dấu'} câu ${number}`,
  conflict: (number: number) => `Câu ${number} vừa được lưu ở phiên khác. Đã tải bản mới nhất.`,
  /** `clock` is `formatTimer(remaining)`. */
  footer: (clock: string) => `Còn ${clock} phút. Bài làm được lưu tự động sau mỗi câu.`,
  unanswered: (count: number) => `Bạn còn ${count} câu chưa làm.`,
  flaggedCount: (count: number) => `${count} câu đã đánh dấu.`,
  unsavedCount: (count: number) => `Còn ${count} câu chưa lưu được.`,
  quitBody: (pending: number) => (pending > 0 ? `${QUIT_BODY} Còn ${pending} câu chưa lưu.` : QUIT_BODY),
};

/**
 * Pure rules and copy of the post-submit review (web exam-review-model.ts, exam-review-view.tsx,
 * exam-review-media.tsx, attempts/[attemptId]/review/page.tsx; Q239, Q240), M7.7c Pha F.
 */
import type { ExamReviewQuestion } from '../api/exam-contract';
import type { IconName } from '../ui/icon';
import { EXAM_SKILL_LABELS } from './exam-model';

export const EXAM_REVIEW = {
  title: 'Xem lại bài thi',
  back: 'Quay lại kết quả bài thi',
  /** The back of the screens that have no review. */
  backToList: 'Quay lại danh sách đề',
  summary: 'Tổng quan bài làm',
  heading: 'Chọn câu hỏi để xem lại',
  filters: 'Lọc câu theo kết quả',
  grid: 'Danh sách câu hỏi',
  hint: 'Chạm vào số câu để xem đáp án bạn chọn, đáp án đúng và giải thích.',
  options: 'Các phương án',
  chosen: 'Bạn chọn',
  correct: 'Đáp án đúng',
  flagged: 'Đánh dấu',
  askAi: 'Hỏi AI', // Q388
  why: 'Vì sao?',
  groupAudio: 'Âm thanh của nhóm câu',
  groupImage: 'Hình ảnh của nhóm câu',
  audioLoading: 'Đang tải âm thanh…',
  imageLoading: 'Đang tải hình ảnh…',
  audioUnavailable: 'Không tải được âm thanh.',
  imageUnavailable: 'Không tải được hình ảnh.',
  closedTitle: 'Không xem lại được bài thi',
  closedText: 'Bài thi đã bị huỷ nên không có nội dung xem lại.',
  toIntro: 'Về màn giới thiệu đề',
  unavailableTitle: 'Chưa tải được bài xem lại',
  unavailableText: 'Vui lòng thử lại sau ít phút.',
  retry: 'Thử lại',
} as const;

export type ReviewFilter = 'all' | 'correct' | 'wrong' | 'flagged';
export const REVIEW_FILTERS: readonly { value: ReviewFilter; label: string }[] = [
  { value: 'all', label: 'Tất cả' },
  { value: 'correct', label: 'Đúng' },
  { value: 'wrong', label: 'Sai' },
  { value: 'flagged', label: 'Đánh dấu' },
];
export const REVIEW_EMPTY_FILTER_TEXT: Record<ReviewFilter, string> = {
  all: 'Chưa có câu nào để xem lại',
  correct: 'Chưa có câu đúng',
  wrong: 'Không có câu sai',
  flagged: 'Chưa đánh dấu câu nào',
};

export type ReviewStatus = 'correct' | 'wrong' | 'blank';
/** The status is always a word beside its icon, never a colour alone. */
export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = { correct: 'Đúng', wrong: 'Sai', blank: 'Chưa trả lời' };
export const REVIEW_STATUS_ICONS: Record<ReviewStatus, IconName> = { correct: 'check', wrong: 'x', blank: 'circle' };
export const REVIEW_SUMMARY_LABELS = { answered: 'Đã trả lời', blank: 'Chưa trả lời', flagged: 'Đánh dấu', wrong: 'Câu sai' } as const;

/** No answer is blank, not wrong; a right answer wins over the flag. */
export function questionStatus(question: ExamReviewQuestion): ReviewStatus {
  if (question.isCorrect) return 'correct';
  return question.learnerAnswer === null ? 'blank' : 'wrong';
}

export const firstWrongQuestion = (questions: readonly ExamReviewQuestion[]) => questions.find((question) => questionStatus(question) === 'wrong') ?? null;

export function filterQuestions(questions: readonly ExamReviewQuestion[], filter: ReviewFilter): ExamReviewQuestion[] {
  if (filter === 'all') return [...questions];
  if (filter === 'flagged') return questions.filter((question) => question.isFlagged);
  return questions.filter((question) => questionStatus(question) === filter);
}

/** Always over every question, whatever the filter. */
export function reviewSummary(questions: readonly ExamReviewQuestion[]) {
  const of = (status: ReviewStatus) => questions.filter((question) => questionStatus(question) === status).length;
  const correct = of('correct');
  const wrong = of('wrong');
  return { total: questions.length, answered: correct + wrong, blank: of('blank'), flagged: questions.filter((question) => question.isFlagged).length, wrong, correct };
}

export const filterCount = (summary: ReturnType<typeof reviewSummary>, filter: ReviewFilter) => (filter === 'all' ? summary.total : summary[filter]);

export function gridCellLabel(question: ExamReviewQuestion): string {
  return `Câu ${question.orderIndex}, ${REVIEW_STATUS_LABELS[questionStatus(question)]}${question.isFlagged ? ', đánh dấu' : ''}`;
}

/** A–Z for the first 26 options, then the 1-based number. */
const optionLetter = (index: number) => (index < 26 ? String.fromCharCode(65 + index) : String(index + 1));

export function mcqOptions(question: ExamReviewQuestion) {
  const chosen = question.learnerAnswer?.choice;
  const right = question.correctAnswer.optionId;
  return (question.answers.options ?? []).map((option, index) => {
    const letter = optionLetter(index);
    return {
      ...option,
      letter,
      isChosen: option.id === chosen,
      isCorrect: option.id === right,
      /** Picture-choice questions: the text is the letter itself, shown once. */
      letterOnly: option.text.trim().toUpperCase() === letter,
    };
  });
}

const truth = (value: unknown) => (typeof value === 'boolean' ? (value ? 'Đúng' : 'Sai') : '');

function tokensInOrder(question: ExamReviewQuestion, order: unknown): string {
  if (!Array.isArray(order)) return '';
  const text = new Map((question.answers.tokens ?? []).map((token) => [token.id, token.text]));
  return order.filter((id): id is string => typeof id === 'string').map((id) => text.get(id) ?? id).join('');
}

/** The learner's answer on one line; empty when there is none or its shape is not the one of the type. */
export function learnerAnswerText(question: ExamReviewQuestion): string {
  const answer = question.learnerAnswer;
  if (answer === null) return '';
  if (question.type === 'mcq') {
    const option = mcqOptions(question).find((entry) => entry.isChosen);
    return option ? `${option.letter}. ${option.text}` : '';
  }
  if (question.type === 'true_false') return truth(answer.value);
  if (question.type === 'fill_blank') return typeof answer.text === 'string' ? answer.text.trim() : '';
  if (question.type === 'arrange_sentence') return tokensInOrder(question, answer.order);
  return '';
}

export function correctAnswerText(question: ExamReviewQuestion): string {
  const key = question.correctAnswer;
  if (question.type === 'mcq') {
    const option = mcqOptions(question).find((entry) => entry.isCorrect);
    return option ? `${option.letter}. ${option.text}` : '';
  }
  if (question.type === 'true_false') return truth(key.value);
  if (question.type === 'fill_blank') return Array.isArray(key.acceptedTexts) ? key.acceptedTexts.filter((text): text is string => typeof text === 'string').join(' / ') : '';
  if (question.type === 'arrange_sentence') return tokensInOrder(question, key.tokenIds);
  return '';
}

export type ReviewGroup = { key: string; label: string; media: ExamReviewQuestion['groupMedia']; questions: ExamReviewQuestion[] };
export type ReviewSection = { key: string; title: string; groups: ReviewGroup[] };

/**
 * Sections, groups, questions in snapshot order. The review names no section: the heading is the
 * skill and the number in the key (`s2` is "Phần 2", `s2-g3` is "Nhóm 3"; the contract fixes both shapes).
 */
export function groupReviewQuestions(questions: readonly ExamReviewQuestion[]): ReviewSection[] {
  const sections: ReviewSection[] = [];
  for (const question of questions) {
    let section = sections.find((item) => item.key === question.sectionKey);
    if (!section) {
      section = { key: question.sectionKey, title: `${EXAM_SKILL_LABELS[question.skill]} · Phần ${Number(question.sectionKey.slice(1))}`, groups: [] };
      sections.push(section);
    }
    let group = section.groups.find((item) => item.key === question.groupKey);
    if (!group) {
      group = { key: question.groupKey, label: `Nhóm ${Number(question.groupKey.split('-g')[1])}`, media: question.groupMedia, questions: [] };
      section.groups.push(group);
    }
    group.questions.push(question);
  }
  return sections;
}

/** Whether anything on the review needs a media grant. */
export const reviewHasMedia = (questions: readonly ExamReviewQuestion[]) =>
  questions.some((question) => question.groupMedia.audio || question.groupMedia.image || question.audio || question.image);

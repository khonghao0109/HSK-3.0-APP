/** The screens' side of A.6b (web placement-model, M7.7c Pha A). */
import type { PlacementAnswer, PlacementQuestion } from '../api/placement-contract';

export type PlacementDraft = {
  /** `mcq` option id, or `true` / `false`. */
  choice: string | null;
  text: string;
  order: string[];
};
export const EMPTY_DRAFT: PlacementDraft = { choice: null, text: '', order: [] };

export const FILL_MAX_CODE_POINTS = 200;

export const SKILL_LABELS: Record<PlacementQuestion['skill'], string> = {
  listening: 'Nghe hiểu',
  reading: 'Đọc hiểu',
  speaking: 'Nói',
  writing: 'Viết',
};

export function placementPrompt(type: PlacementQuestion['type']): string {
  if (type === 'true_false') return 'Chọn Đúng hoặc Sai';
  if (type === 'fill_blank') return 'Điền vào chỗ trống';
  if (type === 'arrange_sentence') return 'Sắp xếp thành câu đúng';
  return 'Chọn đáp án đúng';
}

/** Q372: no fixed total, the ladder may stop before `maxQuestions`. */
export const placementProgress = (index: number, max: number) => `Câu ${index} · tối đa ${max} câu`;

/** A–F by position. A picture question labels its options with those letters: shown once, not "A A" (web option-label). */
export function optionLabel(text: string, position: number): { letter: string; text: string | null } {
  const letter = String.fromCharCode(65 + position);
  return { letter, text: text.trim().toUpperCase() === letter ? null : text };
}

export function placementOptions(question: PlacementQuestion): { id: string; text: string }[] {
  if (question.type === 'true_false') {
    return [
      { id: 'true', text: 'Đúng' },
      { id: 'false', text: 'Sai' },
    ];
  }
  return question.answers.options ?? [];
}

export function buildPlacementAnswer(
  question: PlacementQuestion,
  draft: PlacementDraft,
): { answer: PlacementAnswer } | { error: string } {
  if (question.type === 'mcq' || question.type === 'true_false') {
    if (draft.choice === null) return { error: 'Hãy chọn một đáp án.' };
    return { answer: question.type === 'mcq' ? { choice: draft.choice } : { value: draft.choice === 'true' } };
  }
  if (question.type === 'fill_blank') {
    const text = draft.text.trim();
    if (text.length === 0) return { error: 'Hãy nhập câu trả lời.' };
    if ([...text].length > FILL_MAX_CODE_POINTS) return { error: `Câu trả lời tối đa ${FILL_MAX_CODE_POINTS} ký tự.` };
    return { answer: { text } };
  }
  if (question.type === 'arrange_sentence') {
    return draft.order.length === (question.answers.tokens?.length ?? 0)
      ? { answer: { order: [...draft.order] } }
      : { error: 'Hãy ghép đủ các từ.' };
  }
  return { error: 'Dạng câu này chưa hỗ trợ trong bài xếp trình độ.' };
}

// shortcut: Math.random (Hermes has no crypto.randomUUID and no new dependency is allowed); an
// idempotency key only has to be unique among one learner's writes, it protects no secret.
export const newIdempotencyKey = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (slot) => {
    const random = Math.floor(Math.random() * 16);
    return (slot === 'x' ? random : (random & 3) | 8).toString(16);
  });

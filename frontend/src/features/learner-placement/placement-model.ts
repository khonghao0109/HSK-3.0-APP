import { buildFillBlankAnswer } from '@/features/learner-exam/exam-take-model';
import type { components } from '@/lib/api/backend-generated-types';

// M2.3b: client-safe model of the placement screens. Types come from the
// generated backend types; no Zod here ('use client' importers, AGENTS.md).

type Schemas = components['schemas'];
export type PlacementView = Schemas['PlacementViewDto'];
export type PlacementQuestion = Schemas['PlacementQuestionDto'];
export type PlacementAnswerView = Schemas['PlacementAnswerViewDto'];
export type PlacementAbandonView = Schemas['PlacementAbandonViewDto'];

/** A.6b `Answer`: the A.9d shapes (the generated type is `unknown`). */
export type PlacementAnswer =
  | { choice: string }
  | { value: boolean }
  | { text: string }
  | { order: string[] };

export type PlacementDraft = {
  /** `mcq` option id, or `true` / `false`. */
  choice: string | null;
  text: string;
  order: string[];
};

export const EMPTY_DRAFT: PlacementDraft = {
  choice: null,
  text: '',
  order: [],
};

export const PLACEMENT_TEST_HREF = '/onboarding/placement/test';
export const PLACEMENT_RESULT_HREF = '/onboarding/placement/result';

export const PLACEMENT_SKILL_LABELS: Record<
  PlacementQuestion['skill'],
  string
> = {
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
export function placementProgress(index: number, max: number): string {
  return `Câu ${String(index)} · tối đa ${String(max)} câu`;
}

export function placementOptions(
  question: PlacementQuestion,
): Array<{ id: string; text: string }> {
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
    return {
      answer:
        question.type === 'mcq'
          ? { choice: draft.choice }
          : { value: draft.choice === 'true' },
    };
  }
  if (question.type === 'fill_blank') {
    const built = buildFillBlankAnswer(draft.text);
    if (built.action === 'send') return { answer: built.answer };
    return {
      error: built.action === 'error' ? built.message : 'Hãy nhập câu trả lời.',
    };
  }
  if (question.type === 'arrange_sentence') {
    return draft.order.length === (question.answers.tokens?.length ?? 0)
      ? { answer: { order: [...draft.order] } }
      : { error: 'Hãy ghép đủ các từ.' };
  }
  return { error: 'Dạng câu này chưa hỗ trợ trong bài xếp trình độ.' };
}

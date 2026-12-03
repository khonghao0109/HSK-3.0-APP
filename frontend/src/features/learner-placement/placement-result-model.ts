import type { components } from '@/lib/api/backend-generated-types';

import {
  PLACEMENT_SKILL_LABELS,
  type PlacementAnswer,
  type PlacementQuestion,
} from './placement-model';

// M2.3b Pha B: client-safe model of the result and review screens (spec §4.4,
// §4.5). Types come from the generated backend types; no Zod here.

type Schemas = components['schemas'];
export type PlacementResult = Schemas['PlacementResultViewDto'];
export type PlacementApplied = {
  placementId: number;
  goal: { id: number };
  learningPlan: { id: number };
};
export type PlacementCorrectAnswer =
  | { optionId: string }
  | { value: boolean }
  | { acceptedTexts: string[]; caseSensitive?: boolean }
  | { tokenIds: string[] };
export type PlacementReviewItem = Omit<
  Schemas['PlacementReviewItemDto'],
  'learnerAnswer' | 'correctAnswer'
> & {
  learnerAnswer: PlacementAnswer | null;
  correctAnswer: PlacementCorrectAnswer;
};
export type PlacementReview = { id: number; items: PlacementReviewItem[] };

export function placementReviewHref(id: number): string {
  return `/onboarding/placement/review/${String(id)}`;
}

export const CONFIDENCE_LABELS: Record<PlacementResult['confidence'], string> =
  {
    sufficient: 'Đủ tin cậy',
    provisional: 'Kết quả tạm',
  };

export const CONFIDENCE_REASONS: Record<
  PlacementResult['confidenceReasons'][number],
  string
> = {
  too_few_questions: 'Bạn mới làm ít câu nên kết quả chưa chắc chắn.',
  ceiling_reached:
    'Bạn đã tới cấp cao nhất hiện có câu hỏi, nên trình độ thật có thể cao hơn.',
  not_converged: 'Các câu trả lời chưa ổn định quanh một cấp.',
  bank_exhausted: 'Đã hết câu hỏi phù hợp trước khi xác định được cấp.',
};

/** HSK rung of a level code and band: `HSK3` → 3, `HSK7_9` band 8 → 8. */
export function hskRung(code: string, band: number | null): number | null {
  if (band !== null) return band;
  const match = /^HSK(\d)/u.exec(code);
  return match ? Number(match[1]) : null;
}

export function recommendedLabel(result: PlacementResult): string {
  return result.recommendedBand === null
    ? result.recommendedLevel.name
    : `HSK ${String(result.recommendedBand)}`;
}

export function recommendedRung(result: PlacementResult): number | null {
  return hskRung(result.recommendedLevel.code, result.recommendedBand);
}

/** §5: a recommendation below the goal says so on the confirming button. */
export function applyLabel(
  result: PlacementResult,
  goalRung: number | null,
): string {
  const rung = recommendedRung(result);
  return rung !== null && goalRung !== null && rung < goalRung
    ? `Học từ ${recommendedLabel(result)} (thấp hơn mục tiêu HSK ${String(goalRung)})`
    : `Bắt đầu học ${recommendedLabel(result)}`;
}

/** `760` → `12:40`; one hour or more shows `h:mm:ss`. */
export function placementDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const two = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3_600);
  const rest = `${two(Math.floor((total % 3_600) / 60))}:${two(total % 60)}`;
  return hours > 0 ? `${String(hours)}:${rest}` : rest;
}

export function skillPercent(skill: PlacementResult['skills'][number]): number {
  return skill.answered > 0
    ? Math.min(100, Math.round((skill.correct / skill.answered) * 100))
    : 0;
}

export function skillSummary(skills: PlacementResult['skills']): string {
  return `${skills
    .map(
      (skill) =>
        `${PLACEMENT_SKILL_LABELS[skill.skill]} ${String(skill.correct)}/${String(skill.answered)} câu đúng`,
    )
    .join(', ')}.`;
}

/** The text of an answer or key, resolved against the frozen question. */
export function reviewAnswerText(
  item: Pick<PlacementReviewItem, 'type' | 'answers'>,
  answer: PlacementAnswer | PlacementCorrectAnswer | null,
): string | null {
  if (answer === null) return null;
  const optionText = (id: string) =>
    item.answers.options?.find((option) => option.id === id)?.text ?? null;
  if ('optionId' in answer) return optionText(answer.optionId);
  if ('choice' in answer) return optionText(answer.choice);
  if ('value' in answer) return answer.value ? 'Đúng' : 'Sai';
  if ('text' in answer) return answer.text;
  if ('acceptedTexts' in answer) return answer.acceptedTexts.join(' hoặc ');
  const ids = 'order' in answer ? answer.order : answer.tokenIds;
  const tokens = new Map(
    (item.answers.tokens ?? []).map((token) => [token.id, token.text]),
  );
  const parts = ids.map((id) => tokens.get(id));
  return parts.every((part) => part !== undefined) ? parts.join('') : null;
}

export type PlacementOptionState = {
  id: string;
  text: string;
  chosen: boolean;
  correct: boolean;
};

/** `mcq` and `true_false` as options with both marks; other types: null. */
export function reviewOptions(
  item: PlacementReviewItem,
): PlacementOptionState[] | null {
  const type: PlacementQuestion['type'] = item.type;
  if (type === 'true_false') {
    return [true, false].map((value) => ({
      id: String(value),
      text: value ? 'Đúng' : 'Sai',
      chosen:
        item.learnerAnswer !== null &&
        'value' in item.learnerAnswer &&
        item.learnerAnswer.value === value,
      correct:
        'value' in item.correctAnswer && item.correctAnswer.value === value,
    }));
  }
  if (type !== 'mcq') return null;
  return (item.answers.options ?? []).map((option) => ({
    id: option.id,
    text: option.text,
    chosen:
      item.learnerAnswer !== null &&
      'choice' in item.learnerAnswer &&
      item.learnerAnswer.choice === option.id,
    correct:
      'optionId' in item.correctAnswer &&
      item.correctAnswer.optionId === option.id,
  }));
}

/** The words and sums of the result, review and Hồ sơ entry (web placement-result-model, M7.7c Pha B). */
import type { PlacementAnswer } from '../api/placement-contract';
import type { PlacementCorrectAnswer, PlacementResult, PlacementReviewItem } from '../api/placement-result-contract';
import type { Level } from '../api/onboarding-contract';
import { formatDate } from '../consent/consent-model';
import { SKILL_LABELS } from './placement-model';

type Skill = PlacementResult['skills'][number];

export const CONFIDENCE_LABELS: Record<PlacementResult['confidence'], string> = {
  sufficient: 'Đủ tin cậy',
  provisional: 'Kết quả tạm',
};

export const CONFIDENCE_REASONS: Record<PlacementResult['confidenceReasons'][number], string> = {
  too_few_questions: 'Bạn mới làm ít câu nên kết quả chưa chắc chắn.',
  ceiling_reached: 'Bạn đã tới cấp cao nhất hiện có câu hỏi, nên trình độ thật có thể cao hơn.',
  not_converged: 'Các câu trả lời chưa ổn định quanh một cấp.',
  bank_exhausted: 'Đã hết câu hỏi phù hợp trước khi xác định được cấp.',
};

/** HSK rung of a level code and band: `HSK3` → 3, `HSK7_9` band 8 → 8. */
function hskRung(code: string, band: number | null): number | null {
  if (band !== null) return band;
  const match = /^HSK(\d)/u.exec(code);
  return match ? Number(match[1]) : null;
}

export const recommendedLabel = (result: PlacementResult) =>
  result.recommendedBand === null ? result.recommendedLevel.name : `HSK ${result.recommendedBand}`;

export const recommendedRung = (result: PlacementResult) => hskRung(result.recommendedLevel.code, result.recommendedBand);

export function goalRungOf(goal: PlacementResult['currentGoal'], levels: readonly Level[]): number | null {
  if (goal === null) return null;
  const level = levels.find((item) => item.id === goal.targetLevelId);
  return goal.targetBand ?? (level ? hskRung(level.code, null) : null);
}

/** §5: a recommendation below the goal says so on the confirming button. */
export function applyLabel(result: PlacementResult, goalRung: number | null): string {
  const rung = recommendedRung(result);
  return rung !== null && goalRung !== null && rung < goalRung
    ? `Học từ ${recommendedLabel(result)} (thấp hơn mục tiêu HSK ${goalRung})`
    : `Bắt đầu học ${recommendedLabel(result)}`;
}

/** `760` → `12:40`; one hour or more shows `h:mm:ss`. */
export function placementDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const two = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3_600);
  const rest = `${two(Math.floor((total % 3_600) / 60))}:${two(total % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}

export const skillPercent = (skill: Skill) => (skill.answered > 0 ? Math.min(100, Math.round((skill.correct / skill.answered) * 100)) : 0);

export const skillLine = (skill: Skill) => `${SKILL_LABELS[skill.skill]} ${skill.correct}/${skill.answered} câu đúng`;

export const skillSummary = (skills: readonly Skill[]) => `${skills.map(skillLine).join(', ')}.`;

export const RADAR_CENTRE = [160, 150] as const;

/** The point `distance` from the centre on axis `index` of `count`, the first axis pointing up. */
export function radarPoint(index: number, count: number, distance: number): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  const at = (centre: number, part: number) => Math.round((centre + distance * part) * 10) / 10;
  return [at(RADAR_CENTRE[0], Math.cos(angle)), at(RADAR_CENTRE[1], Math.sin(angle))];
}

export const resultSummary = (result: PlacementResult) =>
  `${result.atLeast ? 'Ít nhất ' : ''}${recommendedLabel(result)} · ${CONFIDENCE_LABELS[result.confidence]} · ${formatDate(result.completedAt)}`;

/** The text of an answer or key, resolved against the frozen question. */
export function reviewAnswerText(
  item: Pick<PlacementReviewItem, 'type' | 'answers'>,
  answer: PlacementAnswer | PlacementCorrectAnswer | null,
): string | null {
  if (answer === null) return null;
  const optionText = (id: string) => item.answers.options?.find((option) => option.id === id)?.text ?? null;
  if ('optionId' in answer) return optionText(answer.optionId);
  if ('choice' in answer) return optionText(answer.choice);
  if ('value' in answer) return answer.value ? 'Đúng' : 'Sai';
  if ('text' in answer) return answer.text;
  if ('acceptedTexts' in answer) return answer.acceptedTexts.join(' hoặc ');
  const ids = 'order' in answer ? answer.order : answer.tokenIds;
  const tokens = new Map((item.answers.tokens ?? []).map((token) => [token.id, token.text]));
  const parts = ids.map((id) => tokens.get(id));
  return parts.every((part) => part !== undefined) ? parts.join('') : null;
}

export type PlacementOptionState = { id: string; text: string; chosen: boolean; correct: boolean };

/** `mcq` and `true_false` as options with both marks; other types: null. */
export function reviewOptions(item: PlacementReviewItem): PlacementOptionState[] | null {
  const { learnerAnswer: given, correctAnswer: key } = item;
  if (item.type === 'true_false') {
    return [true, false].map((value) => ({
      id: String(value),
      text: value ? 'Đúng' : 'Sai',
      chosen: given !== null && 'value' in given && given.value === value,
      correct: 'value' in key && key.value === value,
    }));
  }
  if (item.type !== 'mcq') return null;
  return (item.answers.options ?? []).map((option) => ({
    id: option.id,
    text: option.text,
    chosen: given !== null && 'choice' in given && given.choice === option.id,
    correct: 'optionId' in key && key.optionId === option.id,
  }));
}

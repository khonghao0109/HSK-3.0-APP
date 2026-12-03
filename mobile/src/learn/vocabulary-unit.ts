/** Step-by-step Từ vựng unit, ported from web learner-lesson/vocabulary-unit.ts and vocabulary-unit-view.tsx (M7.7b Pha 2c). */
import type { WordDetail } from '../api/dictionary-contract';
import type { LessonWord } from '../api/lesson-content-contract';
import { allVietnamese, displayPinyin, firstVietnamese } from './pinyin';
import type { DrillStep } from './vocabulary-drills';

export type UnitWord = {
  id: number;
  hanzi: string;
  /** Display pinyin (tone marks). */
  pinyin: string;
  /** Every Vietnamese meaning joined with "; " (Q70), null when none. */
  meaning: string | null;
  firstMeaning: string | null;
  partOfSpeech: string | null;
  image: { id: number; altText: string | null } | null;
  audio: { mediaId: number } | null;
  example: { hanzi: string; pinyin: string | null; vi: string | null } | null;
};

export type WordStep =
  | { kind: 'card'; word: number }
  | { kind: 'example'; word: number }
  | { kind: 'quiz'; word: number; options: string[]; answer: number };

export type UnitStep = WordStep | DrillStep;

export function toUnitWord(word: LessonWord, detail: WordDetail | null): UnitWord {
  const example = detail?.examples[0];
  return {
    id: word.id,
    hanzi: word.hanzi,
    pinyin: displayPinyin(word),
    meaning: allVietnamese(word.meanings),
    firstMeaning: firstVietnamese(word.meanings),
    partOfSpeech: detail?.meanings.find((meaning) => meaning.vi?.trim())?.partOfSpeech?.trim() || null,
    image: word.image,
    audio: word.audio ? { mediaId: word.audio.mediaId } : null,
    // Q311: the old single Word.example only when the API has no examples.
    example: example
      ? { hanzi: example.hanzi, pinyin: example.pinyin, vi: example.vi?.trim() || null }
      : detail?.example
        ? { hanzi: detail.example, pinyin: null, vi: null }
        : null,
  };
}

const DISTRACTORS = 2;

/** Quiz options are picked and placed from the word's position in `pool` and its id, so a reopened unit asks the same question. */
export function unitSteps(
  words: readonly UnitWord[],
  pool: readonly UnitWord[],
): WordStep[] {
  return words.flatMap((word, index): WordStep[] => {
    const steps: WordStep[] = [{ kind: 'card', word: index }];
    if (word.example) steps.push({ kind: 'example', word: index });
    const correct = word.meaning;
    if (correct === null) return steps;

    const candidates = [
      ...new Set(
        pool
          .filter((other) => other.id !== word.id)
          .map((other) => other.meaning)
          .filter(
            (meaning): meaning is string => !!meaning && meaning !== correct,
          ),
      ),
    ];
    if (candidates.length === 0) return steps;

    const start = Math.max(
      0,
      pool.findIndex((other) => other.id === word.id),
    );
    const count = Math.min(DISTRACTORS, candidates.length);
    const options: string[] = [];
    for (let offset = 0; offset < count; offset += 1) {
      options.push(candidates[(start + offset) % candidates.length] ?? '');
    }
    const answer = word.id % (count + 1);
    options.splice(answer, 0, correct);
    steps.push({ kind: 'quiz', word: index, options, answer });
    return steps;
  });
}

/** Result mark of a word from its wrong answers (0 = right, undefined = no quiz). */
export function answerMark(wrong: number | undefined): { right: boolean; text: string } | null {
  if (wrong === undefined) return null;
  return wrong === 0 ? { right: true, text: 'Đúng' } : { right: false, text: `Sai ${wrong} lần` };
}

/** Percent of quiz steps answered without a mistake; null for a unit without quizzes. */
export function quizScore(steps: readonly UnitStep[], results: Readonly<Record<number, number>>): number | null {
  const quizzes = steps.filter((step) => step.kind === 'quiz').length;
  const right = Object.values(results).filter((wrong) => wrong === 0).length;
  return quizzes > 0 ? Math.round((right / quizzes) * 100) : null;
}

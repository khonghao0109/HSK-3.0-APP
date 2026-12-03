import { createHash } from 'node:crypto';

import { QuestionType, type Prisma, type Skill } from '@prisma/client';

/** §2.4: question types the exam scorer grades objectively. */
export const PLACEMENT_QUESTION_TYPES: readonly QuestionType[] = [
  QuestionType.mcq,
  QuestionType.true_false,
  QuestionType.fill_blank,
  QuestionType.arrange_sentence,
];

/** §2.4: the HSK 3.0 picture pool whose pictures live on the exam group, not the question. */
const GROUP_PICTURE_POOL_TAG = 'pm-02';
const LABEL_ONLY = /^[A-F]$/u;

export type PlacementQuestionShape = {
  type: QuestionType;
  answers: Prisma.JsonValue;
  imageId: number | null;
  tagSlugs: readonly string[];
};

/** A question shown alone must not need a picture or passage of its exam group. */
export function isSelfContainedQuestion(
  question: PlacementQuestionShape,
): boolean {
  if (question.tagSlugs.includes(GROUP_PICTURE_POOL_TAG)) return false;
  if (question.type !== QuestionType.mcq || question.imageId !== null)
    return true;
  const options = optionTexts(question.answers);
  return !(
    options.length > 0 && options.every((text) => LABEL_ONLY.test(text.trim()))
  );
}

/** Deterministic value in [0, 1) for the `index`-th draw of an attempt seed. */
export function seededUnitInterval(seed: string, index: number): number {
  const digest = createHash('sha256')
    .update(`${seed}:${String(index)}`)
    .digest();
  return digest.readUInt32BE(0) / 0x1_0000_0000;
}

export type PlacementCandidate = { id: number; skill: Skill };

/**
 * §2.4: unused in this attempt, unseen in recent attempts when possible, the
 * less-asked skill on every third question, then uniform by `random`.
 */
export function pickPlacementQuestion<T extends PlacementCandidate>(
  candidates: readonly T[],
  options: {
    usedIds: ReadonlySet<number>;
    recentIds: ReadonlySet<number>;
    /** 1-based index of the question about to be asked. */
    index: number;
    skillCounts: ReadonlyMap<Skill, number>;
    random: number;
  },
): T | null {
  const unused = [...candidates]
    .filter((c) => !options.usedIds.has(c.id))
    .sort((a, b) => a.id - b.id);
  if (unused.length === 0) return null;

  const fresh = unused.filter((c) => !options.recentIds.has(c.id));
  let pool = fresh.length > 0 ? fresh : unused;

  if (options.index % 3 === 0) {
    const count = (skill: Skill) => options.skillCounts.get(skill) ?? 0;
    const least = Math.min(...pool.map((c) => count(c.skill)));
    pool = pool.filter((c) => count(c.skill) === least);
  }
  return pool[
    Math.min(Math.floor(options.random * pool.length), pool.length - 1)
  ];
}

function optionTexts(answers: Prisma.JsonValue): string[] {
  if (
    answers === null ||
    typeof answers !== 'object' ||
    Array.isArray(answers)
  ) {
    return [];
  }
  const options = answers.options;
  if (!Array.isArray(options)) return [];
  return options.flatMap((option) =>
    option !== null &&
    typeof option === 'object' &&
    !Array.isArray(option) &&
    typeof option.text === 'string'
      ? [option.text]
      : [],
  );
}

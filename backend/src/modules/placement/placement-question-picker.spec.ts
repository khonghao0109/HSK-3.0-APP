import { QuestionType, Skill } from '@prisma/client';

import {
  isSelfContainedQuestion,
  pickPlacementQuestion,
  seededUnitInterval,
} from './placement-question-picker';

const mcq = (texts: string[], imageId: number | null = null) => ({
  type: QuestionType.mcq,
  answers: { options: texts.map((text, i) => ({ id: `o${i}`, text })) },
  imageId,
  tagSlugs: [] as string[],
});

describe('placement question picker (spec §2.4)', () => {
  describe('isSelfContainedQuestion', () => {
    it('keeps text options and label options that carry their own image', () => {
      expect(isSelfContainedQuestion(mcq(['我', '你', '他']))).toBe(true);
      expect(isSelfContainedQuestion(mcq(['A', 'B', 'C'], 12))).toBe(true);
    });

    it('drops label-only options without an image of the question (group picture pool)', () => {
      expect(isSelfContainedQuestion(mcq(['A', 'B', 'C', 'D', 'E', 'F']))).toBe(
        false,
      );
    });

    it('drops the pm-02 picture-pool tag even if the options look textual', () => {
      expect(
        isSelfContainedQuestion({
          ...mcq(['我', '你']),
          tagSlugs: ['hsk30', 'pm-02'],
        }),
      ).toBe(false);
    });

    it('keeps fill_blank, true_false and arrange_sentence', () => {
      for (const type of [
        QuestionType.fill_blank,
        QuestionType.true_false,
        QuestionType.arrange_sentence,
      ]) {
        expect(
          isSelfContainedQuestion({
            type,
            answers: {},
            imageId: null,
            tagSlugs: [],
          }),
        ).toBe(true);
      }
    });
  });

  describe('seededUnitInterval', () => {
    it('is deterministic per (seed, index) and stays in [0, 1)', () => {
      const a = seededUnitInterval('abc', 3);
      expect(seededUnitInterval('abc', 3)).toBe(a);
      expect(seededUnitInterval('abc', 4)).not.toBe(a);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThan(1);
    });
  });

  describe('pickPlacementQuestion', () => {
    const pool = [
      { id: 1, skill: Skill.reading },
      { id: 2, skill: Skill.reading },
      { id: 3, skill: Skill.writing },
    ];

    it('never repeats a question of the same attempt and returns null when none is left', () => {
      expect(
        pickPlacementQuestion(pool, {
          usedIds: new Set([1, 2, 3]),
          recentIds: new Set(),
          index: 1,
          skillCounts: new Map(),
          random: 0.5,
        }),
      ).toBeNull();
      expect(
        pickPlacementQuestion(pool, {
          usedIds: new Set([1, 3]),
          recentIds: new Set(),
          index: 1,
          skillCounts: new Map(),
          random: 0.9,
        })?.id,
      ).toBe(2);
    });

    it('prefers questions not seen in recent attempts, then falls back to them', () => {
      const options = {
        usedIds: new Set<number>(),
        index: 1,
        skillCounts: new Map(),
        random: 0,
      };
      expect(
        pickPlacementQuestion(pool, { ...options, recentIds: new Set([1, 2]) })
          ?.id,
      ).toBe(3);
      expect(
        pickPlacementQuestion(pool, {
          ...options,
          recentIds: new Set([1, 2, 3]),
        })?.id,
      ).toBe(1);
    });

    it('on every third question prefers the skill asked less so far', () => {
      const options = {
        usedIds: new Set<number>(),
        recentIds: new Set<number>(),
        random: 0,
        skillCounts: new Map([[Skill.reading, 2]]),
      };
      expect(pickPlacementQuestion(pool, { ...options, index: 3 })?.id).toBe(3);
      expect(pickPlacementQuestion(pool, { ...options, index: 2 })?.id).toBe(1);
    });

    it('is uniform over the remaining candidates sorted by id', () => {
      const options = {
        usedIds: new Set<number>(),
        recentIds: new Set<number>(),
        index: 1,
        skillCounts: new Map(),
      };
      expect(pickPlacementQuestion(pool, { ...options, random: 0 })?.id).toBe(
        1,
      );
      expect(pickPlacementQuestion(pool, { ...options, random: 0.4 })?.id).toBe(
        2,
      );
      expect(
        pickPlacementQuestion(pool, { ...options, random: 0.99 })?.id,
      ).toBe(3);
    });
  });
});

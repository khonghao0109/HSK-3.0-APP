import { ContentStatus, MediaType, Skill } from '@prisma/client';

import { publishMediaBlocker, type CmsMediaRecord } from './media-usability';

/**
 * TL-98/TL-111: the publish gate of a Test. Pure so the learner exam start path
 * (M4.2a) re-runs exactly the same checks without a second copy, and so the
 * publish behaviour stays byte-for-byte the same after the extraction.
 */
export type TestPublishBlocker = {
  code: string;
  field: string;
};

export type TestPublishBlockerQuestion = {
  id: number;
  status: ContentStatus;
  deletedAt: Date | null;
  levelId: number;
  skill: Skill;
  /** TL-129: question-level media is part of the publish gate too. */
  audioId: number | null;
  imageId: number | null;
};

/** The structural slice of `TestDetailRecord` the gate reads. */
export type TestPublishBlockerTree = {
  levelId: number;
  passScore: number | null;
  sections: Array<{
    skill: Skill;
    /** Q387/Q459: mp3 của cả phần Nghe; bắt buộc ở `listening` trừ khi mọi câu có audio riêng. */
    audioId?: number | null;
    groups: Array<{
      audioId: number | null;
      imageId: number | null;
      placements: Array<{ testQuestion: { questionId: number } }>;
    }>;
  }>;
};

export type TestPublishBlockerInput = {
  test: TestPublishBlockerTree;
  questions: TestPublishBlockerQuestion[];
  media: CmsMediaRecord[];
  levelExists: boolean;
};

export function collectTestPublishBlockers(
  input: TestPublishBlockerInput,
): TestPublishBlocker[] {
  const { test, questions, media, levelExists } = input;
  const blockers: TestPublishBlocker[] = [];
  const sectionCount = test.sections.length;
  const maxScore = 100 * sectionCount;

  if (!levelExists) {
    blockers.push({ code: 'level_not_found', field: 'levelId' });
  }
  if (sectionCount === 0) {
    blockers.push({ code: 'sections_required', field: 'sections' });
  }

  const questionsById = new Map(
    questions.map((question) => [question.id, question]),
  );
  const mediaById = new Map(media.map((item) => [item.id, item]));
  const checkMedia = (
    mediaId: number | null,
    expectedType: MediaType,
    code: string,
    field: string,
  ): void => {
    if (mediaId === null) return;
    const item = mediaById.get(mediaId) ?? null;
    if (publishMediaBlocker(item, expectedType) !== null) {
      blockers.push({ code, field });
    }
  };

  for (let i = 0; i < test.sections.length; i += 1) {
    const section = test.sections[i];
    if (!section) continue;
    const sectionField = `sections[${String(i)}]`;
    const sectionAudioId = section.audioId ?? null;
    const audioField = `${sectionField}.audioId`;
    if (section.skill !== Skill.listening) {
      if (sectionAudioId !== null) {
        blockers.push({ code: 'section_audio_not_allowed', field: audioField });
      }
    } else if (sectionAudioId === null) {
      // Q459: không có mp3 chung thì mọi câu Nghe phải có audio riêng (câu hoặc nhóm).
      const placed = section.groups.flatMap((group) =>
        group.placements.map((placement) => ({ group, placement })),
      );
      const everyQuestionHasAudio =
        placed.length > 0 &&
        placed.every(
          ({ group, placement }) =>
            group.audioId !== null ||
            (questionsById.get(placement.testQuestion.questionId)?.audioId ??
              null) !== null,
        );
      if (!everyQuestionHasAudio) {
        blockers.push({ code: 'section_audio_required', field: audioField });
      }
    } else {
      checkMedia(
        sectionAudioId,
        MediaType.audio,
        'section_audio_not_ready',
        audioField,
      );
    }
    if (section.groups.length === 0) {
      blockers.push({ code: 'section_empty', field: sectionField });
      continue;
    }
    for (let j = 0; j < section.groups.length; j += 1) {
      const group = section.groups[j];
      if (!group) continue;
      const groupField = `${sectionField}.groups[${String(j)}]`;
      if (group.placements.length === 0) {
        blockers.push({ code: 'group_empty', field: groupField });
      }
      for (let k = 0; k < group.placements.length; k += 1) {
        const placement = group.placements[k];
        if (!placement) continue;
        const questionId = placement.testQuestion.questionId;
        const question = questionsById.get(questionId);
        const questionField = `${groupField}.questionIds[${String(k)}]`;
        if (!question) {
          // A question that no longer exists cannot be evaluated further.
          blockers.push({
            code: 'question_not_published',
            field: questionField,
          });
          continue;
        }
        // H2: one question contributes every code that is true for it, so the
        // author fixes all problems in one round.
        if (
          question.deletedAt !== null ||
          question.status !== ContentStatus.published
        ) {
          blockers.push({
            code: 'question_not_published',
            field: questionField,
          });
        }
        if (question.levelId !== test.levelId) {
          blockers.push({
            code: 'question_level_mismatch',
            field: questionField,
          });
        }
        if (question.skill !== section.skill) {
          blockers.push({
            code: 'question_skill_mismatch',
            field: questionField,
          });
        }
        // TL-129: a question can carry its own audio/image; a published test
        // whose question media degraded must not start a new attempt (Q120).
        checkMedia(
          question.audioId,
          MediaType.audio,
          'question_audio_not_ready',
          questionField,
        );
        checkMedia(
          question.imageId,
          MediaType.image,
          'question_image_not_ready',
          questionField,
        );
      }
      checkMedia(
        group.audioId,
        MediaType.audio,
        'audio_not_ready',
        `${groupField}.audioId`,
      );
      checkMedia(
        group.imageId,
        MediaType.image,
        'image_not_ready',
        `${groupField}.imageId`,
      );
    }
  }

  if (test.passScore === null) {
    blockers.push({ code: 'pass_score_required', field: 'passScore' });
  } else if (test.passScore < 0 || test.passScore > maxScore) {
    blockers.push({
      code: 'pass_score_out_of_range',
      field: 'passScore',
    });
  }
  return blockers;
}

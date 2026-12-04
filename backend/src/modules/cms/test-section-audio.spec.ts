import { Skill } from '@prisma/client';

import { keepSectionAudio } from './test-authoring.service';

const section = (skill: Skill, audioId?: number | null) => ({
  skill,
  title: 'Phần',
  groups: [],
  ...(audioId === undefined ? {} : { audioId }),
});

describe('keepSectionAudio (Q387)', () => {
  const current = [
    { skill: Skill.listening, audioId: 10 },
    { skill: Skill.reading, audioId: null },
    { skill: Skill.listening, audioId: 11 },
  ];
  const audios = (sections: ReturnType<typeof section>[]) =>
    keepSectionAudio(sections, current).map((s) => s.audioId);

  it('keeps each listening section its own audio when the key is omitted', () => {
    expect(
      audios([
        section(Skill.listening),
        section(Skill.reading),
        section(Skill.listening),
      ]),
    ).toEqual([10, undefined, 11]);
  });

  it('lets an explicit value or null win', () => {
    expect(
      audios([section(Skill.listening, null), section(Skill.listening, 12)]),
    ).toEqual([null, 12]);
  });
});

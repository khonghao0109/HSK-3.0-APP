/**
 * "Đơn vị học" rows of a lesson, as on the web (frontend learner-lesson/lesson-sections.ts,
 * PO 20/11/2026): one unit per vocabulary, grammar and key text topic, then one Kiểm tra
 * holding every exercise. Unknown topic types stay hidden.
 */

type Status = 'not_started' | 'learning' | 'done';
type Exercise = { latestAttempt: unknown };

export type UnitsInput = {
  topics: readonly {
    id: number;
    title: string;
    subtitle: string | null;
    type: string;
    orderIndex: number;
    content: unknown;
    progress: { status: Status; completionPercent: number };
    exercises: readonly Exercise[];
  }[];
  standaloneExercises: readonly Exercise[];
  words: readonly { hanzi: string; topicId: number | null }[];
};

export type UnitKind = 'vocabulary' | 'grammar' | 'key_text' | 'quiz';
export type LessonUnit = {
  key: string;
  kind: UnitKind;
  /** null for Kiểm tra, which merges several topics. */
  topicId: number | null;
  title: string;
  meta: string;
  metaIsChinese: boolean;
  percent: number;
  done: boolean;
  locked: boolean;
};

/** lesson-units.html `.lu-badge`. */
export const UNIT_BADGES: Record<UnitKind, string> = { vocabulary: '词', grammar: '语', key_text: '文', quiz: '测' };

const PREVIEW_WORDS = 4;
export const QUIZ_LOCKED_META = 'Mở khi xong các đơn vị trên';
/** Only a done unit reads 100% (it shows Xong instead). */
const unfinished = (value: number) => Math.min(99, Math.max(0, Math.round(value)));

export function lessonUnits(input: UnitsInput, lessonLocked: boolean): LessonUnit[] {
  const topics = [...input.topics].sort((a, b) => a.orderIndex - b.orderIndex || a.id - b.id);
  const grammarTotal = topics.filter((topic) => topic.type === 'grammar').length;
  const units: LessonUnit[] = [];
  const quizTopics: UnitsInput['topics'][number][] = [];
  let quizIndex: number | null = null;
  let vocabulary = 0;
  let grammar = 0;

  for (const topic of topics) {
    if (topic.type === 'quiz') {
      quizIndex ??= units.length;
      quizTopics.push(topic);
      continue;
    }
    const done = !lessonLocked && topic.progress.status === 'done';
    const base = {
      key: `topic-${topic.id}`,
      topicId: topic.id,
      percent: done ? 100 : unfinished(topic.progress.completionPercent),
      done,
      locked: lessonLocked,
      metaIsChinese: false,
    };
    if (topic.type === 'vocabulary') {
      vocabulary += 1;
      const preview = input.words.filter((word) => word.topicId === topic.id).slice(0, PREVIEW_WORDS).map((word) => word.hanzi);
      units.push({
        ...base,
        kind: 'vocabulary',
        title: `Từ vựng ${vocabulary}`,
        ...(preview.length > 0 ? { meta: preview.join(' · '), metaIsChinese: true } : { meta: topic.subtitle?.trim() || topic.title }),
      });
    } else if (topic.type === 'grammar' || topic.type === 'key_text') {
      if (topic.type === 'grammar') grammar += 1;
      const title = topic.type === 'key_text' ? 'Bài khoá' : grammarTotal > 1 ? `Ngữ pháp ${grammar}` : 'Ngữ pháp';
      units.push({ ...base, kind: topic.type, title, meta: topic.title });
    }
  }

  const exercises = [...topics.flatMap((topic) => topic.exercises), ...input.standaloneExercises];
  if (exercises.length > 0) {
    const attempted = exercises.filter((exercise) => exercise.latestAttempt !== null).length;
    const done = !lessonLocked && attempted === exercises.length && quizTopics.every((topic) => topic.progress.status === 'done');
    const position = quizIndex ?? units.length;
    const waiting = units.slice(0, position).some((unit) => !unit.done);
    units.splice(position, 0, {
      key: 'quiz',
      kind: 'quiz',
      topicId: null,
      title: 'Kiểm tra',
      meta: !lessonLocked && waiting ? QUIZ_LOCKED_META : `${exercises.length} bài tập`,
      metaIsChinese: false,
      percent: done ? 100 : unfinished((attempted / exercises.length) * 100),
      done,
      locked: lessonLocked || waiting,
    });
  }
  return units;
}

/** The open unit after `topicId`, for "Đơn vị tiếp"; null at the end or when it is locked. */
export function nextUnit(units: readonly LessonUnit[], topicId: number): LessonUnit | null {
  const at = units.findIndex((unit) => unit.topicId === topicId);
  const next = at >= 0 ? units[at + 1] : undefined;
  return next && !next.locked ? next : null;
}

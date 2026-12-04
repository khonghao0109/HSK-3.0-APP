/**
 * A Từ vựng unit as the web runs it (vocabulary-unit-flow): per word card → câu ví dụ → chọn nghĩa,
 * then the review drills; nothing is written until the end screen, which the caller shows.
 */
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import type { LessonWord } from '../api/lesson-content-contract';
import { useLessonAudio } from '../audio/lesson-audio';
import type { StrokeCache } from '../learn/stroke-data';
import { useResource } from '../learn/use-resource';
import { loadWordDetails } from '../learn/vocabulary-data';
import { unitDrills } from '../learn/vocabulary-drills';
import { quizScore, toUnitWord, unitSteps, type UnitStep, type UnitWord } from '../learn/vocabulary-unit';
import { space } from '../theme/tokens';
import { Button } from './button';
import { DrillView } from './drill-steps';
import { FeedbackCard } from './feedback-card';
import { FlowHeader } from './flow-header';
import { ScreenState } from './screen-state';
import { focusForScreenReader } from './screen-reader-focus';
import { useAnnounce } from './use-announce';
import { ExampleCard, MeaningQuiz, PracticeBar, StudyCard } from './vocabulary-steps';
import { SaveForReview, VocabularySummary } from './vocabulary-result';

type Props = {
  title: string;
  /** Every word of the lesson: distractors come from all of them (web). */
  lessonWords: LessonWord[];
  topicId: number;
  onExit: () => void;
  renderEnd: (summary: ReactNode, footer: ReactNode) => ReactNode;
};

export function VocabularyFlow(props: Props) {
  const { data, status, retry } = useResource(async (session) => {
    const details = await loadWordDetails(session, props.lessonWords.map((word) => word.id));
    const pool = props.lessonWords.map((word, index) => toUnitWord(word, details[index] ?? null));
    const words = pool.filter((_, index) => props.lessonWords[index]?.topicId === props.topicId);
    const steps: UnitStep[] = [...unitSteps(words, pool), ...unitDrills(words, pool)];
    return { words, steps };
  });
  if (!data) return <ScreenState status={status} onRetry={retry} />;
  return <Steps {...props} words={data.words} steps={data.steps} />;
}

function Steps({ title, words, steps: all, onExit, renderEnd }: Props & { words: UnitWord[]; steps: UnitStep[] }) {
  // No zh voice, no "nghe rồi sắp xếp" (web). It is the last drill, so a late voice moves no earlier step.
  const { voice } = useLessonAudio();
  const steps = voice === 'ready' ? all : all.filter((item) => item.kind !== 'listen');
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  // Wrong answers per word index; only the quizzes write it.
  const [results, setResults] = useState<Record<number, number>>({});
  const [strokes] = useState<StrokeCache>(() => new Map());
  const textHeading = useRef<ComponentRef<typeof Text>>(null);
  const viewHeading = useRef<ComponentRef<typeof View>>(null);
  const moved = useRef(false);
  // Focus follows the step after a press, not on first render (web).
  useEffect(() => (moved.current ? focusForScreenReader(textHeading.current ?? viewHeading.current) : undefined), [index]);

  const step = steps[index];
  const word = step && 'word' in step ? words[step.word] : undefined;
  const correct = step?.kind === 'quiz' && picked === step.answer;
  const meaning = (word?.meaning ?? '').replaceAll('; ', ', ');
  const feedback =
    step?.kind === 'quiz' && picked !== null && word
      ? {
          title: correct ? 'Chính xác' : 'Chưa đúng',
          text: correct ? `${word.hanzi} ${word.pinyin} nghĩa là ${meaning}.` : `Đáp án đúng: ${word.hanzi} ${word.pinyin} là ${meaning}.`,
        }
      : null;
  useAnnounce(feedback ? `${feedback.title}. ${feedback.text}` : null);
  const goOn = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    return picked !== null ? focusForScreenReader(goOn.current) : undefined;
  }, [picked]);

  if (!step) {
    return (
      <>
        {renderEnd(
          <VocabularySummary score={quizScore(steps, results)} words={words} results={results} />,
          <SaveForReview wordIds={words.map((item) => item.id)} />,
        )}
      </>
    );
  }
  const go = () => {
    moved.current = true;
    setPicked(null);
    setIndex((value) => value + 1);
  };
  const shown = index + 1;
  const drills = steps.filter((item) => !('word' in item));
  return (
    <View style={styles.flex}>
      <FlowHeader
        title={title}
        exitLabel="Thoát về bài học"
        onExit={onExit}
        shown={shown}
        total={steps.length}
        countLabel={`Bước ${shown} trên ${steps.length}`}
        progressLabel="Tiến độ đơn vị"
        value={Math.round((shown / steps.length) * 100)}
      />
      {!('word' in step) ? (
        <DrillView key={index} step={step} place={drills.indexOf(step) + 1} count={drills.length} headingRef={textHeading} onNext={go} />
      ) : word ? (
        <View key={index} style={styles.flex}>
          <ScrollView contentContainerStyle={styles.main}>
            {step.kind === 'card' ? <StudyCard word={word} headingRef={textHeading} /> : null}
            {step.kind === 'example' ? <ExampleCard word={word} headingRef={viewHeading} /> : null}
            {step.kind === 'quiz' ? (
              <MeaningQuiz
                word={word}
                step={step}
                picked={picked}
                headingRef={textHeading}
                onPick={(choice) => {
                  if (picked !== null) return;
                  setPicked(choice);
                  setResults((previous) => ({ ...previous, [step.word]: (previous[step.word] ?? 0) + (choice === step.answer ? 0 : 1) }));
                }}
              />
            ) : null}
          </ScrollView>
          <View style={[styles.foot, step.kind !== 'quiz' && styles.footSheet]}>
            {step.kind === 'quiz' ? (
              <>
                <View accessibilityLiveRegion="polite">
                  {feedback ? <FeedbackCard unit tone={correct ? 'right' : 'wrong'} title={feedback.title} text={feedback.text} /> : null}
                </View>
                {feedback ? <Button ref={goOn} label="Tiếp tục" size="md" onPress={go} /> : null}
              </>
            ) : (
              <PracticeBar word={word} sentence={step.kind === 'example'} strokes={step.kind === 'card' ? strokes : null} onNext={go} />
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  main: { padding: space[4], paddingBottom: space[6], gap: space[4] },
  foot: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[2] },
  // The recording sheet keeps its full height while it fits, the step above it scrolls; taller than
  // this, its own scroll takes over. The quiz footer has nothing that scrolls, so it is never capped.
  footSheet: { maxHeight: '75%' },
});

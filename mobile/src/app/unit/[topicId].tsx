/**
 * One "Đơn vị học" of a lesson, step by step (web topic-unit-flow / vocabulary-unit-flow, M7.7b Pha 2a):
 * Từ vựng = one card per word (vu-card), Ngữ pháp = one card per point (grammar-point),
 * Bài khoá = the whole text (key-text). Then the unit's unanswered questions (Pha 2b), then the result
 * (unit-complete), which saves the topic as done. The vocabulary drills belong to Pha 2c.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { LessonAudioProvider } from '../../audio/lesson-audio';
import { askConsentIfRequired } from '../../auth/app-session';
import { useSession } from '../../auth/session-context';
import { firstPendingIndex, orderExercises } from '../../learn/exercise-model';
import { completeTopic, isExercisesRequired, loadLesson } from '../../learn/lesson-progress';
import { lessonUnits, nextUnit, type LessonUnit } from '../../learn/lesson-units';
import { backToLesson } from '../../learn/navigation';
import { topicBlocks, unitBlocks } from '../../learn/topic-blocks';
import { useResource } from '../../learn/use-resource';
import { color, font, fontSize, radius, semantic, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { ExercisePlayer } from '../../ui/exercise-player';
import { FlowHeader } from '../../ui/flow-header';
import { openUnit } from '../../ui/lesson-units-list';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { GrammarCard, KeyText, WordCard, WordList } from '../../ui/unit-blocks';
import { useAnnounce } from '../../ui/use-announce';

type Loaded = NonNullable<Awaited<ReturnType<typeof loadLesson>>>;

export default function UnitScreen() {
  const params = useLocalSearchParams<{ topicId: string; lessonId: string }>();
  const topicId = Number(params.topicId);
  const lessonId = Number(params.lessonId);
  const { data, status, retry } = useResource((session) => loadLesson(session, lessonId));

  let content;
  if (status !== 'ready') content = <ScreenState status={status} onRetry={retry} />;
  else {
    const unit = data ? lessonUnits({ ...data.activity, words: data.words }, data.activity.state === 'locked').find((u) => u.topicId === topicId) : undefined;
    content =
      data && unit && !unit.locked ? (
        <UnitFlow key={topicId} data={data} unit={unit} lessonId={lessonId} />
      ) : (
        <StateBlock icon="book-open" title="Không mở được đơn vị học" text="Đơn vị này không tồn tại hoặc chưa mở.">
          <Button label="Về bài" variant="outline" size="md" onPress={() => backToLesson(lessonId)} />
        </StateBlock>
      );
  }
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <LessonAudioProvider>{content}</LessonAudioProvider>
    </SafeAreaView>
  );
}

function UnitFlow({ data, unit, lessonId }: { data: Loaded; unit: LessonUnit; lessonId: number }) {
  const session = useSession();
  const topic = data.activity.topics.find((t) => t.id === unit.topicId);
  const [index, setIndex] = useState(0);
  // The questions of this unit; read again when the save finds one published meanwhile.
  const [practice, setPractice] = useState(() => ({
    exercises: topic ? orderExercises([topic], []) : [],
    notStarted: data.activity.progress.status === 'not_started',
    round: 0,
    done: false,
  }));
  if (!topic) return null;
  const title = `${unit.title} · ${data.activity.lesson.title}`;
  const words = data.words.filter((word) => word.topicId === topic.id);
  const points = unit.kind === 'grammar' ? unitBlocks('grammar', topic.content) : [];
  // A Bài khoá, or an old grammar topic with only text blocks (the web shows those on its Ngữ pháp page, Q175).
  const passage = unit.kind === 'key_text' || (unit.kind === 'grammar' && points.length === 0) ? unitBlocks('key_text', topic.content) : [];
  // Such an old topic may also list the lesson's words (web legacy page).
  const listsWords =
    unit.kind !== 'vocabulary' &&
    points.length === 0 &&
    !(unit.kind === 'key_text' && passage.length > 0) &&
    topicBlocks(topic.content).some((block) => block.kind === 'vocabulary_list');
  const wordList = listsWords ? data.words : [];
  const isGrammar = points.length > 0;
  const isPassage = passage.length > 0 || wordList.length > 0;
  const total = unit.kind === 'vocabulary' ? words.length : isPassage ? 1 : points.length;
  const start = firstPendingIndex(practice.exercises);
  const pending = !practice.done && start < practice.exercises.length;

  // Nothing to show or answer: the learner marks it done, opening it writes nothing.
  if (total === 0 && practice.exercises.length === 0) return <EmptyUnit lessonId={lessonId} topicId={topic.id} done={unit.done} />;

  if (index >= total) {
    if (pending) {
      return (
        <ExercisePlayer
          key={practice.round}
          lessonId={lessonId}
          exercises={practice.exercises}
          startIndex={start}
          needsStart={practice.notStarted}
          onFinished={() => setPractice((value) => ({ ...value, notStarted: false, done: true }))}
          onExit={() => backToLesson(lessonId)}
        />
      );
    }
    // The next unit as it will be once this one is done (web topic-unit-view.tsx).
    const topics = data.activity.topics.map((item) =>
      item.id === topic.id ? { ...item, progress: { status: 'done' as const, completionPercent: 100 } } : item,
    );
    const units = lessonUnits({ ...data.activity, topics, words: data.words }, false);
    const doMissing = async () => {
      const fresh = await loadLesson(session, lessonId);
      const again = fresh?.activity.topics.find((item) => item.id === topic.id);
      if (!fresh || !again) return backToLesson(lessonId);
      const exercises = orderExercises([again], []);
      // With nothing left unanswered the result mounts again and retries the save.
      setPractice((value) => ({
        exercises,
        notStarted: fresh.activity.progress.status === 'not_started',
        round: value.round + 1,
        done: firstPendingIndex(exercises) >= exercises.length,
      }));
    };
    return (
      <UnitResult key={practice.round} title={title} lessonId={lessonId} topicId={topic.id} next={nextUnit(units, topic.id)} onMissing={doMissing} />
    );
  }
  const shown = index + 1;
  return (
    <View style={styles.flex}>
      <FlowHeader
        title={title}
        exitLabel="Thoát về bài học"
        onExit={() => backToLesson(lessonId)}
        shown={shown}
        total={total}
        countLabel={`Bước ${shown} trên ${total}`}
        progressLabel="Tiến độ đơn vị"
        value={Math.round((shown / total) * 100)}
      />
      <ScrollView contentContainerStyle={styles.main}>
        {unit.kind === 'vocabulary' && words[index] ? <WordCard word={words[index]} /> : null}
        {isGrammar && points[index] ? <GrammarCard point={points[index]} index={index} total={points.length} /> : null}
        {passage.length > 0 ? <KeyText blocks={passage} /> : null}
        {wordList.length > 0 ? <WordList words={wordList} /> : null}
      </ScrollView>
      <View style={styles.foot}>
        {isGrammar || isPassage ? (
          <Button label="Về bài" variant="outline" size="md" style={styles.flex} onPress={() => backToLesson(lessonId)} />
        ) : null}
        <Button
          label={isGrammar ? 'Đã hiểu' : isPassage ? 'Hoàn thành' : 'Tiếp'}
          size="md"
          trailing={isGrammar || isPassage ? 'check' : 'arrow-right'}
          style={styles.flex}
          onPress={() => setIndex((value) => value + 1)}
        />
      </View>
    </View>
  );
}

const MARK_FAILED = 'Chưa lưu được. Bạn thử lại nhé.';
const SAVE_FAILED = 'Chưa lưu được tiến độ.';
const QUESTIONS_LEFT = 'Đơn vị này còn bài tập chưa làm.';
const READ_FAILED = 'Chưa mở được bài tập. Vui lòng thử lại.';

/** A unit with neither content nor questions (web legacy page, "Đánh dấu đã học"). */
function EmptyUnit({ lessonId, topicId, done }: { lessonId: number; topicId: number; done: boolean }) {
  const session = useSession();
  const [save, setSave] = useState<'idle' | 'saving' | 'saved' | 'failed'>(done ? 'saved' : 'idle');
  const sending = useRef(false);
  const mark = () => {
    if (sending.current) return;
    sending.current = true;
    setSave('saving');
    completeTopic(session, lessonId, topicId).then(
      () => setSave('saved'),
      (error: unknown) => {
        askConsentIfRequired(error);
        sending.current = false;
        setSave('failed');
      },
    );
  };
  useAnnounce(save === 'saved' && !done ? 'Đã học xong' : save === 'failed' ? MARK_FAILED : null);
  return (
    <View style={styles.empty}>
      <StateBlock icon="book-open" title="Đơn vị này chưa có nội dung" text="Bạn có thể quay lại bài học.">
        <View accessibilityLiveRegion="polite" style={styles.emptySave}>
          {save === 'saved' ? <Text style={styles.savedText}>Đã học xong</Text> : null}
          {save === 'failed' ? (
            <Text accessibilityRole="alert" style={styles.failedText}>
              {MARK_FAILED}
            </Text>
          ) : null}
        </View>
        {save !== 'saved' ? <Button label="Đánh dấu đã xong" size="md" disabled={save === 'saving'} onPress={mark} /> : null}
        <Button label="Về bài" variant="outline" size="md" onPress={() => backToLesson(lessonId)} />
      </StateBlock>
    </View>
  );
}

type Save = 'saving' | 'saved' | 'failed' | 'exercises';

/** unit-complete.html: saves the topic once; "Về bài" and "Đơn vị tiếp" wait for the save. */
export function UnitResult({
  title,
  lessonId,
  topicId,
  next,
  onMissing,
}: {
  title: string;
  lessonId: number;
  topicId: number;
  next: LessonUnit | null;
  /** Reads the unit again and opens its unanswered questions. */
  onMissing: () => Promise<void>;
}) {
  const session = useSession();
  const [save, setSave] = useState<Save>('saving');
  const [attempt, setAttempt] = useState(0);
  const [reading, setReading] = useState<'idle' | 'busy' | 'failed'>('idle');
  // One write per attempt, even if the effect runs twice.
  const sent = useRef(-1);
  useEffect(() => {
    if (sent.current === attempt) return;
    sent.current = attempt;
    setSave('saving');
    completeTopic(session, lessonId, topicId).then(
      () => setSave('saved'),
      (error: unknown) => {
        askConsentIfRequired(error);
        setSave(isExercisesRequired(error) ? 'exercises' : 'failed');
      },
    );
  }, [attempt, session, lessonId, topicId]);
  useAnnounce(save === 'failed' ? SAVE_FAILED : reading === 'failed' ? READ_FAILED : save === 'exercises' ? QUESTIONS_LEFT : null);
  const busy = save === 'saving';
  // The button that had the screen reader's focus is gone: it goes to the result's title (web).
  const heading = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => {
    if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
  }, []);
  // The navy result fills the safe areas too (unit-complete.html has no cream strips).
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.result, { marginTop: -insets.top, marginBottom: -insets.bottom, paddingTop: insets.top + space[5], paddingBottom: insets.bottom + space[5] }]}>
      <StatusBar style="light" />
      <Text style={styles.kicker}>Bạn đã hoàn thành đơn vị học</Text>
      <Text ref={heading} accessibilityRole="header" style={styles.resultTitle}>
        {title}
      </Text>
      {save === 'failed' ? (
        <View style={styles.failed} accessibilityRole="alert">
          <Text style={styles.failedText}>{SAVE_FAILED}</Text>
          <Button label="Thử lại" size="md" variant="outline" onPress={() => setAttempt((value) => value + 1)} />
        </View>
      ) : null}
      {/* A question published while the unit was open: the backend wants it answered first. */}
      {save === 'exercises' ? (
        <View style={styles.failed}>
          <Text accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.failedText}>
            {QUESTIONS_LEFT}
          </Text>
          {reading === 'failed' ? (
            <Text accessibilityLiveRegion="polite" style={styles.failedText}>
              {READ_FAILED}
            </Text>
          ) : null}
          <Button
            label="Làm bài tập còn thiếu"
            size="md"
            variant="outline"
            disabled={reading === 'busy'}
            onPress={() => {
              setReading('busy');
              onMissing().catch((error: unknown) => {
                askConsentIfRequired(error);
                setReading('failed');
              });
            }}
          />
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button
          label="Về bài"
          size="md"
          variant="outline"
          disabled={busy}
          style={[styles.flex, styles.resultBtn]}
          onPress={() => backToLesson(lessonId)}
        />
        {next && save !== 'exercises' ? (
          <Button
            label="Đơn vị tiếp"
            size="md"
            trailing="arrow-right"
            disabled={busy}
            style={[styles.flex, styles.resultBtn]}
            onPress={() => {
              router.back();
              openUnit(lessonId, next);
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  flex: { flex: 1 },
  main: { padding: space[4], paddingBottom: space[6], gap: space[4] },
  foot: { flexDirection: 'row', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3] },
  empty: { flex: 1, justifyContent: 'center' },
  emptySave: { alignSelf: 'center', alignItems: 'center' },
  savedText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: color.jade800 },
  result: { flex: 1, backgroundColor: color.navy900, padding: space[5], justifyContent: 'center', gap: space[3] },
  kicker: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: '#ffffff' },
  resultTitle: { fontFamily: font.sansBold, fontSize: 19.5, color: '#ffffff' },
  failed: { gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: color.red100 },
  failedText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.alertErrorText },
  actions: { flexDirection: 'row', gap: space[3], marginTop: space[4] },
  resultBtn: { minHeight: 48, borderRadius: 10 },
});

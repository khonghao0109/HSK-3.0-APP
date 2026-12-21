/**
 * One "Đơn vị học" of a lesson, step by step (web topic-unit-flow / vocabulary-unit-flow):
 * Từ vựng = card, câu ví dụ, chọn nghĩa and review drills per vocabulary-unit-flow (Pha 2c),
 * Ngữ pháp = one card per point (grammar-point), Bài khoá = the whole text (key-text). Then the unit's
 * unanswered questions (Pha 2b), then the result (unit-complete), which saves the topic as done.
 */
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LessonAudioProvider } from '../../audio/lesson-audio';
import { askConsentIfRequired } from '../../auth/app-session';
import { useSession } from '../../auth/session-context';
import { firstPendingIndex, orderExercises } from '../../learn/exercise-model';
import { completeTopic, loadLesson } from '../../learn/lesson-progress';
import { lessonUnits, nextUnit, type LessonUnit } from '../../learn/lesson-units';
import { backToLesson } from '../../learn/navigation';
import { topicBlocks, unitBlocks } from '../../learn/topic-blocks';
import { useResource } from '../../learn/use-resource';
import { makeStyles } from '../../theme/theme';
import { font, fontSize, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { ExercisePlayer } from '../../ui/exercise-player';
import { FlowHeader } from '../../ui/flow-header';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { GrammarCard, KeyText, WordList } from '../../ui/unit-blocks';
import { UnitResult } from '../../ui/unit-result';
import { useAnnounce } from '../../ui/use-announce';
import { VocabularyFlow } from '../../ui/vocabulary-flow';

type Loaded = NonNullable<Awaited<ReturnType<typeof loadLesson>>>;

export default function UnitScreen() {
  const styles = useStyles();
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
      <StatusBar style="auto" />
      <LessonAudioProvider>{content}</LessonAudioProvider>
    </SafeAreaView>
  );
}

function UnitFlow({ data, unit, lessonId }: { data: Loaded; unit: LessonUnit; lessonId: number }) {
  const styles = useStyles();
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

  const end = (summary?: ReactNode, footer?: ReactNode) => {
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
      <UnitResult
        key={practice.round}
        title={title}
        lessonId={lessonId}
        topicId={topic.id}
        next={nextUnit(units, topic.id)}
        onMissing={doMissing}
        summary={summary}
        footer={footer}
      />
    );
  };

  if (unit.kind === 'vocabulary' && words.length > 0) {
    return <VocabularyFlow title={title} lessonWords={data.words} topicId={topic.id} onExit={() => backToLesson(lessonId)} renderEnd={end} />;
  }
  if (index >= total) return end();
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
        {isGrammar && points[index] ? <GrammarCard point={points[index]} index={index} total={points.length} /> : null}
        {passage.length > 0 ? <KeyText blocks={passage} /> : null}
        {wordList.length > 0 ? <WordList words={wordList} /> : null}
      </ScrollView>
      <View style={styles.foot}>
        <Button label="Về bài" variant="outline" size="md" style={styles.flex} onPress={() => backToLesson(lessonId)} />
        <Button
          label={isGrammar ? 'Đã hiểu' : 'Hoàn thành'}
          size="md"
          trailing="check"
          style={styles.flex}
          onPress={() => setIndex((value) => value + 1)}
        />
      </View>
    </View>
  );
}

const MARK_FAILED = 'Chưa lưu được. Bạn thử lại nhé.';

/** A unit with neither content nor questions (web legacy page, "Đánh dấu đã học"). */
function EmptyUnit({ lessonId, topicId, done }: { lessonId: number; topicId: number; done: boolean }) {
  const styles = useStyles();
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
        <View style={styles.emptySave}>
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

const useStyles = makeStyles(({ color, semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  flex: { flex: 1 },
  main: { padding: space[4], paddingBottom: space[6], gap: space[4] },
  foot: { flexDirection: 'row', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3] },
  empty: { flex: 1, justifyContent: 'center' },
  emptySave: { alignSelf: 'center', alignItems: 'center' },
  savedText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: color.jade800 },
  failedText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.alertErrorText },
}));

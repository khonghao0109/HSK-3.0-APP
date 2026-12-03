/**
 * Kiểm tra of a lesson (web /learn/lessons/:id/practice, M7.7b Pha 2b): every exercise, from the
 * first unanswered one. After the last one the open topics are closed and the lesson completed (Q58);
 * opening it with every question answered does the same. Score and "Bài tiếp theo" are Pha 2c.
 */
import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { LessonActivity } from '../../api/lesson-content-contract';
import { LessonAudioProvider } from '../../audio/lesson-audio';
import { askConsentIfRequired } from '../../auth/app-session';
import { useSession } from '../../auth/session-context';
import { ApiError } from '../../auth/session';
import { firstPendingIndex, orderExercises } from '../../learn/exercise-model';
import { completeTopic, finishLesson, readActivity } from '../../learn/lesson-progress';
import { lessonUnits, QUIZ_LOCKED_META } from '../../learn/lesson-units';
import { backToLesson } from '../../learn/navigation';
import { useResource } from '../../learn/use-resource';
import { font, fontSize, semantic, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { ExercisePlayer } from '../../ui/exercise-player';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { useAnnounce } from '../../ui/use-announce';

export default function QuizScreen() {
  const lessonId = Number(useLocalSearchParams<{ lessonId: string }>().lessonId);
  const { data, status, retry } = useResource((session) =>
    readActivity(session, lessonId).catch((error: unknown) => {
      if (error instanceof ApiError && error.status === 404) return 'missing' as const;
      throw error;
    }),
  );
  const closed = (text: string, action?: React.JSX.Element) => (
    <View style={styles.center}>
      <StateBlock icon="file-text" title="Kiểm tra" text={text}>
        {action}
        <Button label="Về bài học" variant="outline" size="md" onPress={() => backToLesson(lessonId)} />
      </StateBlock>
    </View>
  );

  let content;
  if (status !== 'ready' || !data) content = <ScreenState status={status} onRetry={retry} />;
  else if (data === 'missing') content = closed('Không tìm thấy bài học này.');
  else content = <Quiz key={lessonId} lessonId={lessonId} activity={data} closed={closed} />;
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <LessonAudioProvider>{content}</LessonAudioProvider>
    </SafeAreaView>
  );
}

function Quiz({
  lessonId,
  activity,
  closed,
}: {
  lessonId: number;
  activity: LessonActivity;
  closed: (text: string, action?: React.JSX.Element) => React.JSX.Element;
}) {
  const session = useSession();
  const exercises = orderExercises(activity.topics, activity.standaloneExercises);
  const start = firstPendingIndex(exercises);
  const units = lessonUnits({ ...activity, words: [] }, activity.state === 'locked');
  const quiz = units.find((unit) => unit.kind === 'quiz');
  const [finished, setFinished] = useState(() => exercises.length > 0 && start >= exercises.length);
  // Topic closes in flight: completing the lesson waits for them. A failed one is closed again there.
  const closing = useRef<Promise<unknown>>(Promise.resolve());
  const closeTopic = (topicId: number) => {
    closing.current = closing.current.then(() => completeTopic(session, lessonId, topicId)).catch(() => undefined);
  };

  if (activity.state === 'locked') return closed('Hoàn thành bài trước để mở khoá.');
  // The same lock as the units list (the web page only locks with the lesson); the activity is read
  // once, so a run never locks itself.
  if (quiz?.locked) return closed(quiz.meta);
  if (!quiz && !units.every((unit) => unit.done)) return closed(QUIZ_LOCKED_META);
  if (finished) return <LessonResult lessonId={lessonId} title={activity.lesson.title} ready={() => closing.current} />;
  if (!quiz) {
    return closed(
      'Bài học này chưa có bài tập.',
      activity.progress.status === 'done' ? undefined : <Button label="Hoàn thành bài học" size="md" onPress={() => setFinished(true)} />,
    );
  }
  return (
    <ExercisePlayer
      lessonId={lessonId}
      exercises={exercises}
      startIndex={start}
      needsStart={activity.progress.status === 'not_started'}
      onTopicDone={closeTopic}
      onFinished={() => setFinished(true)}
      onExit={() => backToLesson(lessonId)}
    />
  );
}

const RESULT_FAILED = 'Chưa lưu được kết quả bài học. Vui lòng thử lại.';

/** Saves the finished lesson, then says so. */
function LessonResult({ lessonId, title, ready }: { lessonId: number; title: string; ready: () => Promise<unknown> }) {
  const session = useSession();
  const [save, setSave] = useState<'saving' | 'saved' | 'failed'>('saving');
  const sending = useRef(false);
  const run = useCallback(() => {
    if (sending.current) return;
    sending.current = true;
    setSave('saving');
    ready()
      .then(() => finishLesson(session, lessonId))
      .then(
        () => setSave('saved'),
        (error: unknown) => {
          askConsentIfRequired(error);
          setSave('failed');
        },
      )
      .finally(() => {
        sending.current = false;
      });
  }, [ready, session, lessonId]);
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    run();
  }, [run]);
  useAnnounce(save === 'saved' ? 'Đã hoàn thành bài học' : save === 'failed' ? RESULT_FAILED : null);
  return (
    <View style={styles.center} accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" style={styles.title}>
        {save === 'saved' ? 'Đã hoàn thành bài học' : 'Bạn đã làm xong phần luyện tập'}
      </Text>
      <Text style={styles.text}>{title}</Text>
      {save === 'saving' ? <Text style={styles.text}>Đang lưu kết quả bài học…</Text> : null}
      {save === 'failed' ? (
        <>
          <Text accessibilityRole="alert" style={styles.text}>
            {RESULT_FAILED}
          </Text>
          <Button label="Thử lại" size="md" onPress={run} />
        </>
      ) : null}
      <Button label="Về bài học" size="md" variant="outline" disabled={save === 'saving'} onPress={() => backToLesson(lessonId)} />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  center: { flex: 1, justifyContent: 'center', padding: space[5], gap: space[3] },
  title: { fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong, textAlign: 'center' },
  text: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted, textAlign: 'center' },
});

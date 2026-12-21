/**
 * Kiểm tra of a lesson (web /learn/lessons/:id/practice, M7.7b Pha 2b): every exercise, from the
 * first unanswered one. After the last one the open topics are closed and the lesson completed (Q58);
 * opening it with every question answered does the same. Then the completion screen (lesson-complete).
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestJson } from '../../api/client';
import { parseLearningPath } from '../../api/learning-contract';
import type { LessonActivity } from '../../api/lesson-content-contract';
import { LessonAudioProvider } from '../../audio/lesson-audio';
import { askConsentIfRequired } from '../../auth/app-session';
import { useSession } from '../../auth/session-context';
import { ApiError } from '../../auth/session';
import { firstPendingIndex, orderExercises } from '../../learn/exercise-model';
import { levelLabel } from '../../learn/format';
import { nextStepAfter } from '../../learn/lesson-complete';
import { completeTopic, finishLesson, readActivity } from '../../learn/lesson-progress';
import { lessonUnits, QUIZ_LOCKED_META } from '../../learn/lesson-units';
import { backToLesson, replaceWithLesson } from '../../learn/navigation';
import { useResource } from '../../learn/use-resource';
import { makeStyles, useTheme } from '../../theme/theme';
import { font, fontSize, MIN_TOUCH, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { CelebrationDots, Medal } from '../../ui/celebration';
import { DoneButton, DoneScreen } from '../../ui/done-screen';
import { ExercisePlayer } from '../../ui/exercise-player';
import { focusForScreenReader } from '../../ui/screen-reader-focus';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { useAnnounce } from '../../ui/use-announce';

export default function QuizScreen() {
  const styles = useStyles();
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
      <StatusBar style="auto" />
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

const SAVING = 'Đang lưu kết quả bài học…';
const RESULT_FAILED = 'Chưa lưu được kết quả bài học. Vui lòng thử lại.';

/** Saves the finished lesson, then says so. */
function LessonResult({ lessonId, title, ready }: { lessonId: number; title: string; ready: () => Promise<unknown> }) {
  const styles = useStyles();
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
  // "Đã hoàn thành bài học" is not said here: LessonComplete moves focus onto it, which reads it.
  useAnnounce(save === 'saving' ? SAVING : save === 'failed' ? RESULT_FAILED : null);
  if (save === 'saved') return <LessonComplete lessonId={lessonId} title={title} />;
  return (
    <View style={styles.center}>
      <Text accessibilityRole="header" style={styles.title}>
        Bạn đã làm xong phần luyện tập
      </Text>
      <Text style={styles.text}>{title}</Text>
      {save === 'saving' ? <Text style={styles.text}>{SAVING}</Text> : null}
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

const SUMMARY_FAILED = 'Chưa tải được điểm và bài tiếp theo.';

/** lesson-complete.html as the web renders it: the score once, then "Ôn từ mới" and "Bài tiếp theo". */
function LessonComplete({ lessonId, title }: { lessonId: number; title: string }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  // Read after the save: the score is written when the lesson completes (A.7).
  const { data, status, retry } = useResource(async (session) => {
    const [activity, path] = await Promise.all([
      readActivity(session, lessonId),
      requestJson(session, '/learning/path', parseLearningPath),
    ]);
    return { score: activity.progress.score, next: nextStepAfter(path, lessonId) };
  });
  const score = data && data.score !== null ? Math.round(data.score) : null;
  const next = data?.next;
  const scoreLabel = score === null ? 'Chưa có điểm' : `Điểm ${score}%`;
  useAnnounce(data ? scoreLabel : status === 'error' || status === 'offline' ? SUMMARY_FAILED : null);
  // The pressed button and the saving view are gone: the screen reader goes to the status.
  const done = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => focusForScreenReader(done.current), []);
  return (
    <View style={styles.flex}>
      <DoneScreen>
        <Text ref={done} style={styles.kicker}>
          Đã hoàn thành bài học
        </Text>
        <Text accessibilityRole="header" style={styles.doneTitle}>
          {title}
        </Text>
        {/* The score and its failure are said by useAnnounce above. */}
        <View testID="done-summary" style={styles.summary}>
          {data ? (
            <>
              <View>
                <Medal>
                  <Text accessible accessibilityLabel={scoreLabel} style={styles.score}>
                    {score === null ? '—' : score}
                    {score === null ? null : <Text style={styles.percent}>%</Text>}
                  </Text>
                </Medal>
                <CelebrationDots />
              </View>
              <View style={styles.actions}>
                <DoneButton label="Ôn từ mới" light leading="book-open-text" grow={164.8} onPress={() => router.replace('/review')} />
                <DoneButton
                  label={next ? 'Bài tiếp theo' : 'Về lộ trình'}
                  trailing="arrow-right"
                  grow={187.8}
                  onPress={() =>
                    next
                      ? replaceWithLesson(next.lesson, `${levelLabel(next.levelCode)} • Bài ${next.lesson.position}`, next.lesson.state === 'locked')
                      : router.replace('/learn')
                  }
                />
              </View>
            </>
          ) : status === 'loading' ? (
            <ActivityIndicator color={semantic.actionPrimary} accessibilityLabel="Đang tải điểm" />
          ) : (
            <View style={styles.summaryFailed}>
              <Text accessibilityRole="alert" style={styles.doneFailed}>
                {SUMMARY_FAILED}
              </Text>
              <DoneButton label="Thử lại" light onPress={retry} />
            </View>
          )}
        </View>
        {/* The web leaves with the browser's back; the app has no header here. */}
        <Pressable accessibilityRole="button" accessibilityLabel="Về bài học" onPress={() => backToLesson(lessonId)} style={styles.quiet}>
          <Text style={styles.quietText}>Về bài học</Text>
        </Pressable>
      </DoneScreen>
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  flex: { flex: 1 },
  kicker: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand, textAlign: 'center' },
  doneTitle: { fontFamily: font.sansSemiBold, fontSize: 20, color: semantic.textStrong, textAlign: 'center' },
  score: { marginTop: space[4], fontFamily: font.serifBold, fontSize: 48, color: semantic.textBrand, textAlign: 'center' },
  percent: { fontSize: 26 },
  summary: { gap: space[3] },
  actions: { flexDirection: 'row', gap: space[3], marginTop: space[6] },
  doneFailed: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.alertErrorText, textAlign: 'center' },
  summaryFailed: { gap: space[3], marginTop: space[4] },
  quiet: { minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  quietText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textBrand, textDecorationLine: 'underline' },
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  center: { flex: 1, justifyContent: 'center', padding: space[5], gap: space[3] },
  title: { fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong, textAlign: 'center' },
  text: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted, textAlign: 'center' },
}));

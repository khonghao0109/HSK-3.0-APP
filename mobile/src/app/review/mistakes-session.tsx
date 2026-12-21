/**
 * Ôn câu sai (mistakes-review.html; behaviour of web learner-mistakes/mistakes-session.tsx), M3.6 mobile
 * Pha 5a. One exercise at a time in the practice player; a miss shows the explanation, the authored answer,
 * the "comes back next session" note and only "Tiếp tục" (Q50, Q-G9): no retry within the session.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAiStatus } from '../../ai/use-ai-status';
import { makeStyles } from '../../theme/theme';
import { LessonAudioProvider, useLessonAudio } from '../../audio/lesson-audio';
import { useSession } from '../../auth/session-context';
import { ApiError } from '../../auth/session';
import { submitAttempt } from '../../learn/lesson-progress';
import { useRefocus } from '../../learn/use-refocus';
import { useResource } from '../../learn/use-resource';
import { loadSession, type SessionItem } from '../../mistakes/mistakes-api';
import { parseSessionParams, SESSION_TEXT as T, sessionTally } from '../../mistakes/mistakes-model';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { Question, type Sent } from '../../ui/exercise-player';
import { FlowHeader } from '../../ui/flow-header';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { useAnnounce } from '../../ui/use-announce';

const toList = () => (router.canGoBack() ? router.back() : router.replace('/review/mistakes'));

export default function MistakesSessionScreen() {
  const styles = useStyles();
  const params = parseSessionParams(useLocalSearchParams());
  const { data, status, retry } = useResource((session) => loadSession(session, params));
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="auto" />
      <LessonAudioProvider>{data ? <Run items={data} /> : <ScreenState status={status} onRetry={retry} />}</LessonAudioProvider>
    </SafeAreaView>
  );
}

function Run({ items }: { items: SessionItem[] }) {
  const session = useSession();
  const { stop } = useLessonAudio();
  const { ai, reload } = useAiStatus();
  // The chat was on top: access taken away meanwhile must not leave "Hỏi AI" here.
  useRefocus(reload);
  const [index, setIndex] = useState(0);
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(() => new Set());
  /** Exercise id → whether its attempt in this session was right. */
  const [answers, setAnswers] = useState<ReadonlyMap<number, boolean>>(() => new Map());
  const total = items.length;
  const item = items[index];

  if (!item) return <Done total={total} answers={answers} />;

  const next = () => {
    stop();
    setIndex(index + 1);
  };
  const header = { title: T.title, exitLabel: T.exit, progressLabel: T.progress };

  if (!item.exercise || item.exercise.kind === 'speaking' || skipped.has(item.id)) {
    return (
      <>
        <FlowHeader {...header} onExit={toList} shown={index + 1} total={total} countLabel={`Câu ${index + 1} trên ${total}`} value={Math.round(((index + 1) / total) * 100)} />
        <Skipped key={item.id} onNext={next} />
      </>
    );
  }

  const send = async (sent: Sent) => {
    try {
      const attempt = await submitAttempt(session, item.id, sent);
      const { isCorrect } = attempt;
      // Not graded any more (Q531): neither right nor wrong, so passed over.
      if (isCorrect === null) setSkipped((ids) => new Set(ids).add(item.id));
      else setAnswers((all) => new Map(all).set(item.id, isCorrect));
      return attempt;
    } catch (error) {
      // Gone (404) or its lesson takes no attempts now (409): skipped, as on the web.
      if (error instanceof ApiError && (error.status === 404 || error.status === 409)) setSkipped((ids) => new Set(ids).add(item.id));
      throw error;
    }
  };

  return (
    <Question
      key={item.id}
      {...header}
      wrongNote={T.later}
      moved={index > 0}
      exercise={item.exercise}
      index={index}
      askNumber={item.number ?? undefined}
      total={total}
      askAi={ai?.available === true}
      send={send}
      onNext={next}
      onExit={toList}
    />
  );
}

function Skipped({ onNext }: { onNext: () => void }) {
  const styles = useStyles();
  useAnnounce(T.skipped);
  return (
    <>
      <ScrollView contentContainerStyle={styles.main}>
        <StateBlock icon="info" text={T.skipped} />
      </ScrollView>
      <View style={styles.foot}>
        <Button label={T.next} size="md" onPress={onNext} />
      </View>
    </>
  );
}

function Done({ total, answers }: { total: number; answers: ReadonlyMap<number, boolean> }) {
  const styles = useStyles();
  const title = total === 0 ? T.empty : T.doneTitle(total);
  const text = total === 0 ? null : T.doneText(sessionTally(total, answers));
  useAnnounce(text ? `${title}. ${text}` : title);
  return (
    <View style={styles.center}>
      <StateBlock icon="check-circle" title={text ? title : undefined} text={text ?? title}>
        <Button label={T.back} size="md" onPress={toList} />
      </StateBlock>
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, justifyContent: 'center', padding: space[4] },
  foot: { paddingHorizontal: space[4], paddingVertical: space[3] },
  center: { flex: 1, justifyContent: 'center', padding: space[5] },
}));

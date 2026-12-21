/**
 * unit-complete.html: saves the topic once; "Về bài" and "Đơn vị tiếp" wait for the save. A Từ vựng
 * unit adds its score and words (`summary`) and "Lưu để ôn" (`footer`).
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Text, View } from 'react-native';

import { askConsentIfRequired } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import { completeTopic, isExercisesRequired } from '../learn/lesson-progress';
import type { LessonUnit } from '../learn/lesson-units';
import { backToLesson } from '../learn/navigation';
import { makeStyles } from '../theme/theme';
import { font, fontSize, radius, space } from '../theme/tokens';
import { Button } from './button';
import { CelebrationDots } from './celebration';
import { DoneButton, DoneScreen } from './done-screen';
import { openUnit } from './lesson-units-list';
import { focusForScreenReader } from './screen-reader-focus';
import { useAnnounce } from './use-announce';

const SAVE_FAILED = 'Chưa lưu được tiến độ.';
const QUESTIONS_LEFT = 'Đơn vị này còn bài tập chưa làm.';
const READ_FAILED = 'Chưa mở được bài tập. Vui lòng thử lại.';

type Save = 'saving' | 'saved' | 'failed' | 'exercises';

export function UnitResult({
  title,
  lessonId,
  topicId,
  next,
  onMissing,
  summary,
  footer,
}: {
  title: string;
  lessonId: number;
  topicId: number;
  next: LessonUnit | null;
  /** Reads the unit again and opens its unanswered questions. */
  onMissing: () => Promise<void>;
  summary?: ReactNode;
  footer?: ReactNode;
}) {
  const styles = useStyles();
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
  useEffect(() => focusForScreenReader(heading.current), []);
  return (
    <DoneScreen>
      <Text style={styles.kicker}>Bạn đã hoàn thành đơn vị học</Text>
      <View style={styles.head}>
        <Text ref={heading} accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {/* Only once the unit counts as done: the backend may still ask for unanswered questions. */}
        <CelebrationDots play={save === 'saved'} />
      </View>
      {summary}
      {save === 'failed' ? (
        <View style={styles.failed} accessibilityRole="alert">
          <Text style={styles.failedText}>{SAVE_FAILED}</Text>
          <Button label="Thử lại" size="md" variant="outline" onPress={() => setAttempt((value) => value + 1)} />
        </View>
      ) : null}
      {/* A question published while the unit was open: the backend wants it answered first. */}
      {save === 'exercises' ? (
        <View style={styles.failed}>
          <Text accessible accessibilityRole="alert" style={styles.failedText}>
            {QUESTIONS_LEFT}
          </Text>
          {reading === 'failed' ? (
            <Text style={styles.failedText}>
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
        <DoneButton label="Về bài" light leading="arrow-left" grow={164.8} disabled={busy} onPress={() => backToLesson(lessonId)} />
        {next && save !== 'exercises' ? (
          <DoneButton
            label="Đơn vị tiếp"
            trailing="arrow-right"
            grow={187.8}
            disabled={busy}
            onPress={() => {
              router.back();
              openUnit(lessonId, next);
            }}
          />
        ) : null}
      </View>
      {footer}
    </DoneScreen>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  // Above the score card below it, or the card would cover the dots.
  head: { zIndex: 1 },
  kicker: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand, textAlign: 'center' },
  title: { fontFamily: font.sansBold, fontSize: 19.5, color: semantic.textStrong, textAlign: 'center' },
  failed: { gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: color.red100 },
  failedText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.alertErrorText },
  actions: { flexDirection: 'row', gap: space[3], marginTop: space[4] },
}));

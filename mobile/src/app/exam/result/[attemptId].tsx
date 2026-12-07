/**
 * "Kết quả bài thi" (web learn/exam/attempts/[attemptId]/result, Q165–Q168). Without the parts that
 * need the per-question review, and without "Lịch sử thi" (PO 07/12/2026), M7.7c Pha E.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ExamResult } from '../../../api/exam-contract';
import { ApiError } from '../../../auth/session';
import { readAttempt, readResult } from '../../../exam/exam-api';
import { EXAM_SKILL_ICONS } from '../../../exam/exam-list-model';
import { EXAM_SKILL_LABELS } from '../../../exam/exam-model';
import { EXAM_RESULT, formatExamDate, formatExamDuration, passBadgeLabel, passHeadline, weakAreaLevelLabel } from '../../../exam/exam-result-model';
import { useResource } from '../../../learn/use-resource';
import { color, font, fontSize, LEARNER_MAX_WIDTH, radius, semantic, space } from '../../../theme/tokens';
import { Button } from '../../../ui/button';
import { DictionaryBar, useLargeText } from '../../../ui/dictionary-bar';
import { ExamPanel } from '../../../ui/exam-card';
import { Icon } from '../../../ui/icon';
import { ProgressBar } from '../../../ui/progress';
import { ScreenState, StaleBanner } from '../../../ui/screen-state';

const HOME = '/home';
const introOf = (testId: number) => `/exam/${testId}`;

type Loaded =
  | { kind: 'result'; result: ExamResult }
  /** Still running: its room takes the place of this screen. */
  | { kind: 'running' }
  /** Cancelled (Q167); `back` is the intro of its test when the attempt could still be read. */
  | { kind: 'closed'; back: string }
  | { kind: 'unavailable' }
  | { kind: 'missing' };

/** A heading, a line and one button: the result screens that have no result. */
function Notice({ title, text, action, alert, onPress }: { title: string; text: string; action: string; alert?: boolean; onPress: () => void }) {
  return (
    <ExamPanel title={title}>
      <Text accessibilityRole={alert ? 'alert' : undefined} style={styles.text}>
        {text}
      </Text>
      <Button label={action} size="md" onPress={onPress} />
    </ExamPanel>
  );
}

function Result({ result, large }: { result: ExamResult; large: boolean }) {
  const badge = passBadgeLabel(result.passed);
  const tint = result.passed === true ? color.jade800 : result.passed === false ? color.red700 : semantic.textStrong;
  return (
    <>
      <ExamPanel>
        {/* Pass or fail is a word beside its icon, not a colour alone (Q165). */}
        {badge ? (
          <View style={styles.badge}>
            <Icon name={result.passed ? 'check' : 'x-circle'} size={16} color={tint} />
            <Text style={[styles.badgeText, { color: tint }]}>{badge}</Text>
          </View>
        ) : null}
        <Text accessibilityLabel={`${result.score} trên ${result.maxScore} điểm`} style={styles.unit}>
          <Text style={[styles.score, { color: tint }]}>{result.score}</Text>
          <Text>{`/${result.maxScore} điểm`}</Text>
        </Text>
        {result.status === 'timed_out' ? (
          <View style={styles.chip}>
            <Icon name="clock" size={14} color={color.amberText} />
            <Text style={styles.chipText}>{EXAM_RESULT.timedOut}</Text>
          </View>
        ) : null}
        <Text accessibilityRole="header" style={[styles.headline, { color: tint }]}>
          {passHeadline(result.passed)}
        </Text>
        <Text style={styles.text}>{result.testTitle}</Text>
        <View style={styles.meta}>
          <Text style={styles.fine}>{`Thời gian làm bài ${formatExamDuration(result.startedAt, result.submittedAt)}`}</Text>
          <Text style={styles.fine}>{`Ngày thi ${formatExamDate(result.submittedAt)}`}</Text>
        </View>
        {result.passScore !== null ? <Text style={styles.fine}>{`Điểm đạt từ ${result.passScore}/${result.maxScore}`}</Text> : null}
      </ExamPanel>

      <ExamPanel title={EXAM_RESULT.skills}>
        {result.skills.map(({ skill, score, maxScore }) => (
          <View key={skill} style={styles.skill}>
            <View style={styles.row}>
              {large ? null : <Icon name={EXAM_SKILL_ICONS[skill]} size={18} color={color.jade800} />}
              <Text style={[styles.name, styles.grow]}>{EXAM_SKILL_LABELS[skill]}</Text>
              <Text style={styles.value}>{`${score}/${maxScore}`}</Text>
            </View>
            <ProgressBar label={`${EXAM_SKILL_LABELS[skill]}: ${score} trên ${maxScore} điểm`} value={score} max={Math.max(1, maxScore)} />
          </View>
        ))}
        <Text style={styles.fine}>{EXAM_RESULT.skillsNote}</Text>
      </ExamPanel>

      <ExamPanel title={EXAM_RESULT.weakAreas}>
        {result.weakAreas.length === 0 ? (
          <Text style={styles.text}>{EXAM_RESULT.noWeakAreas}</Text>
        ) : (
          result.weakAreas.map((area) => {
            const weak = area.level === 'weak';
            return (
              <View key={area.slug} accessible accessibilityLabel={`${area.name}: ${weakAreaLevelLabel(area.level)}`} style={[styles.row, styles.wrap]}>
                <Text style={[styles.name, styles.grow]}>{area.name}</Text>
                <View style={styles.badge}>
                  <Icon name={weak ? 'alert-triangle' : 'info'} size={14} color={weak ? color.red700 : color.amberText} />
                  <Text style={[styles.badgeText, { color: weak ? color.red700 : color.amberText }]}>{weakAreaLevelLabel(area.level)}</Text>
                </View>
              </View>
            );
          })
        )}
      </ExamPanel>

      <Button label={EXAM_RESULT.retake} leading={<Icon name="rotate-cw" color="#ffffff" />} onPress={() => router.dismissTo(introOf(result.testId))} />
      <Text style={[styles.fine, styles.center]}>{EXAM_RESULT.noXp}</Text>
    </>
  );
}

export default function ExamResultScreen() {
  const attemptId = Number(useLocalSearchParams<{ attemptId: string }>().attemptId);
  const { data, status, retry } = useResource<Loaded>(async (session) => {
    if (!Number.isInteger(attemptId) || attemptId <= 0) return { kind: 'missing' };
    try {
      return { kind: 'result', result: await readResult(session, attemptId) };
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.status === 400 || error.status === 404) return { kind: 'missing' };
      if (error.status !== 409) throw error;
      if (error.code === 'EXAM_ATTEMPT_NOT_TERMINAL') return { kind: 'running' };
      if (error.code !== 'EXAM_ATTEMPT_CLOSED') return { kind: 'unavailable' };
      // The refusal names no test; the attempt read still serves a cancelled attempt.
      const back = await readAttempt(session, attemptId).then(
        (attempt) => introOf(attempt.testId),
        () => HOME,
      );
      return { kind: 'closed', back };
    }
  });
  const large = useLargeText();
  const insets = useSafeAreaInsets();

  const running = data?.kind === 'running';
  useEffect(() => {
    if (running) router.replace(`/exam/attempt/${attemptId}`);
  }, [running, attemptId]);

  // Back is the intro of the test as on the web, popping the finished room when it is underneath.
  const back = data?.kind === 'result' ? introOf(data.result.testId) : data?.kind === 'closed' ? data.back : HOME;
  const leave = useCallback(() => router.dismissTo(back), [back]);
  useFocusEffect(
    useCallback(() => {
      const handler = BackHandler.addEventListener('hardwareBackPress', () => {
        leave();
        return true;
      });
      return () => handler.remove();
    }, [leave]),
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <DictionaryBar title={EXAM_RESULT.title} backLabel={EXAM_RESULT.back} onBack={leave} />
      <ScrollView style={styles.body} contentContainerStyle={[styles.main, large && styles.mainLarge, { paddingBottom: space[6] + insets.bottom }]}>
        <View style={styles.column}>
          {!data || data.kind === 'running' ? (
            <ScreenState status={status} onRetry={retry} />
          ) : data.kind === 'result' ? (
            <>
              <StaleBanner status={status} onRetry={retry} />
              <Result result={data.result} large={large} />
            </>
          ) : data.kind === 'closed' ? (
            <Notice title={EXAM_RESULT.closedTitle} text={EXAM_RESULT.closedText} action={EXAM_RESULT.toIntro} onPress={leave} />
          ) : data.kind === 'unavailable' ? (
            <Notice alert title={EXAM_RESULT.unavailableTitle} text={EXAM_RESULT.unavailableText} action={EXAM_RESULT.retry} onPress={retry} />
          ) : (
            <Notice title={EXAM_RESULT.missingTitle} text={EXAM_RESULT.missingText} action={EXAM_RESULT.toHome} onPress={leave} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[4] },
  mainLarge: { paddingHorizontal: space[3] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badgeText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm },
  unit: { fontFamily: font.sansMedium, fontSize: fontSize.base, color: semantic.textMuted },
  score: { fontFamily: font.sansBold, fontSize: 40, fontVariant: ['tabular-nums'] },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: space[2],
    borderRadius: radius.pill,
    backgroundColor: color.amber100,
  },
  chipText: { fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: color.amberText },
  headline: { fontFamily: font.sansBold, fontSize: fontSize.xl },
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  fine: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  center: { textAlign: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space[4], rowGap: 2 },
  skill: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  wrap: { flexWrap: 'wrap' },
  grow: { flex: 1 },
  name: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  value: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong, fontVariant: ['tabular-nums'] },
});

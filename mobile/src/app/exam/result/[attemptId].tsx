/**
 * "Kết quả bài thi" (web learn/exam/attempts/[attemptId]/result, Q165–Q168), M7.7c Pha E. Pha F: the
 * history link, "Xem lại bài", and the two blocks fed by one optional read of the review (Q219,
 * Q220, Q237): when that read fails they are left out and the result stays whole.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { PressScale } from '../../../ui/press-scale';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ExamResult, ExamReview } from '../../../api/exam-contract';
import { ApiError } from '../../../auth/session';
import { readAttempt, readResult, readReview } from '../../../exam/exam-api';
import { EXAM_SKILL_ICONS } from '../../../exam/exam-list-model';
import { EXAM_SKILL_LABELS } from '../../../exam/exam-model';
import {
  EXAM_RESULT,
  formatExamDate,
  formatExamDuration,
  passBadgeLabel,
  passHeadline,
  questionTypeBreakdown,
  weakAreaLevelLabel,
  wrongPreviewLine,
} from '../../../exam/exam-result-model';
import { firstWrongQuestion, REVIEW_STATUS_LABELS } from '../../../exam/exam-review-model';
import { openExamHistory, openExamReview } from '../../../learn/navigation';
import { useResource } from '../../../learn/use-resource';
import { makeStyles, useTheme } from '../../../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, space } from '../../../theme/tokens';
import { Button } from '../../../ui/button';
import { DictionaryBar, useLargeText } from '../../../ui/dictionary-bar';
import { ExamPanel } from '../../../ui/exam-card';
import { Icon } from '../../../ui/icon';
import { ProgressBar } from '../../../ui/progress';
import { ScreenState, StaleBanner } from '../../../ui/screen-state';

const HOME = '/home';
const introOf = (testId: number) => `/exam/${testId}`;

type Loaded =
  /** `review` null: its read failed, so the parts it feeds are left out. */
  | { kind: 'result'; result: ExamResult; review: ExamReview | null }
  /** Still running: its room takes the place of this screen. */
  | { kind: 'running' }
  /** Cancelled (Q167); `back` is the intro of its test when the attempt could still be read. */
  | { kind: 'closed'; back: string }
  | { kind: 'unavailable' }
  | { kind: 'missing' };

/** A heading, a line and one button: the result screens that have no result. */
function Notice({ title, text, action, alert, onPress }: { title: string; text: string; action: string; alert?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <ExamPanel title={title}>
      <Text accessibilityRole={alert ? 'alert' : undefined} style={styles.text}>
        {text}
      </Text>
      <Button label={action} size="md" onPress={onPress} />
    </ExamPanel>
  );
}

function Result({ result, review, large }: { result: ExamResult; review: ExamReview | null; large: boolean }) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const badge = passBadgeLabel(result.passed);
  const byType = review ? questionTypeBreakdown(review.questions) : [];
  const wrong = review ? firstWrongQuestion(review.questions) : null;
  const toReview = () => openExamReview(result.attemptId);
  const tint = result.passed === true ? semantic.textBrand : result.passed === false ? color.red700 : semantic.textStrong;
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
              {large ? null : <Icon name={EXAM_SKILL_ICONS[skill]} size={18} color={semantic.textBrand} />}
              <Text style={[styles.name, styles.grow]}>{EXAM_SKILL_LABELS[skill]}</Text>
              <Text style={styles.value}>{`${score}/${maxScore}`}</Text>
            </View>
            <ProgressBar label={`${EXAM_SKILL_LABELS[skill]}: ${score} trên ${maxScore} điểm`} value={score} max={Math.max(1, maxScore)} />
          </View>
        ))}
        <Text style={styles.fine}>{EXAM_RESULT.skillsNote}</Text>
      </ExamPanel>

      {byType.length > 0 ? (
        <ExamPanel title={EXAM_RESULT.byType}>
          {byType.map(({ label, correct, total }) => (
            <View key={label} accessible accessibilityLabel={`${label} ${correct}/${total}`} style={[styles.row, styles.wrap]}>
              <Text style={[styles.name, styles.grow]}>{label}</Text>
              <Text style={styles.value}>{`${correct}/${total}`}</Text>
            </View>
          ))}
        </ExamPanel>
      ) : null}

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

      {/* Q219: the first wrong question only, without its explanation; the rest is on the review. */}
      {wrong ? (
        <View style={styles.preview}>
          <View style={[styles.row, styles.wrap]}>
            <Text accessibilityRole="header" style={[styles.previewTitle, styles.grow]}>
              {EXAM_RESULT.explanations}
            </Text>
            <PressScale accessibilityRole="button" accessibilityLabel={EXAM_RESULT.viewAll} onPress={toReview} style={styles.link}>
              <Text style={styles.linkText}>{EXAM_RESULT.viewAll}</Text>
              <Icon name="chevron-right" size={16} color={semantic.textBrand} />
            </PressScale>
          </View>
          <View style={[styles.row, styles.wrap]}>
            <Text style={styles.name}>{`Câu ${wrong.orderIndex}`}</Text>
            <View style={styles.badge}>
              <Icon name="x" size={14} color={color.red700} />
              <Text style={[styles.badgeText, { color: color.red700 }]}>{REVIEW_STATUS_LABELS.wrong}</Text>
            </View>
          </View>
          {wrong.content.trim() ? <Text style={styles.text}>{wrong.content}</Text> : null}
          <Text style={styles.fine}>{wrongPreviewLine(wrong)}</Text>
        </View>
      ) : null}

      <Button label={EXAM_RESULT.review} variant="outline" leading={<Icon name="list" color={semantic.textStrong} />} onPress={toReview} />
      <Button label={EXAM_RESULT.retake} leading={<Icon name="rotate-cw" color={semantic.onAction} />} onPress={() => router.dismissTo(introOf(result.testId))} />
      <Text style={[styles.fine, styles.center]}>{EXAM_RESULT.noXp}</Text>
    </>
  );
}

export default function ExamResultScreen() {
  const styles = useStyles();
  const params = useLocalSearchParams<{ attemptId: string; from?: string }>();
  const attemptId = Number(params.attemptId);
  // Read once: the review pops back to this screen by its path, which replaces the params.
  const [fromHistory] = useState(params.from === 'history');
  const { width } = useWindowDimensions();
  const { data, status, retry } = useResource<Loaded>(async (session) => {
    if (!Number.isInteger(attemptId) || attemptId <= 0) return { kind: 'missing' };
    try {
      const result = await readResult(session, attemptId);
      // After the result, which is the read that grades. Any failure of this one only hides its two blocks.
      const review = await readReview(session, attemptId).catch(() => null);
      return { kind: 'result', result, review };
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

  // The intro of the test, popping the finished room when it is underneath.
  const back = data?.kind === 'result' ? introOf(data.result.testId) : data?.kind === 'closed' ? data.back : HOME;
  const toBack = useCallback(() => router.dismissTo(back), [back]);
  // Back is where the learner came from, as on the web: the history when it opened this result, else the intro.
  const leave = useCallback(() => (fromHistory && router.canGoBack() ? router.back() : toBack()), [fromHistory, toBack]);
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
      <DictionaryBar
        title={EXAM_RESULT.title}
        // From the history the back does not go to the intro: the bar's own generic label.
        backLabel={fromHistory ? undefined : EXAM_RESULT.back}
        onBack={leave}
        end={
          // Words at every text size, as the web bar; they wrap within half the bar and the title takes the rest.
          <PressScale accessibilityRole="button" accessibilityLabel={EXAM_RESULT.history} onPress={openExamHistory} style={[styles.history, { maxWidth: width / 2 }]}>
            <Icon name="history" size={18} strokeWidth={2} />
            <Text style={styles.historyText}>{EXAM_RESULT.history}</Text>
          </PressScale>
        }
      />
      <ScrollView style={styles.body} contentContainerStyle={[styles.main, large && styles.mainLarge, { paddingBottom: space[6] + insets.bottom }]}>
        <View style={styles.column}>
          {!data || data.kind === 'running' ? (
            <ScreenState status={status} onRetry={retry} />
          ) : data.kind === 'result' ? (
            <>
              <StaleBanner status={status} onRetry={retry} />
              <Result result={data.result} review={data.review} large={large} />
            </>
          ) : data.kind === 'closed' ? (
            <Notice title={EXAM_RESULT.closedTitle} text={EXAM_RESULT.closedText} action={EXAM_RESULT.toIntro} onPress={toBack} />
          ) : data.kind === 'unavailable' ? (
            <Notice alert title={EXAM_RESULT.unavailableTitle} text={EXAM_RESULT.unavailableText} action={EXAM_RESULT.retry} onPress={retry} />
          ) : (
            <Notice title={EXAM_RESULT.missingTitle} text={EXAM_RESULT.missingText} action={EXAM_RESULT.toHome} onPress={toBack} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ semantic, color }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[4] },
  mainLarge: { paddingHorizontal: space[3] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  history: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, paddingHorizontal: space[2] },
  historyText: { flexShrink: 1, fontFamily: font.sansMedium, fontSize: fontSize.xs, color: semantic.textStrong },
  preview: { gap: space[2], padding: space[4], borderRadius: radius.lg, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  previewTitle: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  link: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: MIN_TOUCH, paddingLeft: space[2] },
  linkText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand },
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
}));

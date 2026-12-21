/** "Giới thiệu đề": the facts of one mock exam, then start or resume (web learn/exam/[testId] + exam-start-button), M7.7c Pha E. */
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { getConsentGate } from '../../auth/app-session';
import { ApiError, NetworkError } from '../../auth/session';
import { useSession } from '../../auth/session-context';
import { examFailure, readTest, startAttempt } from '../../exam/exam-api';
import { EXAM_INTRO, resumeLine } from '../../exam/exam-list-model';
import { EXAM_SKILL_LABELS } from '../../exam/exam-model';
import { levelLabel } from '../../learn/format';
import { openExamRoom } from '../../learn/navigation';
import { useRefocus } from '../../learn/use-refocus';
import { useResource } from '../../learn/use-resource';
import { newIdempotencyKey } from '../../placement/placement-model';
import { makeStyles, useTheme } from '../../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, radius, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { DictionaryBar, useLargeText } from '../../ui/dictionary-bar';
import { ExamPanel } from '../../ui/exam-card';
import { Icon, type IconName } from '../../ui/icon';
import { ScreenState, StaleBanner, StateBlock } from '../../ui/screen-state';
import { useToast } from '../../ui/toast';

const toList = () => router.dismissTo('/exam');

export default function ExamIntroScreen() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const testId = Number(useLocalSearchParams<{ testId: string }>().testId);
  const session = useSession();
  // `missing`: no such test for this learner (the not-found page of the web).
  const { data, status, retry } = useResource(async (s) => {
    if (!Number.isInteger(testId) || testId <= 0) return { missing: true as const };
    try {
      return { missing: false as const, ...(await readTest(s, testId)) };
    } catch (error) {
      if (error instanceof ApiError && (error.status === 400 || error.status === 404)) return { missing: true as const };
      throw error;
    }
  });
  const { show, toast } = useToast({ tabbed: false });
  const large = useLargeText();
  const insets = useSafeAreaInsets();
  // Back from the room there is an attempt in progress: the resume card takes the place of the start.
  useRefocus(retry);

  const key = useRef<string | null>(null);
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const start = async () => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    key.current ??= newIdempotencyKey();
    try {
      const attempt = await startAttempt(session, testId, key.current);
      key.current = null;
      openExamRoom(attempt.id);
    } catch (error) {
      // Only a request nobody answered may be sent again as it was: after any HTTP answer the same
      // key would replay that answer, a finished attempt included (C7).
      if (!(error instanceof NetworkError)) key.current = null;
      const { reason, code } = examFailure(error);
      if (reason === 'unavailable') retry();
      else if (reason === 'rate_limited') show(EXAM_INTRO.rateLimited);
      else if (code === 'EXAM_TEST_UNAVAILABLE') show(EXAM_INTRO.unavailable);
      // An expired session leaves through the root layout; consent through its gate.
      else if (reason !== 'auth' && (reason !== 'consent' || getConsentGate().onConsentRequired() !== 'redirected')) show(EXAM_INTRO.startFailed);
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  const found = data && !data.missing ? data : null;
  const intro = found?.intro ?? null;
  const active = intro?.activeAttempt ?? null;
  const resume = found ? resumeLine(found.intro.activeAttempt, found.at) : null;
  const facts: [IconName, string][] = intro
    ? [
        ['file-text', `${intro.questionCount} câu`],
        ['clock', `${intro.durationMinutes} phút`],
        ['layers', `${intro.sectionCount} phần`],
      ]
    : [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <DictionaryBar title={EXAM_INTRO.title} backLabel={EXAM_INTRO.back} onBack={() => (router.canGoBack() ? router.back() : router.replace('/exam'))} />
      <ScrollView style={styles.body} contentContainerStyle={[styles.main, large && styles.mainLarge, { paddingBottom: space[6] + insets.bottom }]}>
        <View style={styles.column}>
          {!data ? (
            <ScreenState status={status} onRetry={retry} />
          ) : !intro ? (
            <StateBlock icon="file-question" title={EXAM_INTRO.missingTitle} text={EXAM_INTRO.missingText}>
              <Button label={EXAM_INTRO.toList} size="md" onPress={toList} />
            </StateBlock>
          ) : (
            <>
              <StaleBanner status={status} onRetry={retry} />
              <ExamPanel>
                <Text style={styles.kicker}>{levelLabel(intro.levelCode)}</Text>
                <Text accessibilityRole="header" style={styles.title}>
                  {intro.title}
                </Text>
                {intro.instruction ? <Text style={styles.text}>{intro.instruction}</Text> : null}
                <View style={styles.facts}>
                  {facts.map(([icon, text]) => (
                    <View key={icon} style={styles.fact}>
                      <Icon name={icon} size={16} color={semantic.textMuted} />
                      <Text style={styles.text}>{text}</Text>
                    </View>
                  ))}
                </View>
              </ExamPanel>

              <ExamPanel title={EXAM_INTRO.structure}>
                {intro.sections.map((section) => {
                  const meta = `${section.questionCount} câu · ${EXAM_SKILL_LABELS[section.skill]}`;
                  return (
                    <View
                      key={section.orderIndex}
                      accessible
                      accessibilityLabel={`Phần ${section.orderIndex}: ${section.title}, ${meta}, ${section.maxScore} điểm`}
                      style={styles.part}
                    >
                      <Text style={styles.partNumber}>{section.orderIndex}</Text>
                      <View style={styles.partMain}>
                        <Text style={styles.partName}>{section.title}</Text>
                        <Text style={styles.fine}>{meta}</Text>
                      </View>
                      <Text style={styles.partScore}>{`${section.maxScore} điểm`}</Text>
                    </View>
                  );
                })}
                <View accessible accessibilityLabel={`${EXAM_INTRO.total}: ${intro.questionCount} câu · ${intro.durationMinutes} phút`} style={styles.total}>
                  <Text style={styles.partName}>{EXAM_INTRO.total}</Text>
                  <Text style={styles.partName}>{`${intro.questionCount} câu · ${intro.durationMinutes} phút`}</Text>
                </View>
                {intro.passScore !== null ? <Text style={styles.fine}>{`Điểm đạt: ${intro.passScore}/${intro.maxScore}`}</Text> : null}
              </ExamPanel>

              <ExamPanel title={EXAM_INTRO.rulesTitle}>
                {EXAM_INTRO.rules.map((rule) => (
                  <View key={rule} style={styles.rule}>
                    <Icon name="check" size={16} color={semantic.textBrand} />
                    <Text style={[styles.text, styles.ruleText]}>{rule}</Text>
                  </View>
                ))}
              </ExamPanel>

              {active ? (
                <ExamPanel title={EXAM_INTRO.resumeTitle}>
                  <Text style={styles.text}>{resume}</Text>
                  <Button label={EXAM_INTRO.resume} size="md" variant="outline" trailing="arrow-right" onPress={() => openExamRoom(active.id)} />
                </ExamPanel>
              ) : (
                // One live attempt a test (Q120): with one, only "Làm tiếp" is offered.
                <Button label={EXAM_INTRO.start} trailing="play" disabled={pending} accessibilityState={{ disabled: pending, busy: pending }} onPress={() => void start()} />
              )}
              <Button label={EXAM_INTRO.back} variant="outline" onPress={() => (router.canGoBack() ? router.back() : router.replace('/exam'))} />
            </>
          )}
        </View>
      </ScrollView>
      {toast}
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ semantic, color }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[4] },
  mainLarge: { paddingHorizontal: space[3] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  kicker: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand },
  title: { fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong },
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  fine: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space[4], rowGap: space[1] },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  part: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[3] },
  partNumber: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    overflow: 'hidden',
    textAlign: 'center',
    lineHeight: 28,
    backgroundColor: color.jade50,
    fontFamily: font.sansBold,
    fontSize: fontSize.sm,
    color: semantic.textBrand,
  },
  partMain: { flex: 1, minWidth: 120, gap: 2 },
  partName: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  partScore: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textMuted },
  total: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: space[2],
    paddingTop: space[3],
    borderTopWidth: 1,
    borderTopColor: semantic.borderDefault,
  },
  rule: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  ruleText: { flex: 1 },
}));

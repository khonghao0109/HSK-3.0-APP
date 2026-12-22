/**
 * The placement test (mockup placement-test.html without listening and skipping, Q372; behaviour of
 * web placement-test, spec §1.2). The screen never learns whether an answer was right (R1).
 *
 * `test/index.tsx`, not `test.tsx`: Jest would take a file of that name for a test suite.
 */
import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, type ComponentRef } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LessonAudioProvider } from '../../../../audio/lesson-audio';
import { placementProgress } from '../../../../placement/placement-model';
import { NOTICES, usePlacementTest } from '../../../../placement/use-placement-test';
import { makeStyles, useTheme } from '../../../../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, space } from '../../../../theme/tokens';
import { ErrorAlert } from '../../../../ui/alert';
import { Button } from '../../../../ui/button';
import { FadeModal } from '../../../../ui/fade-modal';
import { Icon } from '../../../../ui/icon';
import { PlacementQuestionBody } from '../../../../ui/placement-question';
import { ProgressBar } from '../../../../ui/progress';
import { Rise } from '../../../../ui/rise';
import { focusForScreenReader } from '../../../../ui/screen-reader-focus';
import { useAnnounce } from '../../../../ui/use-announce';
import { ScreenState } from '../../../../ui/screen-state';

export default function PlacementTestRoute() {
  return (
    <LessonAudioProvider>
      <PlacementTest />
    </LessonAudioProvider>
  );
}

function PlacementTest() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const test = usePlacementTest();
  const { attempt, notice, problem, info, sending, quit, focusTick } = test;
  const heading = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => {
    if (focusTick > 0) return focusForScreenReader(heading.current);
    return undefined;
  }, [focusTick]);
  // ErrorAlert reads the problem, the notice and the quit error itself; the info yields to them as before.
  useAnnounce(problem || notice ? null : info);
  // A complaint and its "Thử lại" end the scrolling area, below the fold with large text: go there once
  // when they are laid out, and again when it comes back. Later layouts only mean it moved while the
  // learner edits above it.
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const revealed = useRef(false);
  const revealProblem = useCallback(() => {
    revealed.current = true;
    scroller.current?.scrollToEnd();
  }, []);
  useEffect(() => {
    if (!problem) revealed.current = false;
    else if (revealed.current) revealProblem();
  }, [problem, revealProblem]);
  // A new question starts at its top, wherever the last one was scrolled to.
  const questionKey = attempt?.question.key;
  useEffect(() => {
    scroller.current?.scrollTo({ y: 0, animated: false });
  }, [questionKey]);

  // Android back asks like "Thoát"; while the dialog is open the dialog takes it.
  const openQuit = useRef(test.openQuit);
  useEffect(() => {
    openQuit.current = test.openQuit;
  });
  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        openQuit.current();
        return true;
      });
      return () => back.remove();
    }, []),
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="auto" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel="Thoát bài kiểm tra" onPress={test.openQuit} style={styles.close}>
            <Icon name="x" size={25.6} strokeWidth={2} color={semantic.textStrong} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>
            Bài kiểm tra xếp trình độ
          </Text>
        </View>
        {attempt ? (
          <View style={styles.progress}>
            <View style={styles.bar}>
              <ProgressBar label="Tiến độ bài kiểm tra" value={attempt.answeredCount} max={attempt.maxQuestions} />
            </View>
            <Text style={styles.count}>{placementProgress(attempt.question.index, attempt.maxQuestions)}</Text>
          </View>
        ) : null}
        <ScrollView ref={scroller} style={styles.flex} contentContainerStyle={styles.main} keyboardShouldPersistTaps="handled">
          {info ? (
            <Text style={styles.info}>
              {info}
            </Text>
          ) : null}
          {notice ? (
            <View style={styles.notice}>
              <ErrorAlert message={NOTICES[notice]} />
              {notice === 'closed' || notice === 'expired' ? (
                <>
                  <Button label="Làm bài mới" onPress={test.restart} />
                  <Button label="Tiếp tục" variant="outline" style={styles.edge} onPress={test.leave} />
                </>
              ) : (
                <Button label="Tiếp tục" onPress={test.leave} />
              )}
            </View>
          ) : attempt ? (
            <PlacementQuestionBody
              key={attempt.question.key}
              question={attempt.question}
              draft={test.draft}
              locked={sending}
              headingRef={heading}
              onChange={test.change}
              onSubmit={(text) => void test.submit(text)}
            />
          ) : problem ? null : (
            <ScreenState status="loading" onRetry={() => undefined} />
          )}
          {problem ? (
            <View
              style={styles.problem}
              onLayout={() => {
                if (!revealed.current) revealProblem();
              }}
            >
              {/* Each failure is a new object: one that repeats the text is read out again. */}
              <ErrorAlert message={problem.message} announceKey={problem} />
              {problem.retry ? (
                // Busy, not `disabled`: it keeps the screen reader's focus.
                <Button
                  label="Thử lại"
                  size="md"
                  variant="outline"
                  accessibilityState={{ busy: sending }}
                  style={[styles.edge, sending && styles.waiting]}
                  onPress={() => void test.retry()}
                />
              ) : null}
            </View>
          ) : null}
        </ScrollView>
        {attempt ? (
          <View style={styles.footer}>
            {/* Not `disabled`: it keeps the screen reader's focus while the answer is on its way. */}
            <Button
              label={sending ? 'Đang gửi…' : 'Tiếp tục'}
              accessibilityState={{ busy: sending }}
              style={styles.next}
              labelStyle={styles.nextLabel}
              onPress={() => void test.submit()}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
      <FadeModal visible={quit.open} onRequestClose={test.closeQuit}>
        <View style={styles.scrim}>
          <Rise style={styles.dialog} accessibilityViewIsModal>
            {/* Scrolls: at large font on a small screen the two buttons must stay reachable. */}
            <ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialogBody}>
              <Text accessibilityRole="header" style={styles.dialogTitle}>
                Thoát bài kiểm tra?
              </Text>
              <Text style={styles.dialogText}>Kết quả các câu đã làm sẽ không được lưu. Bạn có thể làm lại bất cứ lúc nào.</Text>
              <ErrorAlert message={quit.error} />
              <View style={styles.dialogActions}>
                <Button label="Tiếp tục làm" size="md" variant="outline" style={styles.edge} disabled={quit.busy} onPress={test.closeQuit} />
                <Button label="Thoát" size="md" disabled={quit.busy} style={styles.danger} onPress={() => void test.confirmQuit()} />
              </View>
            </ScrollView>
          </Rise>
        </View>
      </FadeModal>
    </SafeAreaView>
  );
}

const column = { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 21 } as const;

const useStyles = makeStyles(({ color, semantic, elevation }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  flex: { flex: 1 },
  // `.pt__top`, `.pt__progress`.
  top: { ...column, flexDirection: 'row', alignItems: 'center', paddingTop: 12, paddingLeft: 10 },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, paddingLeft: 14, fontFamily: font.sansSemiBold, fontSize: fontSize.lg, color: semantic.textStrong },
  progress: { ...column, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14, marginTop: 14 },
  // 100 still leaves "Câu 20 · tối đa 20 câu" beside the bar on a 320 pt phone; with large text the
  // count wraps under the bar instead of squeezing it away.
  bar: { flexGrow: 1, flexBasis: 100 },
  count: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
  main: { ...column, paddingTop: 26, paddingBottom: space[6], gap: space[4] },
  info: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: color.amberText, backgroundColor: color.amber100, borderRadius: 10, padding: space[3] },
  notice: { gap: space[3] },
  problem: { gap: space[2] },
  footer: { ...column, paddingTop: 12, paddingBottom: 24 },
  // `.pt .ob__footer .btn`.
  next: { minHeight: 60, borderRadius: 12 },
  nextLabel: { fontSize: 19 },
  // Q548: the edge of a control is 3:1.
  edge: { borderColor: semantic.borderControl },
  waiting: { opacity: 0.5 },
  scrim: { flex: 1, justifyContent: 'center', padding: space[4], backgroundColor: color.scrim },
  dialog: { maxHeight: '100%', borderRadius: 20, backgroundColor: semantic.surfaceCard, ...elevation.e3 },
  dialogScroll: { flexGrow: 0 },
  dialogBody: { gap: space[4], padding: space[6] },
  dialogTitle: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  dialogText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted },
  dialogActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[3] },
  // `.btn--danger` of the learner app (Q93).
  danger: { backgroundColor: semantic.danger },
}));

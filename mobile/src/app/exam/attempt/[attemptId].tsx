/**
 * Phòng thi thử (web exam-take.tsx; PO 07/12/2026: as the web wherever the mobile mockup differs),
 * M7.7c Pha E and F. Nothing here grades, submits at zero or leaves by itself (Q164): a locked room
 * says why and offers "Xem kết quả" once the server has a result, or "Thử lại" when it could not be asked.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { PressScale } from '../../../ui/press-scale';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { EXAM_CLOSED_MESSAGE, EXAM_EXPIRED_MESSAGE, EXAM_LOW_NOTICE, EXAM_SUBMITTED_MESSAGE, EXAM_UNSAVED_BEFORE_EXPIRY, EXAM_UNSAVED_BEFORE_SUBMIT, formatTimer, timerLabel } from '../../../exam/exam-clock';
import { EXAM_ROOM, roomCopy } from '../../../exam/exam-model';
import { EXAM_RESULT } from '../../../exam/exam-result-model';
import { useExamAttempt, type ExamLock, type ExamRoom } from '../../../exam/use-exam-attempt';
import { makeStyles, useTheme } from '../../../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, space } from '../../../theme/tokens';
import { ErrorAlert } from '../../../ui/alert';
import { Button } from '../../../ui/button';
import { ExamListeningBar } from '../../../ui/exam-listening-bar';
import { ExamQuestionPanel, ExamReview } from '../../../ui/exam-panel';
import { ExamQuestionBody } from '../../../ui/exam-question';
import { FadeModal } from '../../../ui/fade-modal';
import { Icon } from '../../../ui/icon';
import { ProgressBar } from '../../../ui/progress';
import { Rise } from '../../../ui/rise';
import { focusForScreenReader } from '../../../ui/screen-reader-focus';
import { ScreenState, StateBlock } from '../../../ui/screen-state';
import { useToast } from '../../../ui/toast';
import { useAnnounce } from '../../../ui/use-announce';

const LOCK_TEXT: Record<ExamLock, string> = { expired: EXAM_EXPIRED_MESSAGE, closed: EXAM_CLOSED_MESSAGE, submitted: EXAM_SUBMITTED_MESSAGE };
const SAVE_TEXT = { saved: EXAM_ROOM.saved, saving: EXAM_ROOM.saving, unsaved: EXAM_ROOM.unsaved } as const;

export default function ExamRoomScreen() {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const attemptId = Number(useLocalSearchParams<{ attemptId: string }>().attemptId);
  // A native stack keeps the room mounted under a pushed screen (the consent screen): its sound must not go on there.
  const [covered, setCovered] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setCovered(false);
      return () => setCovered(true);
    }, []),
  );
  const [reviewing, setReviewing] = useState(false);
  const room = useExamAttempt(attemptId, { covered, reviewing });
  const { attempt, current, lock, submit, counts } = room;
  const [panel, setPanel] = useState(false);
  const [quitting, setQuitting] = useState(false);
  const leaving = useRef(false);
  const insets = useSafeAreaInsets();
  // The words of a button grow with the text size: so does the width it asks for, and the row wraps.
  const { fontScale } = useWindowDimensions();
  const navButton = [styles.navButton, { flexBasis: 96 * Math.max(1, fontScale) }];
  const { show, toast } = useToast({ tabbed: false });
  // A lock ends the review mode and the question about leaving: neither means anything any more.
  const review = reviewing && lock === null;
  const quit = quitting && lock === null;
  const locked = lock !== null;

  useAnnounce(room.lowNotice ? EXAM_LOW_NOTICE : null);
  useAnnounce(lock ? [LOCK_TEXT[lock], ...(room.unsaved > 0 ? [lock === 'submitted' ? EXAM_UNSAVED_BEFORE_SUBMIT : EXAM_UNSAVED_BEFORE_EXPIRY] : [])].join(' ') : null);
  useAnnounce(room.offline ? EXAM_ROOM.offline : null);
  useAnnounce(submit.busy ? EXAM_ROOM.submitting : null);
  useEffect(() => {
    if (room.notice) show(room.notice.text);
  }, [room.notice, show]);

  // A new question starts at its top with the screen reader on its part line.
  const heading = useRef<ComponentRef<typeof Text>>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const seen = useRef(false);
  const questionKey = current?.question.key;
  useEffect(() => {
    if (questionKey === undefined) return undefined;
    scroller.current?.scrollTo({ y: 0, animated: false });
    if (seen.current) return focusForScreenReader(heading.current);
    seen.current = true;
    return undefined;
  }, [questionKey, review]);

  const leave = () => (router.canGoBack() ? router.back() : router.replace(attempt ? `/exam/${attempt.testId}` : '/exam'));
  /** The clock sentence of the dialog is wrong for an attempt that is over: that one just leaves. */
  const close = () => (attempt && !locked ? setQuitting(true) : leave());
  const confirmQuit = async () => {
    if (leaving.current) return;
    leaving.current = true;
    await room.flushForLeave();
    leave();
  };
  const goTo = (index: number) => {
    setPanel(false);
    setReviewing(false);
    room.goTo(index);
  };
  const openSubmit = () => {
    setPanel(false);
    room.openSubmit();
  };

  // Android back does what the button in the corner does; an open sheet or dialog takes it first.
  const back = useRef(close);
  useEffect(() => {
    back.current = review ? () => setReviewing(false) : close;
  });
  useFocusEffect(
    useCallback(() => {
      const handler = BackHandler.addEventListener('hardwareBackPress', () => {
        back.current();
        return true;
      });
      return () => handler.remove();
    }, []),
  );

  const bar = !locked && room.listeningTitle !== null && room.audio.phase !== 'idle';
  const number = current?.number ?? 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="auto" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.top}>
          {review ? (
            <IconButton icon="arrow-left" label={EXAM_ROOM.reviewBack} onPress={() => setReviewing(false)} />
          ) : (
            <IconButton icon="x" label={EXAM_ROOM.quit} onPress={close} />
          )}
          <Text accessibilityRole="header" style={styles.title}>
            {review ? EXAM_ROOM.reviewTitle : (attempt?.test.title ?? '')}
          </Text>
        </View>
        {attempt && current ? (
          <>
            <View style={styles.status}>
              {/* Q140: a submitted attempt has no clock; an expired one keeps 00:00 without the warning. */}
              {lock === 'submitted' ? null : (
                <View style={styles.pill}>
                  <Icon name="clock" size={18} color={room.low ? color.red700 : semantic.textStrong} />
                  <Text accessibilityRole="timer" accessibilityLabel={timerLabel(room.remainingSeconds)} style={[styles.timer, room.low && styles.timerLow]}>
                    {formatTimer(room.remainingSeconds)}
                  </Text>
                </View>
              )}
              {review ? null : (
                <PressScale accessibilityRole="button" accessibilityLabel={roomCopy.openList(number, counts.total)} onPress={() => setPanel(true)} style={styles.count}>
                  <Text style={styles.countText}>{roomCopy.count(number, counts.total)}</Text>
                  <Icon name="chevron-down" size={18} color={semantic.textStrong} />
                </PressScale>
              )}
              {room.saveStatus ? (
                <View style={styles.saved}>
                  {room.saveStatus === 'saving' ? null : (
                    <Icon name={room.saveStatus === 'saved' ? 'check-circle-line' : 'x-circle'} size={16} color={room.saveStatus === 'saved' ? semantic.textBrand : color.red700} />
                  )}
                  <Text style={[styles.savedText, room.saveStatus === 'unsaved' && styles.unsavedText]}>{SAVE_TEXT[room.saveStatus]}</Text>
                </View>
              ) : null}
            </View>
            {room.low ? (
              <Text style={styles.low}>
                {EXAM_LOW_NOTICE}
              </Text>
            ) : null}
            <View style={styles.progress}>
              <ProgressBar label={EXAM_ROOM.progress} value={counts.answered} max={Math.max(1, counts.total)} />
            </View>
          </>
        ) : null}

        <ScrollView ref={scroller} style={styles.flex} contentContainerStyle={styles.main} keyboardShouldPersistTaps="handled">
          {room.phase === 'missing' ? (
            <StateBlock icon="file-question" tone="warn" title={EXAM_RESULT.missingTitle} text={EXAM_RESULT.missingText}>
              <Button label={EXAM_RESULT.toHome} size="md" onPress={() => router.replace('/home')} />
            </StateBlock>
          ) : room.phase !== 'ready' ? (
            <ScreenState status={room.phase} onRetry={() => void room.reload()} />
          ) : !attempt || !current ? (
            <Text style={styles.empty}>{EXAM_ROOM.empty}</Text>
          ) : (
            <>
              {room.offline ? (
                <View style={styles.offline}>
                  <View accessible accessibilityRole="alert" style={styles.offlineMessage}>
                    <Icon name="wifi-off" size={18} color={color.alertErrorText} />
                    <Text style={styles.offlineText}>{EXAM_ROOM.offline}</Text>
                  </View>
                  <Button label={EXAM_ROOM.retry} size="md" variant="outline" onPress={room.retrySaves} />
                </View>
              ) : null}
              {lock ? <Locked room={room} lock={lock} attemptId={attempt.id} testId={attempt.testId} /> : null}
              {review ? (
                <ExamReview flat={room.flat} states={room.states} index={room.index} counts={counts} busy={submit.busy} onPick={goTo} onSubmit={openSubmit} onContinue={() => setReviewing(false)} />
              ) : (
                <>
                  <ExamQuestionBody
                    key={current.question.key}
                    entry={current}
                    draft={room.draft}
                    locked={locked}
                    imageUri={room.imageUri}
                    audio={room.clip}
                    error={room.fillError}
                    headingRef={heading}
                    onChange={room.change}
                    onSubmit={room.commit}
                    onImageRetry={room.reloadGrants}
                  />
                  {locked ? null : <Text style={styles.fine}>{roomCopy.footer(formatTimer(room.remainingSeconds))}</Text>}
                </>
              )}
            </>
          )}
        </ScrollView>

        {attempt && current && !review ? (
          <View accessibilityLabel={EXAM_ROOM.nav} style={[styles.nav, !bar && { paddingBottom: space[3] + insets.bottom }]}>
            <Button label={EXAM_ROOM.previous} size="md" variant="outline" disabled={room.index === 0} style={navButton} onPress={() => goTo(room.index - 1)} />
            {/* The filled bookmark and the selected state say it; the colour does not change. */}
            <Button
              label={EXAM_ROOM.flag}
              size="md"
              variant="outline"
              disabled={locked}
              accessibilityState={{ selected: room.flagged, disabled: locked }}
              // Keyed: react-native-svg keeps the fill of the path it reuses, so the outline would stay filled.
              leading={<Icon key={room.flagged ? 'on' : 'off'} name={room.flagged ? 'bookmark-fill' : 'bookmark'} size={18} color={semantic.textStrong} />}
              style={navButton}
              onPress={room.toggleFlag}
            />
            {room.index < counts.total - 1 ? (
              <Button label={EXAM_ROOM.next} size="md" style={navButton} onPress={() => goTo(room.index + 1)} />
            ) : (
              <Button label={EXAM_ROOM.submit} size="md" disabled={locked || submit.busy} style={navButton} onPress={openSubmit} />
            )}
          </View>
        ) : null}
        {bar && room.listeningTitle !== null ? <ExamListeningBar title={room.listeningTitle} {...room.audio} onRetry={room.audio.retry} /> : null}
      </KeyboardAvoidingView>

      <ExamQuestionPanel
        open={panel}
        flat={room.flat}
        states={room.states}
        index={room.index}
        counts={counts}
        locked={locked}
        busy={submit.busy}
        onPick={goTo}
        onReview={() => {
          setPanel(false);
          setReviewing(true);
        }}
        onSubmit={openSubmit}
        onClose={() => setPanel(false)}
      />

      <Dialog open={submit.open} testID="exam-submit-dialog" title={EXAM_ROOM.submitTitle} onClose={room.closeSubmit}>
        {counts.unanswered > 0 ? <Text style={styles.dialogText}>{roomCopy.unanswered(counts.unanswered)}</Text> : null}
        {counts.flagged > 0 ? <Text style={styles.dialogText}>{roomCopy.flaggedCount(counts.flagged)}</Text> : null}
        <Text style={styles.dialogText}>{EXAM_ROOM.submitNoEdit}</Text>
        {room.unsaved > 0 ? <Text style={styles.dialogText}>{roomCopy.unsavedCount(room.unsaved)}</Text> : null}
        <ErrorAlert message={submit.error} />
        {submit.busy ? (
          <Text style={styles.dialogText}>
            {EXAM_ROOM.submitting}
          </Text>
        ) : null}
        <View style={styles.dialogActions}>
          <Button label={EXAM_ROOM.quitStay} size="md" variant="outline" disabled={submit.busy} onPress={room.closeSubmit} />
          {/* Busy, not `disabled`: it keeps the screen reader's focus; the hook lets one POST through. */}
          <Button label={EXAM_ROOM.submit} size="md" accessibilityState={{ busy: submit.busy }} style={submit.busy && styles.waiting} onPress={() => void room.confirmSubmit()} />
        </View>
      </Dialog>

      <Dialog open={quit} title={EXAM_ROOM.quitTitle} onClose={() => setQuitting(false)}>
        <Text style={styles.dialogText}>{roomCopy.quitBody(room.pending)}</Text>
        <View style={styles.dialogActions}>
          <Button label={EXAM_ROOM.quitStay} size="md" variant="outline" onPress={() => setQuitting(false)} />
          <Button label={EXAM_ROOM.quitLeave} size="md" style={styles.danger} onPress={() => void confirmQuit()} />
        </View>
      </Dialog>
      {toast}
    </SafeAreaView>
  );
}

function IconButton({ icon, label, onPress }: { icon: 'x' | 'arrow-left'; label: string; onPress: () => void }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.close}>
      <Icon name={icon} size={25.6} strokeWidth={2} color={semantic.textStrong} />
    </PressScale>
  );
}

/** Why the room is locked and, once the server has a result (Q164), the way to it. */
function Locked({ room, lock, attemptId, testId }: { room: ExamRoom; lock: ExamLock; attemptId: number; testId: number }) {
  const styles = useStyles();
  useAnnounce(room.resultUnconfirmed ? `${EXAM_RESULT.unavailableTitle}. ${EXAM_RESULT.unavailableText}` : null);
  return (
    <View style={styles.locked}>
      {/* The message alone is one element: VoiceOver cannot reach a button inside an `accessible` view. */}
      <View accessible accessibilityRole="alert">
        <Text style={styles.lockedText}>{LOCK_TEXT[lock]}</Text>
        {room.unsaved > 0 ? <Text style={styles.lockedText}>{lock === 'submitted' ? EXAM_UNSAVED_BEFORE_SUBMIT : EXAM_UNSAVED_BEFORE_EXPIRY}</Text> : null}
      </View>
      {room.resultAvailable ? (
        <View style={styles.lockedActions}>
          <Button label={EXAM_ROOM.viewResult} size="md" onPress={() => router.replace(`/exam/result/${attemptId}`)} />
          <Button label={EXAM_ROOM.backToIntro} size="md" variant="outline" onPress={() => router.dismissTo(`/exam/${testId}`)} />
        </View>
      ) : room.resultUnconfirmed ? (
        <View style={styles.lockedActions}>
          <View accessible>
            <Text style={styles.lockedText}>{EXAM_RESULT.unavailableTitle}</Text>
            <Text style={styles.lockedNote}>{EXAM_RESULT.unavailableText}</Text>
          </View>
          <Button label={EXAM_ROOM.retry} size="md" variant="outline" onPress={room.retryResult} />
        </View>
      ) : null}
    </View>
  );
}

function Dialog({ open, title, testID, onClose, children }: { open: boolean; title: string; testID?: string; onClose: () => void; children: ReactNode }) {
  const styles = useStyles();
  return (
    <FadeModal visible={open} onRequestClose={onClose}>
      <View style={styles.scrim}>
        <Rise testID={testID} style={styles.dialog} accessibilityViewIsModal>
          {/* Scrolls: at large font on a small screen the two buttons must stay reachable. */}
          <ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialogBody}>
            <Text accessibilityRole="header" style={styles.dialogTitle}>
              {title}
            </Text>
            {children}
          </ScrollView>
        </Rise>
      </View>
    </FadeModal>
  );
}

const column = { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space[4] } as const;

const useStyles = makeStyles(({ semantic, color }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  flex: { flex: 1 },
  top: { ...column, flexDirection: 'row', alignItems: 'center', paddingTop: space[2], paddingLeft: space[1] },
  close: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, paddingLeft: space[2], fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  // Wraps under large text: the clock, the count and the save line each keep their full width.
  status: { ...column, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2], marginTop: space[2] },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space[1], minHeight: 32, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  timer: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong, fontVariant: ['tabular-nums'] },
  timerLow: { color: color.red700 },
  count: { flexDirection: 'row', alignItems: 'center', gap: space[1], minHeight: MIN_TOUCH, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  countText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong, fontVariant: ['tabular-nums'] },
  saved: { flexDirection: 'row', alignItems: 'center', gap: space[1], marginLeft: 'auto' },
  savedText: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textMuted },
  unsavedText: { color: color.red700 },
  low: { ...column, marginTop: space[1], fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.red700 },
  progress: { ...column, marginTop: space[2] },
  main: { ...column, paddingTop: space[4], paddingBottom: space[6], gap: space[4] },
  empty: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted, textAlign: 'center', paddingTop: space[6] },
  offline: { gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: color.alertErrorBorder, backgroundColor: color.red100 },
  offlineMessage: { flexDirection: 'row', gap: space[2] },
  offlineText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: color.alertErrorText },
  locked: { gap: space[3], padding: space[4], borderRadius: radius.md, borderWidth: 1, borderColor: color.amber500, backgroundColor: color.amber100 },
  lockedText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, lineHeight: 22, color: color.amberText },
  lockedNote: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: color.amberText },
  lockedActions: { gap: space[2] },
  fine: { fontFamily: font.sans, fontSize: fontSize.xs, lineHeight: 17, color: semantic.textMuted },
  // Wraps: three labels do not fit one row at the largest text sizes.
  nav: { ...column, flexDirection: 'row', flexWrap: 'wrap', gap: space[2], paddingTop: space[3], paddingBottom: space[3], borderTopWidth: 1, borderTopColor: semantic.borderDefault, backgroundColor: semantic.surfaceCanvas },
  navButton: { flexGrow: 1, flexBasis: 96, paddingHorizontal: space[2] },
  waiting: { opacity: 0.5 },
  scrim: { flex: 1, justifyContent: 'center', padding: space[4], backgroundColor: color.scrim },
  dialog: { maxHeight: '100%', borderRadius: 20, backgroundColor: semantic.surfaceCard },
  dialogScroll: { flexGrow: 0 },
  dialogBody: { gap: space[3], padding: space[6] },
  dialogTitle: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  dialogText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted },
  dialogActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[3], marginTop: space[2] },
  // `.btn--danger` of the learner app (Q93).
  danger: { backgroundColor: color.red700 },
}));

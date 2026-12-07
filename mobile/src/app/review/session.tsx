/**
 * Phiên ôn (flashcards.html; behaviour and states of web review-session.tsx; PO 07/12/2026: faces,
 * grade buttons and summary as the web), M7.7c Pha D.
 */
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { LessonAudioProvider, useLessonAudio } from '../../audio/lesson-audio';
import { intervalLabel, progressCounter, REVIEW_GRADES } from '../../review/review-model';
import { useReviewSession } from '../../review/use-review-session';
import { color, font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, semantic, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { BarButton, DictionaryBar, m03, useLargeText } from '../../ui/dictionary-bar';
import { Icon } from '../../ui/icon';
import { ProgressBar } from '../../ui/progress';
import { ReviewCard } from '../../ui/review-card';
import { ReviewSettings } from '../../ui/review-settings';
import { ReviewSummaryScreen } from '../../ui/review-summary';
import { STATE_TEXT } from '../../ui/screen-state';
import { useAnnounce } from '../../ui/use-announce';

const END_QUESTION = 'Kết thúc phiên ôn bây giờ? Thẻ chưa chấm vẫn còn đến hạn.';
const GRADE_FAILED = 'Chưa lưu được kết quả. Kiểm tra kết nối rồi thử lại.';

const close = () => (router.canGoBack() ? router.back() : router.replace('/review'));
// Back to the overview under this screen (or onto one, from a deep link).
const toOverview = () => router.dismissTo('/review');

/** The states without a card: web `.rv-state`. */
function State({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  useAnnounce(text ? `${title}. ${text}` : title);
  return (
    <View style={styles.state} accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" style={styles.stateTitle}>
        {title}
      </Text>
      {text ? <Text style={styles.stateText}>{text}</Text> : null}
      {children ? <View style={styles.stateActions}>{children}</View> : null}
    </View>
  );
}

function Session() {
  const audio = useLessonAudio();
  const review = useReviewSession(audio.stop);
  const { phase, item, state, flipped, pending, unsent } = review;
  const [settings, setSettings] = useState(false);
  const [ending, setEnding] = useState(false);
  const large = useLargeText();
  const insets = useSafeAreaInsets();
  useAnnounce(unsent ? GRADE_FAILED : null);

  if (phase.kind === 'done') {
    const finished = review.sessionId;
    return (
      <ReviewSummaryScreen
        summary={phase.summary}
        forgotten={review.forgotten}
        onBack={toOverview}
        onRetry={
          phase.summary.again > 0 && finished !== null
            ? () => {
                // A sheet left open when the session ended must not come back over the next one.
                setSettings(false);
                review.startOver(finished);
              }
            : null
        }
      />
    );
  }

  const planned = state?.plannedCount ?? 0;
  const reviewed = state?.reviewedCount ?? 0;
  const shown = Math.min(reviewed + 1, planned);
  const cards = phase.kind === 'cards' && item;

  const grades = cards ? (
    <View accessibilityLabel="Bạn nhớ từ này thế nào?" style={[styles.rate, large ? styles.rateLarge : { paddingBottom: space[3] + insets.bottom }]}>
      {REVIEW_GRADES.map((entry) => {
        const interval = intervalLabel(item.preview[entry.grade].dueAt, review.shownAt);
        const disabled = pending || !flipped;
        return (
          <Pressable
            key={entry.grade}
            accessibilityRole="button"
            accessibilityLabel={`${entry.label}, gặp lại sau ${interval}`}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => void review.grade(entry.grade)}
            style={({ pressed }) => [styles.rateButton, large && styles.rateHalf, entry.grade === 'good' && styles.good, disabled && styles.disabled, pressed && styles.pressed]}
          >
            <Text style={[styles.rateLabel, entry.grade === 'again' && styles.again]}>{entry.label}</Text>
            <Text style={styles.rateWhen}>{interval}</Text>
          </Pressable>
        );
      })}
    </View>
  ) : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <DictionaryBar
        title="Ôn tập"
        backIcon="x"
        backLabel="Đóng phiên ôn tập"
        onBack={close}
        end={<BarButton icon="settings" label="Cài đặt ôn tập" onPress={() => setSettings(true)} />}
      />
      <View style={styles.body}>
        <ScrollView contentContainerStyle={styles.main}>
          <View style={styles.column}>
            {phase.kind === 'loading' || phase.kind === 'finishing' ? (
              <View style={styles.state}>
                <ActivityIndicator color={color.jade800} />
                <Text accessibilityLiveRegion="polite" style={styles.stateText}>
                  Đang tải phiên ôn…
                </Text>
              </View>
            ) : null}
            {phase.kind === 'empty' ? (
              <State title="Không có thẻ đến hạn" text="Lưu thêm từ khi học hoặc tra từ, thẻ sẽ đến hạn để ôn.">
                <Button label="Lộ trình học" size="md" variant="outline" onPress={() => router.replace('/learn')} />
                <Button label="Tra từ" size="md" onPress={() => router.replace('/dictionary')} />
              </State>
            ) : null}
            {phase.kind === 'limit' ? (
              <State title="Bạn đã ôn đủ số thẻ hôm nay" text="Thẻ còn lại sẽ chờ đến ngày mai. Đổi số thẻ mỗi ngày trong Cài đặt ôn tập.">
                <Button label="Về Ôn tập" size="md" variant="outline" onPress={toOverview} />
                <Button label="Cài đặt ôn tập" size="md" onPress={() => setSettings(true)} />
              </State>
            ) : null}
            {phase.kind === 'failed' ? (
              <State title="Chưa tải được phiên ôn" text={phase.offline ? STATE_TEXT.offline : STATE_TEXT.error}>
                <Button label="Thử lại" size="md" onPress={() => void review.retry()} />
              </State>
            ) : null}
            {phase.kind === 'expired' ? (
              <State title="Phiên ôn đã hết hạn">
                <Button label="Bắt đầu phiên mới" size="md" onPress={() => review.startOver()} />
              </State>
            ) : null}

            {cards ? (
              <>
                <View style={styles.top}>
                  <Text testID="review-counter" accessible={false} importantForAccessibility="no" style={styles.counter}>
                    {progressCounter(reviewed, planned)}
                  </Text>
                  <View style={styles.bar}>
                    <ProgressBar label="Tiến độ phiên ôn tập" value={shown} max={planned} text={`Thẻ ${shown} trên ${planned}`} />
                  </View>
                </View>
                <ReviewCard item={item} flipped={flipped} onFlip={review.flip} />
                {unsent ? (
                  <View style={styles.failed}>
                    <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.failedText}>
                      {GRADE_FAILED}
                    </Text>
                    {/* Q266: nothing is graded from the front, so neither is it resent from there. */}
                    <Button label="Thử lại" size="md" variant="outline" disabled={pending || !flipped} onPress={() => void review.grade(unsent)} />
                  </View>
                ) : null}
                {large ? grades : null}
                <View style={styles.tip}>
                  <Icon name="lightbulb" size={17} color={color.stone600} />
                  <Text style={styles.tipText}>Mẹo: ôn đều mỗi ngày giúp nhớ lâu hơn</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Kết thúc phiên" accessibilityState={{ disabled: pending }} disabled={pending} onPress={() => setEnding(true)} style={styles.end}>
                  <Text style={styles.endText}>Kết thúc phiên</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </ScrollView>
        {/* Q261: stays at the bottom, except with large text where it would cover the card. */}
        {large ? null : grades}
      </View>

      {settings ? (
        <ReviewSettings
          onClose={() => setSettings(false)}
          // A higher limit or another level can start what could not start before.
          onSaved={() => {
            if (phase.kind === 'limit' || phase.kind === 'empty') void review.reload();
          }}
        />
      ) : null}
      <Modal visible={ending} transparent animationType="fade" onRequestClose={() => setEnding(false)}>
        <View style={styles.scrim}>
          <View style={styles.dialog} accessibilityViewIsModal>
            <Text style={styles.dialogText}>{END_QUESTION}</Text>
            <View style={styles.dialogActions}>
              <Button label="Tiếp tục ôn" size="md" variant="outline" onPress={() => setEnding(false)} />
              <Button
                testID="end-confirm"
                label="Kết thúc phiên"
                size="md"
                onPress={() => {
                  setEnding(false);
                  audio.stop();
                  void review.end();
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export default function ReviewSessionScreen() {
  return (
    <LessonAudioProvider>
      <Session />
    </LessonAudioProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingHorizontal: space[5], paddingBottom: space[6] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center' },
  state: { alignItems: 'center', gap: space[3], paddingVertical: space[12] },
  stateTitle: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: m03.ink, textAlign: 'center' },
  stateText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted, textAlign: 'center' },
  stateActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[3] },
  top: { flexDirection: 'row', alignItems: 'center', gap: space[4], minHeight: 48 },
  counter: { minWidth: 44, fontFamily: font.sansMedium, fontSize: 13, color: m03.ink },
  bar: { flex: 1 },
  failed: { alignItems: 'center', gap: space[2], paddingTop: space[3] },
  failedText: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: color.alertErrorText, textAlign: 'center' },
  rate: { flexDirection: 'row', gap: space[2], paddingVertical: space[3], paddingHorizontal: space[4], backgroundColor: semantic.surfaceCard },
  rateLarge: { flexWrap: 'wrap', paddingHorizontal: 0, marginTop: space[3] },
  // PO 07/12 (web Q344): neutral buttons; only "Chưa nhớ" is red and "Tốt" has the brand border.
  rateButton: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', paddingVertical: space[1], paddingHorizontal: space[1], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: 12, backgroundColor: semantic.surfaceCard },
  rateHalf: { flexBasis: '45%' },
  good: { borderColor: color.navy900 },
  disabled: { opacity: 0.55 },
  pressed: { transform: [{ translateY: 1 }] },
  rateLabel: { fontFamily: font.sansSemiBold, fontSize: 13, color: color.navy900, textAlign: 'center' },
  again: { color: color.red700 },
  rateWhen: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted, textAlign: 'center' },
  tip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[1], marginTop: space[4] },
  tipText: { flexShrink: 1, fontFamily: font.sans, fontSize: 12, color: m03.ink, textAlign: 'center' },
  end: { minHeight: MIN_TOUCH, alignSelf: 'center', justifyContent: 'center', marginTop: space[2], paddingHorizontal: space[3] },
  endText: { fontFamily: font.sansSemiBold, fontSize: 14, color: semantic.textMuted, textDecorationLine: 'underline' },
  scrim: { flex: 1, justifyContent: 'center', padding: space[4], backgroundColor: color.scrim },
  dialog: { gap: space[4], padding: space[6], borderRadius: 20, backgroundColor: semantic.surfaceCard },
  dialogText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textStrong },
  dialogActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[3] },
});

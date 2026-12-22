/**
 * The placement result (spec §4.4, §4.5; mockup mobile/placement-result.html without the 12-week
 * roadmap and "Xem lộ trình", Q383; behaviour and words of the web).
 */
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { BackHandler, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { resetTo } from '../../../auth/reset-stack';
import {
  applyLabel,
  CONFIDENCE_LABELS,
  CONFIDENCE_REASONS,
  placementDuration,
  recommendedLabel,
  recommendedRung,
} from '../../../placement/placement-result-model';
import { usePlacementApply, type ShownResult } from '../../../placement/use-placement-apply';
import { makeStyles, useTheme } from '../../../theme/theme';
import { font, fontSize, MIN_TOUCH, radius, space } from '../../../theme/tokens';
import { Button } from '../../../ui/button';
import { Icon, type IconName } from '../../../ui/icon';
import { PlacementHero } from '../../../ui/placement-hero';
import { PlacementSkills } from '../../../ui/placement-skills';
import { Rise } from '../../../ui/rise';
import { ScreenState, StaleBanner } from '../../../ui/screen-state';
import { focusForScreenReader } from '../../../ui/screen-reader-focus';
import { useAnnounce } from '../../../ui/use-announce';

const TEST_ROUTE = '/onboarding/placement/test';
const APPLIED = 'Bạn đã áp dụng kết quả này.';

/** Back to the screen underneath; the test replaces itself with the result, so there may be none. */
function leave() {
  if (router.canGoBack()) router.back();
  else resetTo('/home');
}

export default function PlacementResultScreen() {
  const styles = useStyles();
  const view = usePlacementApply();
  useFocusEffect(
    useCallback(() => {
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        if (router.canGoBack()) return false;
        resetTo('/home');
        return true;
      });
      return () => back.remove();
    }, []),
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="auto" />
      {view.shown ? (
        <ResultBody {...view} shown={view.shown} />
      ) : (
        <View>
          <ScreenState status={view.status} onRetry={view.reload} />
          <TextLink label="Về trang chủ" onPress={() => resetTo('/home')} />
        </View>
      )}
    </SafeAreaView>
  );
}

function ResultBody({
  shown,
  status,
  reload,
  applied,
  pending,
  problem,
  focusTick,
  apply,
  tryAgain,
}: ReturnType<typeof usePlacementApply> & { shown: ShownResult }) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const { result, textbook, goalRung } = shown;
  const label = recommendedLabel(result);
  const rung = recommendedRung(result);
  const lead = result.atLeast ? 'Bạn đạt ít nhất ' : 'Bạn nên bắt đầu từ ';
  const sure = result.confidence === 'sufficient';
  const reasons = result.confidenceReasons.map((reason) => CONFIDENCE_REASONS[reason]);
  const heading = useRef<ComponentRef<typeof Text>>(null);
  // The confirming button, "Vào lộ trình" once applied, or the way home once only for reference.
  const main = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => focusForScreenReader(heading.current), []);
  useEffect(() => (focusTick > 0 ? focusForScreenReader(main.current) : undefined), [focusTick]);
  // Said when this visit found it out; a result opened already applied just shows the note (use-announce.ts).
  // Each failure is a new object, so a retry that fails the same way is read out again.
  useAnnounce(applied ? (focusTick > 0 ? APPLIED : null) : (problem?.message ?? null), applied ? null : problem);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <StaleBanner status={status} onRetry={reload} />
      <Rise style={styles.hero}>
        <PlacementHero rung={rung} />
        <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={leave} style={styles.back}>
          <Icon name="arrow-left" size={22} color={semantic.textStrong} />
        </Pressable>
      </Rise>

      <View style={styles.body}>
        <Rise index={1}>
          <Text ref={heading} accessibilityRole="header" style={styles.title}>
            {lead}
            <Text style={styles.level}>{label}</Text>
          </Text>
          {!result.atLeast && rung !== null && rung < 9 ? <Text style={styles.sub}>{`Cùng bứt phá lên HSK ${rung + 1} nhé!`}</Text> : null}
          <View style={styles.counts}>
            <Text style={styles.count}>{`${result.correctCount}/${result.answeredCount} câu đúng`}</Text>
            <Text style={styles.time}>{`Thời gian ${placementDuration(result.durationSeconds)}`}</Text>
          </View>
          <View style={[styles.badge, !sure && styles.badgeWarn]} accessible accessibilityLabel={CONFIDENCE_LABELS[result.confidence]}>
            <Icon name={sure ? 'check-circle' : 'info'} size={16} color={sure ? semantic.textBrand : color.amberText} />
            <Text style={[styles.badgeText, !sure && styles.badgeTextWarn]}>{CONFIDENCE_LABELS[result.confidence]}</Text>
          </View>
          {!sure && reasons.length > 0 ? (
            <View style={styles.reasons} accessible accessibilityLabel={`Vì sao đây là kết quả tạm. ${reasons.join(' ')}`}>
              {reasons.map((reason) => (
                <Text key={reason} style={styles.reason}>
                  {reason}
                </Text>
              ))}
            </View>
          ) : null}
        </Rise>

        <Rise index={2}>
          <Text accessibilityRole="header" style={styles.h2}>
            Phân tích kỹ năng
          </Text>
          <PlacementSkills skills={result.skills} />
          <Text style={styles.fine}>Điểm kỹ năng dùng để gợi ý bài học, không phải điểm thi HSK.</Text>
        </Rise>

        <Rise index={3}>
          <View style={styles.actions}>
            {applied ? (
              <>
                <Note icon="check-circle" text={APPLIED} />
                <MainButton ref={main} label="Vào lộ trình" onPress={() => resetTo('/home')} />
              </>
            ) : textbook ? (
              <Note icon="info" text="Bạn đang học khoá giáo trình nên kết quả này chỉ để tham khảo." />
            ) : (
              <MainButton
                ref={main}
                label={pending ? 'Đang áp dụng…' : applyLabel(result, goalRung)}
                busy={pending}
                onPress={() => void apply()}
              />
            )}

            {problem && !applied ? (
              <Rise style={styles.alert}>
                <Text accessible accessibilityRole="alert" style={styles.alertText}>
                  {problem.message}
                </Text>
                {problem.action === 'apply' || problem.action === 'reload' ? (
                  <Button label="Thử lại" size="md" variant="outline" style={styles.edge} disabled={pending} onPress={() => void tryAgain()} />
                ) : null}
                {/* The goal step belongs to onboarding, which moves forward by replacing: no result may stay underneath. */}
                {problem.action === 'goal' ? (
                  <Button label="Đặt mục tiêu" size="md" variant="outline" style={styles.edge} onPress={() => resetTo(`/onboarding/goal?band=${rung ?? 1}`)} />
                ) : null}
                {problem.action === 'test' ? (
                  <Button label="Mở bài kiểm tra" size="md" variant="outline" style={styles.edge} onPress={() => router.replace(TEST_ROUTE)} />
                ) : null}
              </Rise>
            ) : null}

            <Button
              label="Xem lại từng câu"
              size="md"
              variant="outline"
              style={[styles.secondary, styles.edge]}
              // This screen stays underneath the review: a late answer to apply would pull the learner off it.
              disabled={pending}
              onPress={() => router.push(`/onboarding/placement/review/${result.id}`)}
            />
            <Button
              label="Làm lại"
              size="md"
              variant="outline"
              style={[styles.secondary, styles.edge]}
              leading={<Icon name="rotate-cw" size={18} color={semantic.textStrong} />}
              // `replace`: the result of the old attempt must not wait under the new one.
              onPress={() => router.replace(TEST_ROUTE)}
            />
            {applied ? null : textbook ? (
              <TextLink ref={main} label="Về trang chủ" onPress={() => resetTo('/home')} />
            ) : (
              <TextLink label="Để sau" onPress={() => resetTo('/home')} />
            )}
          </View>

          <Text style={styles.fine}>Kết quả này chỉ là gợi ý ban đầu. Bạn có thể làm lại bài xếp trình độ trong Hồ sơ.</Text>
        </Rise>
      </View>
    </ScrollView>
  );
}

function MainButton({ ref, label, busy, onPress }: { ref: React.Ref<ComponentRef<typeof View>>; label: string; busy?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Button
      ref={ref}
      label={label}
      size="md"
      trailing="arrow-right"
      busy={busy}
      style={styles.main}
      labelStyle={styles.mainLabel}
      onPress={onPress}
    />
  );
}

function Note({ icon, text }: { icon: IconName; text: string }): ReactNode {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
    <View style={styles.note} accessible>
      <Icon name={icon} size={18} color={semantic.textBrand} />
      <Text style={styles.noteText}>{text}</Text>
    </View>
  );
}

function TextLink({ ref, label, onPress }: { ref?: React.Ref<ComponentRef<typeof View>>; label: string; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable ref={ref} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.link}>
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { paddingBottom: space[6], width: '100%', maxWidth: 480, alignSelf: 'center' },
  // `.pr__hero`, `.pr__back`.
  hero: { marginTop: space[10] },
  // Over the art, 1.5cqw in and 3.6cqw down.
  back: { position: 'absolute', left: 6, top: 14, width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 22 },
  // `.pr__title`, `.pr__sub`.
  title: { fontFamily: font.serifBold, fontSize: 24, lineHeight: 34, color: semantic.textStrong, textAlign: 'center' },
  level: { color: semantic.textBrand },
  sub: { marginTop: 4, fontFamily: font.sans, fontSize: 14, lineHeight: 21, color: semantic.textMuted, textAlign: 'center' },
  counts: { marginTop: space[3], flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: space[4], rowGap: 2 },
  count: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  time: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted },
  badge: {
    marginTop: space[2],
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: space[3],
    borderRadius: radius.pill,
    backgroundColor: semantic.surfaceFaint,
  },
  badgeWarn: { backgroundColor: color.amber100 },
  badgeText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand },
  badgeTextWarn: { color: color.amberText },
  reasons: { marginTop: space[2], gap: 4 },
  reason: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted, textAlign: 'center' },
  h2: { marginTop: space[5], fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  fine: { marginTop: space[2], fontFamily: font.sans, fontSize: fontSize.xs, lineHeight: 18, color: semantic.textMuted, textAlign: 'center' },
  actions: { marginTop: space[5], gap: space[3] },
  // `.pr__footer .btn`.
  main: { minHeight: 60, borderRadius: 14, paddingVertical: space[2] },
  mainLabel: { flexShrink: 1, fontSize: 17 },
  secondary: { minHeight: 48 },
  // Q548: the edge of a control is 3:1.
  edge: { borderColor: semantic.borderControl },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    padding: space[3],
    borderRadius: radius.md,
    backgroundColor: semantic.surfaceFaint,
  },
  noteText: { flex: 1, fontFamily: font.sansMedium, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textStrong },
  alert: { gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: color.alertErrorBorder, backgroundColor: color.red100 },
  alertText: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: color.alertErrorText },
  link: { minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2] },
  linkText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textBrand },
}));

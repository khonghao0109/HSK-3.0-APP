import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { makeStyles, type Theme, useTheme } from '../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH } from '../theme/tokens';
import { Icon } from '../ui/icon';
import { Rise } from '../ui/rise';

const TOTAL_STEPS = 5;

/** `.ob` of onboarding-*.html: back, progress dots, "n/5", serif title, sub, sticky footer. They rise in turn; a step gives its own parts `Rise` 1 to 3. */
export function OnboardingFrame({
  step,
  title,
  titleRef,
  subtitle,
  back,
  footer,
  children,
}: {
  step: number;
  title: string;
  /** For screen-reader focus. */
  titleRef?: Ref<ComponentRef<typeof Text>>;
  subtitle?: string;
  /** A route to replace with, or what "Quay lại" does on the same screen. */
  back: string | (() => void) | null;
  footer: ReactNode;
  children: ReactNode;
}) {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {/* Light: Home may stay mounted underneath with light icons. */}
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={styles.main}>
        <View style={styles.top}>
          {back ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại"
              onPress={typeof back === 'string' ? () => router.replace(back) : back}
              style={styles.back}
            >
              <Icon name="arrow-left" size={22} strokeWidth={2} color={semantic.textStrong} />
            </Pressable>
          ) : (
            <View style={styles.back} />
          )}
          <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {Array.from({ length: TOTAL_STEPS }, (_, index) => (
              <View key={index} style={[styles.dot, index + 1 === step && styles.dotOn]} />
            ))}
          </View>
          <Text style={styles.step} accessibilityLabel={`Bước ${step} trên ${TOTAL_STEPS}`}>
            {step}/{TOTAL_STEPS}
          </Text>
        </View>
        <Rise>
          <Text ref={titleRef} accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
        </Rise>
        {children}
      </ScrollView>
      <View style={styles.footer}>{footer ? <Rise index={3}>{footer}</Rise> : null}</View>
    </SafeAreaView>
  );
}

const obFactory = ({ semantic }: Theme) =>
  StyleSheet.create({
  h2: { marginTop: 30, fontFamily: font.sansSemiBold, fontSize: 19, color: semantic.textStrong },
  // `.mc-note`: mint box with a jade info icon.
  note: {
    marginTop: 16,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceBand,
  },
  noteText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  });
export const useObStyles = makeStyles(obFactory);
/** Light only: kept for goal.tsx and plan.tsx until they move to `useObStyles`. */

const useStyles = makeStyles(({ semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingTop: 24, paddingHorizontal: 21, paddingBottom: 24 },
  top: { flexDirection: 'row', alignItems: 'center', marginLeft: -11 },
  back: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 18 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: semantic.borderStrong },
  dotOn: { width: 12, height: 12, borderRadius: 6, backgroundColor: semantic.textBrand },
  step: { width: MIN_TOUCH, textAlign: 'right', fontFamily: font.sansMedium, fontSize: 15, color: semantic.textStrong },
  // The padding is the first 4 above the next line: at large text Android cut the tails of the last line there.
  title: { marginTop: 26, paddingBottom: 4, fontFamily: font.serifBold, fontSize: 21.4, lineHeight: 28, color: semantic.textStrong },
  sub: { marginTop: 2, fontFamily: font.sans, fontSize: 15, lineHeight: 22, color: semantic.textMuted },
  footer: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 21, paddingTop: 12, paddingBottom: 24 },
}));

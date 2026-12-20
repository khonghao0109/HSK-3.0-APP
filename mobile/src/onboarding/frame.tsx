import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { color, font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, semantic } from '../theme/tokens';
import { Icon } from '../ui/icon';

const TOTAL_STEPS = 5;

/** `.ob` of onboarding-*.html: back, progress dots, "n/5", serif title, sub, sticky footer. */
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
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {/* Light: Home may stay mounted underneath with light icons. */}
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={styles.main}>
        <View style={styles.top}>
          {back ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại"
              onPress={typeof back === 'string' ? () => router.replace(back) : back}
              style={styles.back}
            >
              <Icon name="arrow-left" size={22} strokeWidth={2} color={color.navy900} />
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
        <Text ref={titleRef} accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
        {children}
      </ScrollView>
      <View style={styles.footer}>{footer}</View>
    </SafeAreaView>
  );
}

export const obStyles = StyleSheet.create({
  h2: { marginTop: 30, fontFamily: font.sansSemiBold, fontSize: 19, color: color.navy900 },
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingTop: 24, paddingHorizontal: 21, paddingBottom: 24 },
  top: { flexDirection: 'row', alignItems: 'center', marginLeft: -11 },
  back: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  dots: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 18 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: semantic.borderStrong },
  dotOn: { width: 12, height: 12, borderRadius: 6, backgroundColor: color.jade600 },
  step: { width: MIN_TOUCH, textAlign: 'right', fontFamily: font.sansMedium, fontSize: 15, color: color.navy900 },
  title: { marginTop: 26, fontFamily: font.serifBold, fontSize: 21.4, lineHeight: 28, color: color.navy900 },
  sub: { marginTop: 6, fontFamily: font.sans, fontSize: 15, lineHeight: 22, color: semantic.textMuted },
  footer: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: 21, paddingTop: 12, paddingBottom: 24 },
});

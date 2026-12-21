import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { makeStyles, THEMES, useTheme, type Theme } from '../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH } from '../theme/tokens';
import { Button } from './button';
import { Icon, Logo } from './icon';
import { Rise } from './rise';
import { ToastText } from './toast';

const COMING_SOON = 'Tính năng sắp ra mắt.';

/** `.auth` of sign-in.html / sign-up.html: back, title, form slot, social buttons, legal line. */
export function AuthScreen({
  subtitle,
  children,
  terms,
  onSocial,
}: {
  subtitle: string;
  children: ReactNode;
  /** Replaces the passive legal line (sign-up puts its consent checkbox here, Q188). */
  terms?: ReactNode;
  /** M2.1e: Google/Facebook sign-in; resolves to a sentence to show, or null. Apple stays "coming soon" (Q448). */
  onSocial?: (provider: 'google' | 'facebook') => Promise<string | null>;
}) {
  const styles = useStyles();
  const authStyles = useAuthStyles();
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const showToast = (message: string) => {
    if (timer.current) clearTimeout(timer.current);
    setToast(message);
    AccessibilityInfo.announceForAccessibility(message);
    timer.current = setTimeout(() => setToast(null), 2400);
  };
  const showComingSoon = () => showToast(COMING_SOON);
  const press = async (provider: 'Google' | 'Apple' | 'Facebook') => {
    if (provider === 'Apple' || !onSocial) {
      showComingSoon();
      return;
    }
    const message = await onSocial(provider === 'Google' ? 'google' : 'facebook');
    if (message) showToast(message);
  };

  return (
    <AuthFrame fallback="/welcome">
      <Rise>
        <Text accessibilityRole="header" style={authStyles.title}>
          Chào mừng đến với{'\n'}
          <Text style={styles.titleBrand}>Hán Lộ</Text>
        </Text>
        <Text style={authStyles.subtitle}>{subtitle}</Text>
      </Rise>

      <Rise index={1}>{children}</Rise>

      <Rise index={2}>
        <View style={styles.divider}>
          <View style={styles.dividerRule} />
          <Text style={styles.dividerText}>hoặc</Text>
          <View style={styles.dividerRule} />
        </View>
        {/* M2.1e: Google/Facebook open the system browser (Q452); Apple comes later (Q448). */}
        <View style={styles.social}>
          {(['Google', 'Apple', 'Facebook'] as const).map((provider) => (
            <Button
              key={provider}
              variant="social"
              leading={<Logo name={provider === 'Google' ? 'google' : provider === 'Apple' ? 'apple' : 'facebook'} size={25.6} />}
              label={`Tiếp tục với ${provider}`}
              onPress={() => void press(provider)}
            />
          ))}
        </View>
      </Rise>
      {toast ? <ToastText style={styles.toast}>{toast}</ToastText> : null}
      <Rise index={3}>
        {terms ?? (
          <Text style={styles.terms}>
            Bằng việc tiếp tục, bạn đồng ý với{'\n'}
            <LegalLinks />
          </Text>
        )}
      </Rise>
    </AuthFrame>
  );
}

/** Canvas, keyboard room and the back button of every `.auth` screen. `fallback`: where back leads when nothing is underneath. */
export function AuthFrame({ fallback, children }: { fallback: string; children: ReactNode }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="auto" />
      <KeyboardAvoidingView style={styles.safe} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Quay lại"
            onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
            style={styles.back}
          >
            <Icon name="arrow-left" size={22} strokeWidth={2} color={semantic.textStrong} />
          </Pressable>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** The names open the legal screens (MB-02). */
export function LegalLinks() {
  const styles = useStyles();
  return (
    <Text>
      <Text accessibilityRole="link" onPress={() => router.push('/terms')} style={styles.link}>
        Điều khoản sử dụng
      </Text> và{' '}
      <Text accessibilityRole="link" onPress={() => router.push('/privacy')} style={styles.link}>
        Chính sách bảo mật
      </Text>
    </Text>
  );
}

const authStyleFactory = ({ semantic }: Theme) => ({
  title: {
    marginTop: 20,
    fontFamily: font.serifBold,
    fontSize: 29,
    lineHeight: 44,
    color: semantic.textStrong,
  },
  subtitle: { marginTop: 10, fontFamily: font.sans, fontSize: 17, lineHeight: 24, color: semantic.textMuted },
  form: { marginTop: 35 },
  gap: { marginTop: 26 },
  submit: { marginTop: 28 },
  forgot: {
    alignSelf: 'flex-end',
    minHeight: MIN_TOUCH,
    justifyContent: 'center',
    marginTop: 6,
    paddingHorizontal: 2,
  },
  forgotText: { fontSize: fontSize.md, fontFamily: font.sansSemiBold, color: semantic.textBrand },
}) as const;

/** The shared `.auth` styles for the current side. */
export const useAuthStyles = makeStyles(authStyleFactory);
/** Light only: callers outside this file should move to `useAuthStyles()`. */
export const authStyles = StyleSheet.create(authStyleFactory(THEMES.light));

const useStyles = makeStyles(({ color, semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  screen: {
    width: '100%',
    maxWidth: LEARNER_MAX_WIDTH,
    alignSelf: 'center',
    paddingTop: 20,
    paddingHorizontal: 23,
    paddingBottom: 40,
  },
  back: {
    marginLeft: -11,
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBrand: { color: color.jade700 },
  // base.css `.divider-text`: flex rules either side of the word, gap sp-3.
  divider: { marginTop: 29, minHeight: 20, flexDirection: 'row', alignItems: 'center', gap: 12 },
  dividerRule: { flex: 1, height: 1, backgroundColor: semantic.borderDefault },
  dividerText: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted },
  social: { gap: 12, marginTop: 21 },
  toast: { marginTop: 12, textAlign: 'center', color: semantic.textStrong, fontFamily: font.sans, fontSize: fontSize.sm },
  terms: { marginTop: 34, textAlign: 'center', fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 24, color: semantic.textMuted },
  link: { color: semantic.textBrand, fontFamily: font.sansMedium },
}));

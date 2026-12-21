import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { useColorScheme, View } from 'react-native';

import { useSweepLeftoverTakes } from '../audio/practice-recorder';
import { getAppSession } from '../auth/app-session';
import { resetTo } from '../auth/reset-stack';
import { SessionProvider, useSessionStatus } from '../auth/session-context';
import { ReminderSync } from '../reminders/reminder-sync';
import { FONT_ASSETS } from '../theme/fonts';
import { THEMES, ThemeProvider } from '../theme/theme';
import { ScreenCrash } from '../ui/system-screens';
import { usePressedTab } from '../ui/tab-bar';
import { useReducedMotion } from '../ui/use-reduced-motion';

/**
 * Two levels (Q552). `screenErrorBoundary` catches one screen: the stack stays, so "Thử lại" comes back to it.
 * `ErrorBoundary` is around this whole layout: only what crashes outside the screens (a provider, the stack) gets there.
 */
export const unstable_settings = { screenErrorBoundary: ScreenCrash };
export { RootCrash as ErrorBoundary } from '../ui/system-screens';

/** Never block startup on fonts: after this, render with whatever has loaded (system font fallback). */
export const FONT_WAIT_MS = 3000;

function ExpiredSessionRedirect() {
  const status = useSessionStatus();
  useEffect(() => {
    // Reset so Back cannot return to the screens of the expired session.
    if (status === 'expired') resetTo('/session-expired');
  }, [status]);
  return null;
}

/** Keeps the setting known, so that what mounts later moves (or not) from its first frame. */
function MotionSetting() {
  useReducedMotion();
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const [timedOut, setTimedOut] = useState(false);
  const pressedTab = usePressedTab();
  // The same side ThemeProvider picks, for the grounds drawn before and around the screens.
  const dark = useColorScheme() === 'dark';
  const ground = THEMES[dark ? 'dark' : 'light'].semantic.surfaceCanvas;
  // The navigator's own ground (#f2f2f2 by default) shows between two screens: give it the canvas.
  const base = dark ? DarkTheme : DefaultTheme;
  const navigation = { ...base, colors: { ...base.colors, background: ground, card: ground } };
  // The native window under the navigator shows for a frame on a tab change: paint it the canvas too (Q559).
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(ground);
  }, [ground]);
  useSweepLeftoverTakes();
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), FONT_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  // Plain canvas while fonts load (the native splash stays until the first frame).
  if (!fontsLoaded && !fontError && !timedOut) {
    return <View style={{ flex: 1, backgroundColor: ground }} />;
  }
  return (
    <ThemeProvider>
    {/* The app's own ground under everything: between two screens the window would show white (review dark). */}
    <View style={{ flex: 1, backgroundColor: ground }}>
    <SessionProvider session={getAppSession()}>
      {/* auto: dark icons on the light theme, light ones on the dark theme. */}
      <StatusBar style="auto" />
      <ExpiredSessionRedirect />
      <ReminderSync />
      <MotionSetting />
      <NavigationTheme value={navigation}>
      <Stack
        screenOptions={({ route }) => ({
          headerShown: false,
          contentStyle: { backgroundColor: ground },
          // Q551: a transition of the whole screen would hide the mark sliding in the tab bar.
          animation: route.name.replace(/\/index$/, '') === pressedTab ? 'none' : 'default',
        })}
      >
        {/* Leaving the test asks first: no swipe back out of it. */}
        <Stack.Screen name="onboarding/placement/test/index" options={{ gestureEnabled: false }} />
        <Stack.Screen name="exam/attempt/[attemptId]" options={{ gestureEnabled: false }} />
      </Stack>
      </NavigationTheme>
    </SessionProvider>
    </View>
    </ThemeProvider>
  );
}

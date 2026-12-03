import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { getAppSession } from '../auth/app-session';
import { SessionProvider, useSessionStatus } from '../auth/session-context';
import { FONT_ASSETS } from '../theme/fonts';
import { semantic } from '../theme/tokens';

/** Never block startup on fonts: after this, render with whatever has loaded (system font fallback). */
export const FONT_WAIT_MS = 3000;

function ExpiredSessionRedirect() {
  const status = useSessionStatus();
  useEffect(() => {
    if (status === 'expired') router.replace('/session-expired');
  }, [status]);
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), FONT_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  // Plain canvas while fonts load (the native splash stays until the first frame).
  if (!fontsLoaded && !fontError && !timedOut) {
    return <View style={{ flex: 1, backgroundColor: semantic.surfaceCanvas }} />;
  }
  return (
    <SessionProvider session={getAppSession()}>
      <StatusBar style="dark" />
      <ExpiredSessionRedirect />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: semantic.surfaceCanvas } }}
      />
    </SessionProvider>
  );
}

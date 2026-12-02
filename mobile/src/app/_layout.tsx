import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { getAppSession } from '../auth/app-session';
import { SessionProvider, useSessionStatus } from '../auth/session-context';
import { semantic } from '../theme/tokens';

function ExpiredSessionRedirect() {
  const status = useSessionStatus();
  useEffect(() => {
    if (status === 'expired') router.replace('/session-expired');
  }, [status]);
  return null;
}

export default function RootLayout() {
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

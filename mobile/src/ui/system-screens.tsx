/** The app's own 404 and crash screens instead of expo-router's (Q552); words as the web's. */
import { router, useCanGoBack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { resetTo } from '../auth/reset-stack';
import { useSessionStatus } from '../auth/session-context';
import { STATE_TEXT } from '../learn/load-text';
import { makeStyles, ThemeProvider } from '../theme/theme';
import { Button } from './button';
import { StateBlock } from './screen-state';

const HOME = 'Về Trang chủ';

/** Not signed in, or a link that started the app: the start screen decides. */
const useHome = () => (useSessionStatus() === 'signed-in' ? '/home' : '/');

function SystemScreen({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="auto" />
      <ScrollView contentContainerStyle={styles.content}>{children}</ScrollView>
    </SafeAreaView>
  );
}

/** Also what a route shows that this learner does not have (the AI chat): it never says which. */
export function NotFoundScreen() {
  const home = useHome();
  // Not `router.canGoBack()`: it throws while a link that starts the app draws this as the first screen.
  const canGoBack = useCanGoBack();
  return (
    <SystemScreen>
      <StateBlock icon="search" title="Không tìm thấy trang" text="Trang bạn mở không tồn tại hoặc đã bị gỡ.">
        {canGoBack ? <Button label="Quay lại" size="md" variant="outline" onPress={() => router.back()} /> : null}
        <Button label={HOME} size="md" onPress={() => resetTo(home)} />
      </StateBlock>
    </SystemScreen>
  );
}

function Crash({ onHome, onRetry }: { onHome: () => void; onRetry: () => void }) {
  return (
    <SystemScreen>
      <StateBlock icon="alert-triangle" tone="warn" title="Đã có lỗi xảy ra" text={STATE_TEXT.error}>
        <Button label={HOME} size="md" variant="outline" onPress={onHome} />
        <Button label="Thử lại" size="md" onPress={onRetry} />
      </StateBlock>
    </SystemScreen>
  );
}

/** In the place of one screen: the stack and the session are still there, so `retry` draws that screen again where it was. */
export function ScreenCrash({ retry }: ErrorBoundaryProps) {
  const home = useHome();
  return <Crash onHome={() => resetTo(home)} onRetry={() => void retry()} />;
}

/** In the place of the root layout: no session to ask, and `retry` starts the navigator afresh. */
export function RootCrash({ retry }: ErrorBoundaryProps) {
  // In the place of RootLayout, so outside its ThemeProvider: it brings its own.
  return (
    <ThemeProvider>
      <Crash onHome={() => void retry().then(() => resetTo('/'))} onRetry={() => void retry()} />
    </ThemeProvider>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  screen: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { flexGrow: 1, justifyContent: 'center', padding: 16 },
}));

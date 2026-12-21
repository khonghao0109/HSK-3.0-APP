import { router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAiStatus } from '../ai/use-ai-status';
import type { AiStatus } from '../api/ai-contract';
import { useRefocus } from '../learn/use-refocus';
import { useTheme } from '../theme/theme';
import { MIN_TOUCH } from '../theme/tokens';
import { Icon } from './icon';
import { PressScale } from './press-scale';
import { ScreenState } from './screen-state';

const BACK = 'Quay lại';

/**
 * chat-spec §1.3 with Q560: the chat is drawn only for an account that has it. An account it is not open to
 * gets `locked` (the locked `/assistant`); a status that cannot be read, the error with "Thử lại".
 */
export function AssistantGate({ children, locked }: { children: (status: AiStatus, recheck: () => void) => ReactNode; locked: ReactNode }) {
  const { ai, loading, failed, reload } = useAiStatus();
  const { semantic } = useTheme();
  // Access taken away while another screen was on top: coming back must not show the chat again.
  useRefocus(reload);
  if (ai?.available) return children(ai, reload);
  // Nothing of the chat while the answer is on its way, not even its name.
  if (loading) return <View style={{ flex: 1, backgroundColor: semantic.surfaceCanvas }} />;
  if (ai) return locked;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: semantic.surfaceCanvas }}>
      <PressScale accessibilityRole="button" accessibilityLabel={BACK} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} style={{ width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', marginLeft: 6 }}>
        <Icon name="arrow-left" size={22} strokeWidth={2} color={semantic.textStrong} />
      </PressScale>
      <ScreenState status={failed} onRetry={reload} />
    </SafeAreaView>
  );
}

/** `/assistant/<id>` without the chat: the locked `/assistant` instead (Q560). */
export function ToLocked() {
  const { semantic } = useTheme();
  // To the `/assistant` already underneath when there is one, so one back leaves it.
  useEffect(() => router.dismissTo('/assistant'), []);
  return <View style={{ flex: 1, backgroundColor: semantic.surfaceCanvas }} />;
}

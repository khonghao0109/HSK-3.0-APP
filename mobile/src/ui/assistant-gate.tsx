import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useAiStatus } from '../ai/use-ai-status';
import type { AiStatus } from '../api/ai-contract';
import { useRefocus } from '../learn/use-refocus';
import { useTheme } from '../theme/theme';
import { NotFoundScreen } from './system-screens';

/**
 * chat-spec §1.3: a chat route exists only for an account that has the chat. Without it, and when
 * the status cannot be read, the route is the not-found screen: no dimmed chat, no "not granted".
 */
export function AssistantGate({ children }: { children: (status: AiStatus, recheck: () => void) => ReactNode }) {
  const { ai, loading, reload } = useAiStatus();
  const { semantic } = useTheme();
  // Access taken away while another screen was on top: coming back must not show the chat again.
  useRefocus(reload);
  if (ai?.available) return children(ai, reload);
  // Nothing of the chat while the answer is on its way, not even its name.
  if (loading) return <View style={{ flex: 1, backgroundColor: semantic.surfaceCanvas }} />;
  return <NotFoundScreen />;
}

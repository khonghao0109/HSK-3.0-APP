import type { ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { color, font, fontSize, semantic } from '../theme/tokens';
import type { IconName } from './icon';
import { StateBlock } from './screen-state';
import { TabBar, type TabKey } from './tab-bar';

/** A tab whose screens come in a later milestone: title + "sắp có" state, no fake content. */
export function ComingSoonTab({
  tab,
  title,
  icon,
  above,
  children,
}: {
  tab: TabKey;
  title: string;
  icon: IconName;
  /** What the tab already has, over the "sắp có" state. */
  above?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <SafeAreaView testID="coming-soon-root" style={styles.safe} edges={['top']}>
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
      <View style={styles.appbar}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      </View>
      {/* Scrolls: large text must not push the actions off the screen. */}
      <ScrollView testID="coming-soon-body" style={styles.body} contentContainerStyle={styles.content}>
        {above}
        {/* Centred in the room that is left, so what the tab already has stays at the top. */}
        <View style={styles.soon}>
          <StateBlock icon={icon} title="Sắp có" text="Tính năng sắp ra mắt.">
            {children}
          </StateBlock>
        </View>
      </ScrollView>
      <TabBar current={tab} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Navy under the status bar like every other app-bar screen; the body keeps the canvas.
  safe: { flex: 1, backgroundColor: color.navy900 },
  appbar: { minHeight: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: color.navy900 },
  title: { color: '#ffffff', fontFamily: font.sansSemiBold, fontSize: fontSize.lg },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { flexGrow: 1, padding: 20 },
  soon: { flexGrow: 1, justifyContent: 'center' },
});

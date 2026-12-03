import type { ReactNode } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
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
  children,
}: {
  tab: TabKey;
  title: string;
  icon: IconName;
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
      <View testID="coming-soon-body" style={styles.body}>
        <StateBlock icon={icon} title="Sắp có" text="Tính năng sắp ra mắt.">
          {children}
        </StateBlock>
      </View>
      <TabBar current={tab} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Navy under the status bar like every other app-bar screen; the body keeps the canvas.
  safe: { flex: 1, backgroundColor: color.navy900 },
  appbar: { minHeight: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: color.navy900 },
  title: { color: '#ffffff', fontFamily: font.sansSemiBold, fontSize: fontSize.lg },
  body: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: semantic.surfaceCanvas },
});

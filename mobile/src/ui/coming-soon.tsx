import type { ReactNode } from 'react';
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
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.appbar}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      </View>
      <View style={styles.body}>
        <StateBlock icon={icon} title="Sắp có" text="Tính năng sắp ra mắt.">
          {children}
        </StateBlock>
      </View>
      <TabBar current={tab} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  appbar: { minHeight: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: color.navy900 },
  title: { color: '#ffffff', fontFamily: font.sansSemiBold, fontSize: fontSize.lg },
  body: { flex: 1, justifyContent: 'center', padding: 20 },
});

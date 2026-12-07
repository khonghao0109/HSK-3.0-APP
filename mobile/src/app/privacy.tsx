import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LEGAL } from '../profile/profile-model';
import { color, font, fontSize, LEARNER_MAX_WIDTH, semantic, space } from '../theme/tokens';
import { AppBar } from '../ui/app-bar';

/**
 * The web's `/privacy` and `/terms` below 1024px: bar, title and "Nội dung đang được cập nhật." (PO 07/12).
 * shortcut: no legal text yet, as on the web's narrow layout; fill in when M2.1f settles the content.
 */
export function LegalPage({ bar, title }: { bar: string; title: string }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
      {/* Web LearnerBackButton: back, or the start page when there is nothing to go back to. */}
      <AppBar title={bar} backLabel={LEGAL.back} fallback="/" />
      <View style={styles.body}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        <Text style={styles.text}>{LEGAL.body}</Text>
      </View>
    </SafeAreaView>
  );
}

export default function PrivacyScreen() {
  return <LegalPage bar={LEGAL.privacy.bar} title={LEGAL.privacy.title} />;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  title: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: space[5], paddingBottom: space[2], fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong },
  text: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space[5], fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 23, color: semantic.textMuted },
});

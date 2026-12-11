import { StatusBar } from 'expo-status-bar';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PRIVACY_FEATURE_NOTES, PRIVACY_FEATURES_LEAD, PRIVACY_FEATURES_TITLE } from '../privacy/privacy-notes';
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

/**
 * The web's `/privacy` below 1024px (M7.5b B2): title, lead, and "Các tính năng xử lý dữ liệu" with the AI and the
 * camera sections, word for word (`privacy-notes.ts`). Static and for everyone (Q444): no `/ai/status`.
 */
export default function PrivacyScreen() {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <AppBar title={LEGAL.privacy.bar} backLabel={LEGAL.back} fallback="/" />
      <ScrollView style={styles.body} contentContainerStyle={styles.page}>
        <Text accessibilityRole="header" style={styles.pageTitle}>
          {LEGAL.privacy.title}
        </Text>
        <Text style={styles.lead}>{PRIVACY_FEATURES_LEAD}</Text>
        <Text accessibilityRole="header" style={styles.h2}>
          {PRIVACY_FEATURES_TITLE}
        </Text>
        {PRIVACY_FEATURE_NOTES.map((notes) => (
          <View key={notes.title} style={styles.section}>
            <Text accessibilityRole="header" style={styles.h3}>
              {notes.title}
            </Text>
            {notes.items.map((item) => (
              <View key={item} style={styles.item}>
                <Text style={styles.note} importantForAccessibility="no" accessibilityElementsHidden>
                  •
                </Text>
                <Text style={[styles.note, styles.noteText]}>{item}</Text>
              </View>
            ))}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  title: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: space[5], paddingBottom: space[2], fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong },
  page: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: space[5], gap: space[3], paddingBottom: space[10] },
  pageTitle: { fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong },
  lead: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 23, color: semantic.textMuted },
  h2: { marginTop: space[2], fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  section: { gap: space[2] },
  h3: { marginTop: space[3], fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  item: { flexDirection: 'row', gap: space[2] },
  note: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 23, color: semantic.textBody },
  noteText: { flex: 1 },
  text: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingHorizontal: space[5], fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 23, color: semantic.textMuted },
});

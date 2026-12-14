import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { parseLegalMarkdown, type LegalBlock, type LegalInline } from '../legal/legal-markdown';
import { LEGAL_TEXT } from '../legal/legal-text.generated';
import { LEGAL } from '../profile/profile-model';
import { color, font, fontSize, LEARNER_MAX_WIDTH, radius, semantic, space } from '../theme/tokens';
import { AppBar } from './app-bar';

function open(href: string) {
  if (href === '/terms' || href === '/privacy') router.push(href);
  else void Linking.openURL(href).catch(() => undefined);
}

function Inline({ parts }: { parts: LegalInline[] }) {
  return parts.map((part, index) => {
    const { href } = part;
    if (href) {
      return (
        <Text key={index} accessibilityRole="link" style={styles.link} onPress={() => open(href)}>
          {part.text}
        </Text>
      );
    }
    return part.bold ? (
      <Text key={index} style={styles.bold}>
        {part.text}
      </Text>
    ) : (
      part.text
    );
  });
}

function Block({ block }: { block: LegalBlock }) {
  switch (block.kind) {
    case 'heading':
      return (
        <Text accessibilityRole="header" style={styles[`h${block.level}`]}>
          {block.text}
        </Text>
      );
    case 'paragraph':
      return (
        <Text style={styles.text}>
          <Inline parts={block.content} />
        </Text>
      );
    case 'list':
      return block.items.map((item, index) => (
        <View key={index} style={styles.item}>
          <Text style={styles.text} importantForAccessibility="no" accessibilityElementsHidden>
            •
          </Text>
          <Text style={[styles.text, styles.grow]}>
            <Inline parts={item} />
          </Text>
        </View>
      ));
    // A phone is too narrow for columns: one card per row, each cell under its column name.
    case 'table':
      return block.rows.map((row, index) => (
        <View key={index} style={styles.card}>
          {row.map((cell, column) => (
            <View key={column}>
              <Text style={styles.label}>
                <Inline parts={block.head[column] ?? []} />
              </Text>
              <Text style={styles.text}>
                <Inline parts={cell} />
              </Text>
            </View>
          ))}
        </View>
      ));
  }
}

/** `/terms` and `/privacy` (M2.1f): the web's text, the bytes of docs/legal (`legal-text.generated.ts`). Public, static (Q444). */
export function LegalScreen({ type }: { type: 'terms' | 'privacy' }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
      {/* Web LearnerBackButton: back, or the start page when there is nothing to go back to. */}
      <AppBar title={LEGAL[type].bar} backLabel={LEGAL.back} fallback="/" />
      <ScrollView style={styles.body} contentContainerStyle={styles.page}>
        {parseLegalMarkdown(LEGAL_TEXT[type]).map((block, index) => (
          <Block key={index} block={block} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  page: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: space[5], gap: space[3], paddingBottom: space[10] },
  h1: { fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong },
  h2: { marginTop: space[5], fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  h3: { marginTop: space[3], fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 23, color: semantic.textBody },
  bold: { fontFamily: font.sansBold },
  link: { color: color.jade800, textDecorationLine: 'underline' },
  item: { flexDirection: 'row', gap: space[2] },
  grow: { flex: 1 },
  card: { gap: space[2], padding: space[4], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.md, backgroundColor: semantic.surfaceCard },
  label: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textMuted },
});

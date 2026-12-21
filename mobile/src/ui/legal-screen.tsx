import { router } from 'expo-router';
import { Linking, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { parseLegalMarkdown, type LegalBlock, type LegalInline } from '../legal/legal-markdown';
import { LEGAL_TEXT } from '../legal/legal-text.generated';
import { LEGAL } from '../profile/profile-model';
import { makeStyles } from '../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, radius, space } from '../theme/tokens';
import { AppBar } from './app-bar';
import { Rise } from './rise';

function open(href: string) {
  if (href === '/terms' || href === '/privacy') router.push(href);
  else void Linking.openURL(href).catch(() => undefined);
}

function Inline({ parts }: { parts: LegalInline[] }) {
  const styles = useStyles();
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
  const styles = useStyles();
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
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Web LearnerBackButton: back, or the start page when there is nothing to go back to. */}
      <AppBar title={LEGAL[type].bar} backLabel={LEGAL.back} fallback="/" />
      <ScrollView style={styles.body} contentContainerStyle={styles.page}>
        <Rise style={styles.parts}>
          {parseLegalMarkdown(LEGAL_TEXT[type]).map((block, index) => (
            <Block key={index} block={block} />
          ))}
        </Rise>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ semantic, card }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  page: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: space[5], paddingBottom: space[10] },
  parts: { gap: space[3] },
  h1: { fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong },
  h2: { marginTop: space[5], fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  h3: { marginTop: space[3], fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 23, color: semantic.textBody },
  bold: { fontFamily: font.sansBold },
  link: { color: semantic.textBrand, textDecorationLine: 'underline' },
  item: { flexDirection: 'row', gap: space[2] },
  grow: { flex: 1 },
  card: { ...card, gap: space[2], padding: space[4], borderRadius: radius.md },
  label: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textMuted },
}));

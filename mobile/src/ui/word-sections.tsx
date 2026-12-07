/** The parts of Chi tiết từ under the headword (mockup word-full.html order, as the web page; Q196, Q324). */
import { Fragment } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { WordSource } from '../api/dictionary-contract';
import { NO_VIETNAMESE, rowLabel, sourceLine, type WordView } from '../dictionary/dictionary-model';
import { openWord } from '../learn/navigation';
import { color, font, fontSize, hanText, semantic, space } from '../theme/tokens';
import { Icon } from './icon';

/** "Tên · attribution · giấy phép"; the licence opens its deed. */
function Credit({ source }: { source: WordSource }) {
  const { text, license } = sourceLine(source);
  if (!license) return <>{text}</>;
  return (
    <>
      {text}
      {' · '}
      <Text accessibilityRole="link" onPress={() => void Linking.openURL(license.url).catch(() => undefined)} style={styles.link}>
        {license.name}
      </Text>
    </>
  );
}

const Heading = ({ children }: { children: string }) => (
  <Text accessibilityRole="header" style={styles.heading}>
    {children}
  </Text>
);

export function WordSections({ word }: { word: WordView }) {
  const only = word.exampleSources.length === 1 ? word.exampleSources[0] : undefined;
  return (
    <>
      {word.meanings.length ? (
        <View style={styles.section}>
          <Heading>Nghĩa</Heading>
          {word.meanings.map((meaning, index) => (
            <View key={index} style={styles.sense}>
              <Text style={styles.number}>{index + 1}</Text>
              <Text style={styles.senseText}>{meaning}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {word.source ? (
        <Text testID="word-source" style={styles.credit}>
          Nguồn: <Credit source={word.source} />
        </Text>
      ) : null}
      {word.related.length ? (
        <View style={styles.section}>
          <Heading>Từ liên quan</Heading>
          {word.related.map((item) => (
            <Pressable key={item.id} accessibilityRole="link" accessibilityLabel={rowLabel({ ...item, level: null })} onPress={() => openWord(item.id)} style={styles.related}>
              <View style={styles.relatedText}>
                <Text style={styles.relatedHanzi}>{item.hanzi}</Text>
                <Text style={styles.relatedMeta}>{`${item.pinyin} · ${item.meaning ?? NO_VIETNAMESE}`}</Text>
              </View>
              <Icon name="chevron-right" size={20} color={color.navy900} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {word.examples.length ? (
        <View style={styles.section}>
          <Heading>Ví dụ</Heading>
          <View style={styles.card}>
            {word.examples.map((example, index) => (
              <View key={index} style={[styles.exampleText, index > 0 && styles.example]}>
                <Text style={styles.exampleHanzi}>{example.hanzi}</Text>
                {example.vi ? <Text style={styles.exampleVi}>{example.vi}</Text> : null}
              </View>
            ))}
            {word.exampleSources.length ? (
              <Text testID="example-source" style={[styles.credit, styles.example]}>
                Nguồn:{' '}
                {only ? (
                  <>
                    <Credit source={only} /> · Phiên bản {only.version}
                  </>
                ) : (
                  word.exampleSources.map((source, index) => (
                    <Fragment key={index}>
                      {index ? ' · ' : null}
                      <Credit source={source} /> {source.version}
                    </Fragment>
                  ))
                )}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2], marginTop: space[4] },
  heading: { fontFamily: font.sansBold, fontSize: 18, color: color.navy900, marginBottom: space[1] },
  sense: { flexDirection: 'row', gap: 10 },
  number: {
    alignSelf: 'flex-start',
    minWidth: 22,
    minHeight: 22,
    overflow: 'hidden',
    borderRadius: 11,
    backgroundColor: color.jade100,
    color: color.jade800,
    textAlign: 'center',
    lineHeight: 22,
    fontFamily: font.sansBold,
    fontSize: 12,
  },
  senseText: { flex: 1, fontFamily: font.sans, fontSize: 15, lineHeight: 22, color: '#2a2f45' },
  credit: { fontFamily: font.sans, fontSize: 11, lineHeight: 17, color: color.stone600, marginTop: space[2] },
  link: { textDecorationLine: 'underline' },
  related: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: 52,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    borderRadius: 8,
    backgroundColor: semantic.surfaceCard,
  },
  relatedText: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: space[2] },
  relatedHanzi: { ...hanText, fontSize: 20, letterSpacing: 1, color: color.navy900 },
  relatedMeta: { fontFamily: font.sans, fontSize: 12, color: color.stone600 },
  card: { gap: space[3], padding: space[4], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: 12, backgroundColor: semantic.surfaceCard },
  exampleText: { gap: 4 },
  // The rule above every example but the first, and above the source line.
  example: { paddingTop: space[3], borderTopWidth: 1, borderTopColor: semantic.borderDefault },
  exampleHanzi: { fontSize: 16, lineHeight: 26, color: color.navy900 },
  exampleVi: { fontFamily: font.sans, fontSize: fontSize.sm, color: color.stone600 },
});

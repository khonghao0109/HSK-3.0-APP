/** The parts of Chi tiết từ under the headword (mockup word-full.html order, as the web page; Q196, Q324). */
import { Fragment } from 'react';
import { Linking, Text, View } from 'react-native';
import { PressScale } from './press-scale';

import type { WordSource } from '../api/dictionary-contract';
import { hasHanziPage, NO_VIETNAMESE, rowLabel, sourceLine, wordFacts, type WordRow, type WordView } from '../dictionary/dictionary-model';
import { openHanzi, openWord } from '../learn/navigation';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, hanText, MIN_TOUCH, space } from '../theme/tokens';
import { Icon } from './icon';

/** "Tên · attribution · giấy phép"; the licence opens its deed. */
function Credit({ source }: { source: WordSource }) {
  const styles = useStyles();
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

function Heading({ children }: { children: string }) {
  const styles = useStyles();
  return (
  <Text accessibilityRole="header" style={styles.heading}>
    {children}
  </Text>
  );
}

/** A word that opens its page: "Từ liên quan", and "Từ chứa chữ" of the Hán tự page. */
export function WordLink({ word }: { word: WordRow }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
  <PressScale accessibilityRole="link" accessibilityLabel={rowLabel({ ...word, level: null })} onPress={() => openWord(word.id)} style={styles.related}>
    <View style={styles.relatedText}>
      <Text style={styles.relatedHanzi}>{word.hanzi}</Text>
      <Text style={styles.relatedMeta}>{`${word.pinyin} · ${word.meaning ?? NO_VIETNAMESE}`}</Text>
    </View>
    <Icon name="chevron-right" size={20} color={semantic.textStrong} />
  </PressScale>
  );
}

/** Âm Hán Việt, Bộ thủ, Số nét and the way to the Hán tự page (mockup word-full.html .uxa-kv, M3.4d). */
function HanziFacts({ word }: { word: WordView }) {
  const { semantic } = useTheme();
  const styles = useStyles();
  const facts = wordFacts(word.hanViet, word.characters);
  const many = word.characters.length > 1;
  const pages = word.characters.filter(hasHanziPage);
  if (!pages.length) return null;
  return (
    <View style={styles.section}>
      {facts.length ? (
        <View style={styles.facts}>
          {facts.map(({ label, lines }) => (
            <View key={label} style={styles.fact} accessible accessibilityLabel={`${label}: ${lines.join(', ')}`}>
              <Text style={styles.factLabel}>{label}</Text>
              {lines.map((line) => (
                <Text key={line} style={styles.factText}>
                  {line}
                </Text>
              ))}
            </View>
          ))}
        </View>
      ) : null}
      {pages.map(({ hanzi }) => (
        <PressScale key={hanzi} accessibilityRole="link" onPress={() => openHanzi(hanzi)} style={styles.hanziLink}>
          <Icon name="pen-line" size={18} color={semantic.textBrand} />
          <Text style={styles.hanziLinkText}>{`Xem chi tiết Hán tự${many ? ` ${hanzi}` : ''}`}</Text>
        </PressScale>
      ))}
    </View>
  );
}

export function WordSections({ word }: { word: WordView }) {
  const styles = useStyles();
  const only = word.exampleSources.length === 1 ? word.exampleSources[0] : undefined;
  return (
    <>
      <HanziFacts word={word} />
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
            <WordLink key={item.id} word={item} />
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

const useStyles = makeStyles(({ semantic }) => ({
  section: { gap: space[2], marginTop: space[4] },
  facts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space[2] },
  fact: { flexBasis: '48%', flexGrow: 0, gap: 2, paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: 8, backgroundColor: semantic.surfaceBand },
  factLabel: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
  factText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  hanziLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: MIN_TOUCH },
  hanziLinkText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textBrand },
  heading: { fontFamily: font.sansBold, fontSize: 18, color: semantic.textStrong, marginBottom: space[1] },
  sense: { flexDirection: 'row', gap: 10 },
  number: {
    alignSelf: 'flex-start',
    minWidth: 22,
    minHeight: 22,
    overflow: 'hidden',
    borderRadius: 11,
    backgroundColor: semantic.surfaceFaint,
    color: semantic.textBrand,
    textAlign: 'center',
    lineHeight: 22,
    fontFamily: font.sansBold,
    fontSize: 12,
  },
  senseText: { flex: 1, fontFamily: font.sans, fontSize: 15, lineHeight: 22, color: semantic.textBody },
  credit: { fontFamily: font.sans, fontSize: 11, lineHeight: 17, color: semantic.textMuted, marginTop: space[2] },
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
  relatedHanzi: { ...hanText, fontSize: 20, letterSpacing: 1, color: semantic.textStrong },
  relatedMeta: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted },
  card: { gap: space[3], padding: space[4], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: 12, backgroundColor: semantic.surfaceCard },
  exampleText: { gap: 4 },
  // The rule above every example but the first, and above the source line.
  example: { paddingTop: space[3], borderTopWidth: 1, borderTopColor: semantic.borderDefault },
  exampleHanzi: { fontSize: 16, lineHeight: 26, color: semantic.textStrong },
  exampleVi: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
}));

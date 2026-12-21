/** What a unit step shows: vu-card, grammar-point and key-text of the mockup (M7.7b Pha 2a). */
import { useEffect, useState } from 'react';
import { Image, Pressable, Text, View, type ImageStyle } from 'react-native';

import { requestJson } from '../api/client';
import { parseMediaGrant, type LessonWord } from '../api/lesson-content-contract';
import { AudioButton } from '../audio/lesson-audio';
import { useSession } from '../auth/session-context';
import { getApiBaseUrl } from '../config';
import { NO_VIETNAMESE } from '../dictionary/dictionary-model';
import { openWord } from '../learn/navigation';
import { firstVietnamese } from '../learn/pinyin';
import {
  audioParagraphs,
  speakerInitial,
  speakerTones,
  type GrammarChipRole,
  type GrammarPointBlock,
  type KeyTextBlock,
} from '../learn/topic-blocks';
import { makeStyles, useTheme, type Theme } from '../theme/theme';
import { font, fontSize, radius, space, hanText } from '../theme/tokens';

/** A lesson image through a fresh media grant; nothing shows while it loads or when it fails. */
export function MediaImage({ mediaId, alt, style }: { mediaId: number; alt: string; style?: ImageStyle }) {
  const styles = useStyles();
  const session = useSession();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    requestJson(session, `/media/${mediaId}/access`, parseMediaGrant)
      .then((grant) => live && setUri(new URL(getApiBaseUrl()).origin + grant.url))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [mediaId, session]);
  return uri ? <Image source={{ uri }} accessibilityLabel={alt} style={style ?? styles.media} resizeMode="cover" /> : null;
}

/** The lesson's words of an old grammar topic with a `vocabulary_list` block; each opens its page (web WordList, Q175, Q355). */
export function WordList({ words }: { words: LessonWord[] }) {
  const styles = useStyles();
  return (
    <View accessibilityRole="list" accessibilityLabel={`${words.length} từ trong bài`} style={styles.wordList}>
      {words.map((word) => {
        const meaning = firstVietnamese(word.meanings) ?? NO_VIETNAMESE;
        return (
          <Pressable
            key={word.id}
            accessibilityRole="link"
            accessibilityLabel={`${word.hanzi} ${word.pinyin}: ${meaning}`}
            onPress={() => openWord(word.id)}
            style={styles.listItem}
          >
            {word.image ? (
              <MediaImage mediaId={word.image.id} alt={word.image.altText ?? word.hanzi} style={styles.tile} />
            ) : null}
            <Text style={styles.listHz}>{word.hanzi}</Text>
            <Text style={styles.exPy}>{word.pinyin}</Text>
            <Text style={styles.listVi}>{meaning}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const chipTone = ({ color, semantic }: Theme): Record<GrammarChipRole, { backgroundColor: string; borderColor: string }> => ({
  subj: { backgroundColor: color.blue100, borderColor: color.blue100 },
  verb: { backgroundColor: color.jade50, borderColor: color.jade50 },
  key: { backgroundColor: color.amber100, borderColor: color.amber100 },
  mw: { backgroundColor: color.violet100, borderColor: color.violet100 },
  other: { backgroundColor: semantic.surfaceCard, borderColor: semantic.borderDefault },
});

function Highlighted({ text, mark }: { text: string; mark: string | null }) {
  const styles = useStyles();
  if (!mark) return <Text style={styles.exCn}>{text}</Text>;
  const parts = text.split(mark);
  return (
    <Text style={styles.exCn}>
      {parts.map((part, i) => (
        <Text key={i}>
          {i > 0 ? <Text style={styles.hl}>{mark}</Text> : null}
          {part}
        </Text>
      ))}
    </Text>
  );
}

/** grammar-point.html: "Điểm i trên n", formula chips, explanation, examples. */
export function GrammarCard({ point, index, total }: { point: GrammarPointBlock; index: number; total: number }) {
  const styles = useStyles();
  const tone = chipTone(useTheme());
  return (
    <View style={styles.card}>
      <Text style={styles.sub}>{`Điểm ${index + 1} trên ${total}`}</Text>
      <Text accessibilityRole="header" style={styles.h2}>
        {point.title}
      </Text>
      <View style={styles.chips}>
        {point.formula.map((chip, i) => (
          <View key={i} style={[styles.chip, tone[chip.role]]}>
            <Text style={styles.chipZh}>{chip.zh}</Text>
            <Text style={styles.chipVi}>{chip.vi}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.body}>{point.explanation}</Text>
      {point.examples.map((example, i) => (
        <View key={i} style={styles.example}>
          <Highlighted text={example.hanzi} mark={example.highlight} />
          <Text style={styles.exPy}>{example.pinyin}</Text>
          <Text style={styles.body}>{example.vi}</Text>
        </View>
      ))}
    </View>
  );
}

/** key-text.html: paragraphs with whole-text audio (Q366) and dialogue lines with speaker initials. */
export function KeyText({ blocks }: { blocks: KeyTextBlock[] }) {
  const styles = useStyles();
  const numbers = audioParagraphs(blocks);
  const dialogueAt = blocks.flatMap((block, i) => (block.kind === 'dialogue' ? [i] : []));
  return (
    <View style={styles.keyText}>
      {blocks.map((block, i) => {
        if (block.kind === 'text') {
          const n = numbers.get(i);
          return (
            <View key={i} style={styles.paragraph}>
              {block.audio ? <AudioButton mediaId={block.audio.mediaId} label={`Nghe cả đoạn${n ? ` ${n}` : ''}`} text="Nghe cả đoạn" /> : null}
              <Text style={styles.paraText}>{block.value}</Text>
            </View>
          );
        }
        const tones = speakerTones(block.lines.map((line) => line.speaker));
        return (
          <View key={i} style={styles.dialogue}>
            {block.audio ? (
              <AudioButton
                mediaId={block.audio.mediaId}
                label={`Nghe bài khoá${dialogueAt.length > 1 ? ` ${dialogueAt.indexOf(i) + 1}` : ''}`}
                text="Nghe bài khoá"
              />
            ) : null}
            {block.lines.map((line, j) => {
              const b = tones.get(line.speaker) === 'b';
              return (
                <View key={j} style={styles.line}>
                  <View accessible accessibilityLabel={line.speaker} style={[styles.speaker, b && styles.speakerB]}>
                    <Text style={[styles.speakerText, b && styles.speakerTextB]}>{speakerInitial(line.speaker)}</Text>
                  </View>
                  <View style={styles.lineBody}>
                    <Text style={styles.lineCn}>{line.hanzi}</Text>
                    <Text style={styles.exPy}>{line.pinyin}</Text>
                    <Text style={styles.lineVi}>{line.vi}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => {
  const card = { padding: space[5], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.xl, backgroundColor: semantic.surfaceCard } as const;
  return {
    card,
  media: { width: '100%', aspectRatio: 1.6, borderRadius: radius.xl, backgroundColor: color.jade50 },
  sub: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted, marginBottom: space[4] },
  h2: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginVertical: space[4] },
  chip: { paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: radius.md, borderWidth: 1 },
  chipZh: { ...hanText, fontSize: fontSize.lg, color: semantic.textStrong },
  chipVi: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
  body: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 24, color: semantic.textBody },
  example: { marginTop: space[3], gap: 2 },
  exCn: { ...hanText, fontSize: fontSize.lg, color: semantic.textStrong },
  exPy: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted, marginTop: 2 },
  hl: { backgroundColor: color.amber100, ...hanText },
  wordList: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  listItem: { ...card, flexBasis: '45%', flexGrow: 1, padding: space[3], alignItems: 'center', gap: 2 },
  tile: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: color.jade50 },
  listHz: { ...hanText, fontSize: 28, color: semantic.textStrong },
  listVi: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textBody, textAlign: 'center' },
  keyText: { gap: space[3] },
  paragraph: { ...card, gap: space[3] },
  paraText: { ...hanText, fontSize: fontSize.lg, lineHeight: 30, color: semantic.textStrong },
  dialogue: { gap: space[3] },
  line: {
    flexDirection: 'row',
    gap: space[3],
    padding: space[3],
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    borderRadius: radius.lg,
    backgroundColor: semantic.surfaceCard,
  },
  speaker: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: color.jade50, alignItems: 'center', justifyContent: 'center' },
  speakerB: { backgroundColor: color.violet100 },
  speakerText: { fontFamily: font.sansBold, fontSize: fontSize.md, color: color.jade800 },
  speakerTextB: { color: color.violet700 },
  lineBody: { flex: 1, minWidth: 0 },
  lineCn: { ...hanText, fontSize: fontSize.lg, color: semantic.textStrong },
  lineVi: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textBody, marginTop: space[1] },
  };
});

/** What a unit step shows: vu-card, grammar-point and key-text of the mockup (M7.7b Pha 2a). */
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View, type ImageStyle } from 'react-native';

import { requestJson } from '../api/client';
import { parseMediaGrant, type LessonWord } from '../api/lesson-content-contract';
import { AudioButton } from '../audio/lesson-audio';
import { useSession } from '../auth/session-context';
import { getApiBaseUrl } from '../config';
import {
  audioParagraphs,
  speakerInitial,
  speakerTones,
  type GrammarChipRole,
  type GrammarPointBlock,
  type KeyTextBlock,
} from '../learn/topic-blocks';
import { color, font, fontSize, radius, semantic, space } from '../theme/tokens';

const card = {
  padding: space[5],
  borderWidth: 1,
  borderColor: semantic.borderDefault,
  borderRadius: radius.xl,
  backgroundColor: color.paper,
} as const;

/** A lesson image through a fresh media grant; nothing shows while it loads or when it fails. */
function MediaImage({ mediaId, alt, style }: { mediaId: number; alt: string; style?: ImageStyle }) {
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

/** vu-card / vu-card-noimg: image, pinyin above the hanzi, audio, meaning. */
export function WordCard({ word }: { word: LessonWord }) {
  const meaning = word.meanings.map((m) => m.vi?.trim()).filter(Boolean).join('; ');
  return (
    <View style={[card, styles.word, !word.image && styles.wordNoImg]}>
      {word.image ? <MediaImage mediaId={word.image.id} alt={word.image.altText ?? word.hanzi} /> : null}
      <Text style={styles.wordPy}>{word.pinyin}</Text>
      <Text accessibilityRole="header" style={[styles.wordHz, !word.image && styles.wordHzBig]}>
        {word.hanzi}
      </Text>
      {/* Q66: no speaker without audio. */}
      {word.audio ? <AudioButton mediaId={word.audio.mediaId} label={`Nghe phát âm ${word.hanzi}`} text="Nghe" /> : null}
      {meaning ? <Text style={styles.wordVi}>{meaning}</Text> : null}
    </View>
  );
}

/** The lesson's words of an old grammar topic with a `vocabulary_list` block (web WordList, Q175, Q355). */
export function WordList({ words }: { words: LessonWord[] }) {
  return (
    <View accessibilityRole="list" accessibilityLabel={`${words.length} từ trong bài`} style={styles.wordList}>
      {words.map((word) => (
        <View key={word.id} accessible style={styles.listItem}>
          {word.image ? (
            <MediaImage mediaId={word.image.id} alt={word.image.altText ?? word.hanzi} style={styles.tile} />
          ) : null}
          <Text style={styles.listHz}>{word.hanzi}</Text>
          <Text style={styles.exPy}>{word.pinyin}</Text>
          <Text style={styles.listVi}>{word.meanings.map((m) => m.vi?.trim()).find(Boolean) ?? 'Chưa có nghĩa tiếng Việt'}</Text>
        </View>
      ))}
    </View>
  );
}

const CHIP: Record<GrammarChipRole, { backgroundColor: string; borderColor: string }> = {
  subj: { backgroundColor: '#e5eefc', borderColor: '#e5eefc' },
  verb: { backgroundColor: color.jade50, borderColor: color.jade50 },
  key: { backgroundColor: color.amber100, borderColor: color.amber100 },
  mw: { backgroundColor: '#efebfd', borderColor: '#efebfd' },
  other: { backgroundColor: color.paper, borderColor: semantic.borderDefault },
};

function Highlighted({ text, mark }: { text: string; mark: string | null }) {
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
  return (
    <View style={card}>
      <Text style={styles.sub}>{`Điểm ${index + 1} trên ${total}`}</Text>
      <Text accessibilityRole="header" style={styles.h2}>
        {point.title}
      </Text>
      <View style={styles.chips}>
        {point.formula.map((chip, i) => (
          <View key={i} style={[styles.chip, CHIP[chip.role]]}>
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

const styles = StyleSheet.create({
  media: { width: '100%', aspectRatio: 1.6, borderRadius: radius.xl, backgroundColor: color.jade50 },
  word: { alignItems: 'center', gap: space[2] },
  wordNoImg: { paddingVertical: space[8] },
  wordPy: { fontFamily: font.sans, fontSize: fontSize.lg, color: semantic.textMuted, letterSpacing: 0.4 },
  wordHz: { fontFamily: font.cnSerif, fontSize: 64, lineHeight: 76, color: semantic.textStrong },
  wordHzBig: { fontSize: 88, lineHeight: 104 },
  wordVi: { fontFamily: font.sans, fontSize: fontSize.lg, color: semantic.textStrong, textAlign: 'center' },
  sub: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted, marginBottom: space[4] },
  h2: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2], marginVertical: space[4] },
  chip: { paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: radius.md, borderWidth: 1 },
  chipZh: { fontFamily: font.cnSerif, fontSize: fontSize.lg, color: semantic.textStrong },
  chipVi: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
  body: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 24, color: '#2a2f45' },
  example: { marginTop: space[3], gap: 2 },
  exCn: { fontFamily: font.cnSerif, fontSize: fontSize.lg, color: semantic.textStrong },
  exPy: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted, marginTop: 2 },
  hl: { backgroundColor: color.amber100, fontFamily: font.cnSerif },
  wordList: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  listItem: { ...card, flexBasis: '45%', flexGrow: 1, padding: space[3], alignItems: 'center', gap: 2 },
  tile: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: color.jade50 },
  listHz: { fontFamily: font.cnSerif, fontSize: 28, color: semantic.textStrong },
  listVi: { fontFamily: font.sans, fontSize: fontSize.md, color: '#2a2f45', textAlign: 'center' },
  keyText: { gap: space[3] },
  paragraph: { ...card, gap: space[3] },
  paraText: { fontFamily: font.cnSerif, fontSize: fontSize.lg, lineHeight: 30, color: semantic.textStrong },
  dialogue: { gap: space[3] },
  line: {
    flexDirection: 'row',
    gap: space[3],
    padding: space[3],
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    borderRadius: radius.lg,
    backgroundColor: color.paper,
  },
  speaker: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: color.jade50, alignItems: 'center', justifyContent: 'center' },
  speakerB: { backgroundColor: '#efebfd' },
  speakerText: { fontFamily: font.sansBold, fontSize: fontSize.md, color: color.jade800 },
  speakerTextB: { color: '#5a43b8' },
  lineBody: { flex: 1, minWidth: 0 },
  lineCn: { fontFamily: font.cnSerif, fontSize: fontSize.lg, color: semantic.textStrong },
  lineVi: { fontFamily: font.sans, fontSize: fontSize.md, color: '#2a2f45', marginTop: space[1] },
});

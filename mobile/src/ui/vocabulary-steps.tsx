/** The word steps of a Từ vựng unit: vu-card / vu-card-noimg, vu-example, vu-quiz and the practice bar. */
import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AudioButton, useLessonAudio } from '../audio/lesson-audio';
import { useSession } from '../auth/session-context';
import { loadWordStrokes, type StrokeCache, type WordStrokes } from '../learn/stroke-data';
import type { UnitWord, WordStep } from '../learn/vocabulary-unit';
import { color, font, fontSize, hanText, radius, semantic, space } from '../theme/tokens';
import { Icon } from './icon';
import { focusForScreenReader } from './screen-reader-focus';
import { MediaImage } from './unit-blocks';
import { WritingBoard } from './writing-board';

type Heading = Ref<ComponentRef<typeof Text>>;

/** Q66: no speaker without audio. Without an image the card is boxed and the hanzi larger. */
export function StudyCard({ word, headingRef }: { word: UnitWord; headingRef: Heading }) {
  return (
    <View style={[styles.card, !word.image && styles.cardBoxed]}>
      {word.image ? <MediaImage mediaId={word.image.id} alt={word.image.altText ?? word.hanzi} style={styles.image} /> : null}
      <Text style={styles.pinyin}>{word.pinyin}</Text>
      {word.audio ? <AudioButton mediaId={word.audio.mediaId} label={`Nghe phát âm ${word.hanzi}`} /> : null}
      <Text ref={headingRef} accessibilityRole="header" style={[styles.hanzi, !word.image && styles.hanziBig]}>
        {word.hanzi}
      </Text>
      {word.partOfSpeech ? <Text style={styles.pos}>{word.partOfSpeech}</Text> : null}
      {word.meaning ? <Text style={styles.meaning}>{word.meaning}</Text> : null}
    </View>
  );
}

export function ExampleCard({ word, headingRef }: { word: UnitWord; headingRef: Ref<ComponentRef<typeof View>> }) {
  const example = word.example;
  if (!example) return null;
  const parts = example.hanzi.split(word.hanzi);
  return (
    <View style={styles.stack}>
      <Text style={styles.kicker}>Câu ví dụ</Text>
      <View
        ref={headingRef}
        accessible
        accessibilityLabel={[`Câu ví dụ với ${word.hanzi}`, example.hanzi, example.pinyin, example.vi].filter(Boolean).join('. ')}
        style={styles.example}
      >
        <Text style={styles.sentence}>
          {parts.map((part, index) => (
            <Text key={index}>
              {index > 0 ? <Text style={styles.target}>{word.hanzi}</Text> : null}
              {part}
            </Text>
          ))}
        </Text>
        {example.pinyin ? <Text style={styles.examplePinyin}>{example.pinyin}</Text> : null}
        {example.vi ? <Text style={styles.meaning}>{example.vi}</Text> : null}
      </View>
    </View>
  );
}

export function MeaningQuiz({
  word,
  step,
  picked,
  onPick,
  headingRef,
}: {
  word: UnitWord;
  step: Extract<WordStep, { kind: 'quiz' }>;
  picked: number | null;
  onPick: (index: number) => void;
  headingRef: Heading;
}) {
  return (
    <View style={styles.stack}>
      <Text ref={headingRef} accessibilityRole="header" style={styles.question}>
        Chọn nghĩa đúng của <Text style={styles.questionHanzi}>{word.hanzi}</Text>
      </Text>
      <Text style={styles.sub}>{word.pinyin}</Text>
      <View accessibilityRole="radiogroup" style={styles.options}>
        {step.options.map((option, index) => {
          const checked = picked === index;
          const mark = picked === null ? null : index === step.answer ? 'right' : checked ? 'wrong' : null;
          const spoken = mark === 'wrong' ? ', sai' : mark === 'right' ? (checked ? ', đúng' : ', đáp án đúng') : '';
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={`${option}${spoken}`}
              accessibilityState={{ checked, disabled: picked !== null }}
              disabled={picked !== null}
              onPress={() => onPick(index)}
              style={[styles.option, mark === 'right' && styles.optionRight, mark === 'wrong' && styles.optionWrong]}
            >
              <Text style={[styles.optionText, mark === 'right' && styles.textRight, mark === 'wrong' && styles.textWrong]}>{option}</Text>
              {mark ? <Icon name={mark === 'right' ? 'check-circle' : 'x-circle'} size={20} color={mark === 'right' ? color.jade700 : WRONG_INK} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * `.g-bar`: Viết on word cards whose characters all have strokes (Q-G5), then Tiếp.
 * shortcut: the web's Nghe (zh text-to-speech) and Nói (record) are left out: they need expo-speech
 * and a microphone permission the PO has not approved.
 */
export function PracticeBar({ word, strokes, onNext }: { word: UnitWord; strokes: StrokeCache | null; onNext: () => void }) {
  const session = useSession();
  const audio = useLessonAudio();
  const [data, setData] = useState<WordStrokes | null>(null);
  const [writing, setWriting] = useState(false);
  // Closing the board gives the screen reader back to "Viết" (web closeWriting).
  const writeButton = useRef<ComponentRef<typeof View>>(null);
  const wrote = useRef(false);
  useEffect(() => {
    if (writing) wrote.current = true;
    return !writing && wrote.current ? focusForScreenReader(writeButton.current) : undefined;
  }, [writing]);
  useEffect(() => {
    if (!strokes) return;
    let live = true;
    void loadWordStrokes(session, strokes, word.hanzi).then((read) => {
      if (live) setData(read);
    });
    return () => {
      live = false;
    };
  }, [session, strokes, word.hanzi]);
  return (
    <View style={styles.bar} accessibilityLabel="Luyện từ này">
      {data ? (
        <View style={styles.tool}>
          <Pressable
            ref={writeButton}
            accessibilityRole="button"
            accessibilityLabel="Viết"
            onPress={() => {
              audio.stop();
              setWriting(true);
            }}
            style={({ pressed }) => [styles.circle, pressed && styles.pressed]}
          >
            <Icon name="pencil" size={24} color={color.navy900} />
          </Pressable>
          <Text style={styles.toolText} importantForAccessibility="no" accessibilityElementsHidden>
            Viết
          </Text>
        </View>
      ) : null}
      <View style={[styles.tool, styles.next]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Tiếp" onPress={onNext} style={({ pressed }) => [styles.nextCircle, pressed && styles.pressed]}>
          <Icon name="arrow-right" size={26} strokeWidth={2.2} color="#ffffff" />
        </Pressable>
        <Text style={styles.toolText} importantForAccessibility="no" accessibilityElementsHidden>
          Tiếp
        </Text>
      </View>
      {writing && data ? <WritingBoard hanzi={word.hanzi} pinyin={word.pinyin} data={data} onClose={() => setWriting(false)} /> : null}
    </View>
  );
}

const WRONG_INK = '#a5281f';

const styles = StyleSheet.create({
  stack: { gap: space[3] },
  card: { alignItems: 'center', gap: space[2] },
  cardBoxed: { alignSelf: 'stretch', paddingVertical: space[8], paddingHorizontal: space[4], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.xl, backgroundColor: color.paper },
  image: { width: '100%', aspectRatio: 16 / 10, borderRadius: radius.xl, borderWidth: 1, borderColor: color.jade100, backgroundColor: color.jade50, marginBottom: space[3] },
  pinyin: { fontFamily: font.sans, fontSize: fontSize.lg, letterSpacing: 0.36, color: semantic.textMuted },
  // Line boxes of at least 1.25 em: a tighter one cuts the top of tall characters (打, 算).
  hanzi: { ...hanText, fontSize: 64, lineHeight: 80, color: semantic.textStrong, textAlign: 'center' },
  hanziBig: { fontSize: 88, lineHeight: 110 },
  pos: { overflow: 'hidden', marginVertical: space[1], paddingVertical: space[1], paddingHorizontal: space[3], borderRadius: radius.pill, backgroundColor: color.jade100, color: color.jade800, fontFamily: font.sansSemiBold, fontSize: fontSize.sm },
  meaning: { fontFamily: font.sans, fontSize: fontSize.lg, color: semantic.textStrong, textAlign: 'center' },
  kicker: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, lineHeight: 22, letterSpacing: 0.8, textTransform: 'uppercase', color: color.jade800 },
  example: { alignItems: 'center', gap: space[2], paddingVertical: space[6], paddingHorizontal: space[5], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.xl, backgroundColor: color.paper },
  sentence: { ...hanText, fontSize: fontSize.xxl, lineHeight: 39, color: semantic.textStrong, textAlign: 'center' },
  target: { color: color.cinnabar600 },
  examplePinyin: { fontFamily: font.sans, fontSize: fontSize.base, color: semantic.textMuted, textAlign: 'center' },
  // A line height on the root: Android would pad the nested Han span to its font box.
  question: { fontFamily: font.sansBold, fontSize: fontSize.xl, lineHeight: 34, color: semantic.textStrong, textAlign: 'center' },
  questionHanzi: { ...hanText, color: color.cinnabar600 },
  sub: { fontFamily: font.sans, fontSize: fontSize.base, color: semantic.textMuted, textAlign: 'center' },
  options: { gap: space[3], marginTop: space[2] },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3], paddingVertical: space[3], paddingHorizontal: space[5], borderWidth: 2, borderColor: semantic.borderDefault, borderRadius: radius.lg, backgroundColor: color.paper },
  optionRight: { borderColor: color.jade600, backgroundColor: color.jade50 },
  optionWrong: { borderColor: color.red600, backgroundColor: color.red100 },
  optionText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.lg, color: semantic.textStrong },
  textRight: { color: color.jade800 },
  textWrong: { color: WRONG_INK },
  bar: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: space[5] },
  tool: { alignItems: 'center', gap: space[1], minWidth: 56 },
  circle: { width: 56, height: 56, borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: color.paper, alignItems: 'center', justifyContent: 'center' },
  next: { marginLeft: space[3] },
  nextCircle: { width: 64, height: 64, borderRadius: radius.pill, backgroundColor: color.jade800, alignItems: 'center', justifyContent: 'center' },
  toolText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  pressed: { transform: [{ scale: 0.96 }] },
});

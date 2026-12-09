/** The word steps of a Từ vựng unit: vu-card / vu-card-noimg, vu-example, vu-quiz and the practice bar. */
import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { SPEECH_RATE } from '../audio/chinese-voice';
import { AudioButton, useLessonAudio } from '../audio/lesson-audio';
import { MIC_WHY, RECORD_LIMIT_MS, usePracticeRecorder } from '../audio/practice-recorder';
import { useSession } from '../auth/session-context';
import { loadWordStrokes, type StrokeCache, type WordStrokes } from '../learn/stroke-data';
import type { UnitWord, WordStep } from '../learn/vocabulary-unit';
import { color, font, fontSize, hanText, radius, semantic, space } from '../theme/tokens';
import { Button } from './button';
import { Icon, type IconName } from './icon';
import { Dialog } from './profile-privacy-rights';
import { focusForScreenReader } from './screen-reader-focus';
import { PracticeSheet } from './practice-sheet';
import { SayRow, SpeechNote } from './speech-buttons';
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
      <View style={styles.example}>
        {/* One stop for the screen reader; the buttons stay outside it, or they could not be reached. */}
        <View
          ref={headingRef}
          accessible
          accessibilityLabel={[`Câu ví dụ với ${word.hanzi}`, example.hanzi, example.pinyin, example.vi].filter(Boolean).join('. ')}
          style={styles.exampleText}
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
        <SayRow sentence={example.hanzi} />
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
 * `.g-bar` with its sheet: Nghe (the word's recording, else the phone's voice), Nói (record and
 * replay), Viết on word cards whose characters all have strokes (Q-G5), Tiếp.
 */
export function PracticeBar({ word, sentence, strokes, onNext }: { word: UnitWord; sentence: boolean; strokes: StrokeCache | null; onNext: () => void }) {
  const session = useSession();
  const audio = useLessonAudio();
  const text = (sentence ? word.example?.hanzi : null) ?? word.hanzi;
  const pinyin = sentence ? (word.example?.pinyin ?? null) : word.pinyin;
  const mediaId = sentence ? null : (word.audio?.mediaId ?? null);
  const limit = RECORD_LIMIT_MS[sentence ? 'sentence' : 'word'];
  const recorder = usePracticeRecorder(limit);
  const recording = recorder.state === 'recording';
  const missing = audio.voice === 'none' && mediaId === null;
  // A real recording first, then the phone's voice; neither, no "Nghe".
  const model =
    mediaId !== null ? () => audio.replay(mediaId) : audio.voice === 'ready' ? () => audio.speak(text, SPEECH_RATE) : null;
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
    <View style={styles.dock}>
      {/* The sheet and the note give way together, so large text cannot squeeze the sheet to nothing. */}
      {recorder.state !== 'idle' || missing || audio.speechFailed ? (
        <ScrollView style={styles.sheetScroll} contentContainerStyle={styles.sheetStack}>
          {recorder.state !== 'idle' ? (
            <PracticeSheet
              state={recorder.state}
              elapsedMs={recorder.elapsedMs}
              seconds={limit / 1000}
              hanzi={text}
              pinyin={pinyin}
              onStop={() => void recorder.stop()}
              onAgain={() => void recorder.start()}
              onModel={model}
              onMine={recorder.play}
              onSkip={onNext}
            />
          ) : null}
          <SpeechNote missing={missing} />
        </ScrollView>
      ) : null}
      {/* Q412: Android says nothing of its own; the app says why before the system asks. */}
      <Dialog open={recorder.explaining} testID="mic-why-dialog" title="Cho phép dùng micro" onClose={() => recorder.explained(false)}>
        <Text style={styles.why}>{MIC_WHY}</Text>
        <View style={styles.whyButtons}>
          <Button label="Để sau" size="md" variant="outline" onPress={() => recorder.explained(false)} />
          <Button label="Tiếp tục" size="md" onPress={() => recorder.explained(true)} />
        </View>
      </Dialog>
      <View style={styles.bar} accessibilityLabel="Luyện từ này">
        {model ? <Tool label="Nghe" icon="volume" onPress={model} /> : null}
        <Tool label="Nói" icon="mic" main pressed={recording} onPress={() => void (recording ? recorder.stop() : recorder.start())} />
        {data ? (
          <Tool
            label="Viết"
            icon="pencil"
            buttonRef={writeButton}
            onPress={() => {
              audio.stop();
              // The board covers the sheet: the mic does not stay open behind it.
              void recorder.finish();
              setWriting(true);
            }}
          />
        ) : null}
        <View style={[styles.tool, styles.next]}>
          <Pressable accessibilityRole="button" accessibilityLabel="Tiếp" onPress={onNext} style={({ pressed }) => [styles.nextCircle, pressed && styles.pressed]}>
            <Icon name="arrow-right" size={26} strokeWidth={2.2} color="#ffffff" />
          </Pressable>
          <Text style={styles.toolText} importantForAccessibility="no" accessibilityElementsHidden>
            Tiếp
          </Text>
        </View>
      </View>
      {writing && data ? <WritingBoard hanzi={word.hanzi} pinyin={word.pinyin} data={data} onClose={() => setWriting(false)} /> : null}
    </View>
  );
}

/** `.g-tool`: a round button named by the word under it; Nói is larger and turns red while recording. */
function Tool({ label, icon, main, pressed: on, buttonRef, onPress }: { label: string; icon: IconName; main?: boolean; pressed?: boolean; buttonRef?: Ref<ComponentRef<typeof View>>; onPress: () => void }) {
  return (
    <View style={styles.tool}>
      <Pressable
        ref={buttonRef}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={main ? { selected: !!on } : undefined}
        onPress={onPress}
        style={({ pressed }) => [styles.circle, main && styles.circleMain, on && styles.circleOn, pressed && styles.pressed]}
      >
        <Icon name={icon} size={24} color={on ? color.red600 : color.navy900} />
      </Pressable>
      <Text style={styles.toolText} importantForAccessibility="no" accessibilityElementsHidden>
        {label}
      </Text>
    </View>
  );
}

const WRONG_INK = '#a5281f';

const styles = StyleSheet.create({
  why: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  // Wraps under large text: each button keeps its full label.
  whyButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[2], marginTop: space[2] },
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
  exampleText: { alignSelf: 'stretch', alignItems: 'center', gap: space[2] },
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
  dock: { flexShrink: 1, gap: space[3] },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetStack: { gap: space[3] },
  bar: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-end', gap: space[5] },
  tool: { alignItems: 'center', gap: space[1], minWidth: 56 },
  circle: { width: 56, height: 56, borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: color.paper, alignItems: 'center', justifyContent: 'center' },
  circleMain: { width: 64, height: 64 },
  circleOn: { borderColor: color.red600, backgroundColor: color.red100 },
  next: { marginLeft: space[3] },
  nextCircle: { width: 64, height: 64, borderRadius: radius.pill, backgroundColor: color.jade800, alignItems: 'center', justifyContent: 'center' },
  toolText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  pressed: { transform: [{ scale: 0.96 }] },
});

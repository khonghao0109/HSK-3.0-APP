/**
 * The answer area of each exercise type (practice-mcq, practice-listening, practice, matching
 * mockups; behaviour of the web lesson player). Everything is done by tapping.
 */
import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { AccessibilityInfo, Animated, Platform, Text, TextInput, View, type TextInputProps } from 'react-native';

import { PressScale } from './press-scale';
import { FocusHalo } from './text-field';

import { AudioButton, useLessonAudio, type PlaybackRate } from '../audio/lesson-audio';
import {
  DICTATION_MAX_LENGTH,
  FILL_BLANK_MAX_LENGTH,
  matchingProgress,
  matchingRows,
  splitBlank,
  type Choice,
  type MatchingMove,
  type MatchingPair,
  type PlayerExercise,
} from '../learn/exercise-model';
import { formatClock } from '../learn/format';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, motion, radius, space, hanText } from '../theme/tokens';
import { Icon } from './icon';
import { focusForScreenReader } from './screen-reader-focus';
import { useAnnounce } from './use-announce';
import { useShake } from './use-motion';

const HAN = /\p{Script=Han}/u;
const choiceFont = (styles: ReturnType<typeof useStyles>, text: string) => (HAN.test(text) ? styles.cn : styles.vi);

type Mark = 'right' | 'wrong' | null;
const MARK_STYLE = { right: 'optRight', wrong: 'optWrong' } as const;

function MarkIcon({ mark }: { mark: Mark }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  if (!mark) return null;
  return (
    <View style={[styles.mark, mark === 'wrong' && styles.markWrong]}>
      <Icon name={mark === 'right' ? 'check' : 'x'} size={12} strokeWidth={3} color={semantic.onAction} />
    </View>
  );
}

/** mcq and listening options (2×2 grid, Q45): radios; choosing one sends it. */
export function Choices({
  options,
  chosen,
  result,
  locked,
  onChoose,
}: {
  options: Choice[];
  chosen: string | null;
  /** After checking: whether the pick was right and, after a miss, the right option (G3). */
  result: { correct: boolean; answerId: string | null } | null;
  locked: boolean;
  onChoose: (id: string) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.options} accessibilityRole="radiogroup">
      {options.map((option) => {
        const checked = chosen === option.id;
        const isAnswer = !!result && !result.correct && result.answerId === option.id;
        const mark: Mark = isAnswer || (checked && result?.correct) ? 'right' : checked && result ? 'wrong' : null;
        const spoken = isAnswer ? ', đáp án đúng' : mark === 'right' ? ', đúng' : mark === 'wrong' ? ', sai' : '';
        return (
          <PressScale
            key={option.id}
            accessibilityRole="radio"
            accessibilityLabel={`${option.text}${spoken}`}
            accessibilityState={{ checked, disabled: locked }}
            disabled={locked}
            onPress={() => onChoose(option.id)}
            style={[styles.opt, checked && !result && styles.optPicked, mark && styles[MARK_STYLE[mark]]]}
          >
            <Text style={[choiceFont(styles, option.text), mark === 'wrong' && styles.wrongText]}>{option.text}</Text>
            <MarkIcon mark={mark} />
          </PressScale>
        );
      })}
    </View>
  );
}

/** Bars of the decorative wave (Q55): heights on a 24-unit track; heard bars follow the real position. */
const WAVE = [20, 21, 10, 22, 24, 22, 4, 4, 4, 4, 4, 5, 5, 6, 8, 6, 10, 14, 9, 6, 11, 15, 8, 12, 10, 7, 18, 22, 13, 8, 6, 9, 11, 16, 12, 8, 6, 5, 5, 6, 4, 4, 5, 4, 6, 8, 10, 7, 5, 4, 4, 4, 3, 3, 3, 3, 2, 2];


const RATES: { rate: PlaybackRate; label: string }[] = [
  { rate: 0.75, label: '0,75×' },
  { rate: 1, label: '1×' },
];

/**
 * The audio card and tool row of listening_choice (Q54–Q57, Q170, Q171): no autoplay, no transcript.
 * The play button is the 2a AudioButton, so unlike the web a second press stops (no pause and resume),
 * and the wave goes back to the start when the sound stops or ends.
 */
export function ListeningAudio({ mediaId, duration, playLabel = 'Phát âm thanh' }: { mediaId: number; duration: number | null; playLabel?: string }) {
  const styles = useStyles();
  const { current, clip, rate, setRate } = useLessonAudio();
  const mine = current?.mediaId === mediaId ? clip : null;
  // The file's own length once it plays; until then the one the activity gave (Q55).
  const total = mine?.duration ?? duration;
  const heard = mine ? Math.round(Math.min(1, mine.time / mine.duration) * WAVE.length) : 0;
  return (
    <View style={styles.listening}>
      <View style={styles.audio}>
        <AudioButton mediaId={mediaId} label={playLabel} />
        <View style={styles.track}>
          <View style={styles.wave} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {WAVE.map((height, i) => (
              <View key={i} style={[styles.waveBar, { height }, i < heard && styles.waveHeard]} />
            ))}
          </View>
          {total ? (
            <View style={styles.times}>
              <Text style={styles.time}>{formatClock(mine?.time ?? 0)}</Text>
              <Text style={styles.time}>{formatClock(Math.ceil(total))}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={styles.tools}>
        {/* A radio group: PressScale says the checked change on Android, VoiceOver reads the new state itself. */}
        <View style={styles.speed} accessibilityRole="radiogroup">
          {RATES.map((item) => (
            <PressScale
              key={item.label}
              accessibilityRole="radio"
              accessibilityLabel={`Tốc độ phát ${item.label}`}
              accessibilityState={{ checked: rate === item.rate }}
              onPress={() => setRate(item.rate)}
              style={[styles.tool, rate === item.rate && styles.toolOn]}
            >
              <Text style={[styles.toolText, rate === item.rate && styles.toolTextOn]}>{item.label}</Text>
            </PressScale>
          ))}
        </View>
        <AudioButton mediaId={mediaId} label="Nghe lại" text="Nghe lại" restart />
      </View>
      <Text style={styles.speedNote}>{`Tốc độ ${rate === 1 ? '1×' : '0,75×'}`}</Text>
    </View>
  );
}

/** practice.html: tap a word to place it, tap a placed word to take it back (Q52, Q53). */
export function ArrangeSentence({
  tokens,
  placed,
  locked,
  result,
  onChange,
}: {
  tokens: Choice[];
  placed: string[];
  locked: boolean;
  result: { correct: boolean } | null;
  onChange: (tokenIds: string[]) => void;
}) {
  const styles = useStyles();
  return (
    <View style={styles.arrange}>
      <Text style={styles.hint}>(Chạm vào từ để ghép câu)</Text>
      <View style={styles.bank}>
        {tokens.map((token) => {
          const used = placed.includes(token.id);
          return (
            <PressScale
              key={token.id}
              accessibilityRole="button"
              accessibilityLabel={used ? `${token.text}, đã dùng` : `Thêm ${token.text}`}
              accessibilityState={{ disabled: used || locked }}
              disabled={used || locked}
              onPress={() => onChange([...placed, token.id])}
              style={[styles.chip, styles.bankChip, used && styles.chipUsed]}
            >
              <Text style={[choiceFont(styles, token.text), used && styles.hidden]}>{token.text}</Text>
            </PressScale>
          );
        })}
      </View>
      <View style={styles.answerRow}>
        {placed.length === 0 ? <Text style={styles.empty}>Chạm vào các từ ở trên để ghép câu</Text> : null}
        {placed.map((id) => {
          const token = tokens.find((t) => t.id === id);
          return token ? (
            <PressScale
              key={id}
              accessibilityRole="button"
              accessibilityLabel={`Bỏ ${token.text} khỏi câu`}
              accessibilityState={{ disabled: locked }}
              disabled={locked}
              onPress={() => onChange(placed.filter((other) => other !== id))}
              style={[styles.chip, result && (result.correct ? styles.optRight : styles.optWrong)]}
            >
              <Text style={choiceFont(styles, token.text)}>{token.text}</Text>
            </PressScale>
          ) : null;
        })}
      </View>
    </View>
  );
}

/** The sentence with its underlined blank and the one input under it (Q47). */
export function FillBlank({
  headingRef,
  prompt,
  value,
  locked,
  maxLength = FILL_BLANK_MAX_LENGTH,
  onChange,
  onSubmit,
}: {
  headingRef: Ref<ComponentRef<typeof Text>>;
  prompt: string;
  value: string;
  locked: boolean;
  maxLength?: number;
  onChange: (text: string) => void;
  /** Return: what the field holds, which `value` may not have rendered yet (both events arrive together on iOS). */
  onSubmit: (text: string) => void;
}) {
  const styles = useStyles();
  const [before, after] = splitBlank(prompt);
  return (
    <View style={styles.fill}>
      <Text ref={headingRef} accessibilityRole="header" accessibilityLabel={`${before}(chỗ trống)${after}`} style={styles.sentence}>
        {before}
        <Text style={styles.blank}>{value.trim() || '　　　'}</Text>
        {after}
      </Text>
      <HaloInput
        accessibilityLabel="Câu trả lời của bạn"
        value={value}
        onChangeText={onChange}
        onSubmitEditing={(event) => onSubmit(event.nativeEvent.text)}
        editable={!locked}
        maxLength={maxLength}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="done"
        style={styles.input}
      />
    </View>
  );
}

/** An answer field with the focus halo of text-field.tsx. */
function HaloInput(props: TextInputProps & { accessibilityLabel: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <TextInput
        {...props}
        onFocus={(event) => {
          setFocused(true);
          props.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          props.onBlur?.(event);
        }}
      />
      {focused ? <FocusHalo label={props.accessibilityLabel} /> : null}
    </View>
  );
}

const DICTATION_PLACEHOLDER = { hanzi: 'Nhập câu chữ Hán…', pinyin: 'Nhập pinyin, ví dụ: nǐ hǎo hoặc ni3 hao3…' } as const;
/** Q475: pinyin mode cannot send Hán characters; say why. */
const PINYIN_ONLY = 'Bài này chép pinyin. Hãy tắt bộ gõ chữ Hán.';
// G7: an ASCII keyboard in pinyin mode (iOS keeps long-press tone marks; Android has no ascii-capable).
const PINYIN_KEYBOARD = Platform.OS === 'ios' ? 'ascii-capable' : 'visible-password';

/**
 * practice-dictation.html (M3.7, Q455): the listening card, then the sentence typed in Hán characters or
 * pinyin. No limit on listening again (Q456); "Xác nhận" or Return sends it.
 */
export function Dictation({
  exercise,
  value,
  locked,
  onChange,
  onSubmit,
}: {
  exercise: Extract<PlayerExercise, { kind: 'dictation' }>;
  value: string;
  locked: boolean;
  onChange: (text: string) => void;
  onSubmit: (text: string) => void;
}) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const pinyin = exercise.inputMode === 'pinyin';
  const hanTyped = pinyin && HAN.test(value);
  // Said on change: the alert below is only seen, neither screen reader reads it as it appears.
  useAnnounce(hanTyped ? PINYIN_ONLY : null);
  return (
    <View style={styles.dictation}>
      <View style={styles.dictationHint}>
        <Icon name="volume" size={16} color={semantic.textMuted} />
        <Text style={[styles.hint, styles.flex]}>Chạm nút phát để nghe. Bạn có thể nghe lại nhiều lần trước khi kiểm tra.</Text>
      </View>
      <ListeningAudio mediaId={exercise.mediaId} duration={exercise.duration} playLabel="Phát câu cần chép" />
      <Text style={styles.label} importantForAccessibility="no" accessibilityElementsHidden>
        Câu bạn nghe được
      </Text>
      <HaloInput
        accessibilityLabel="Câu bạn nghe được"
        placeholder={DICTATION_PLACEHOLDER[exercise.inputMode]}
        placeholderTextColor={semantic.textMuted}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={(event) => onSubmit(event.nativeEvent.text)}
        editable={!locked}
        maxLength={DICTATION_MAX_LENGTH}
        multiline
        submitBehavior="blurAndSubmit"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="done"
        keyboardType={pinyin ? PINYIN_KEYBOARD : 'default'}
        accessibilityHint={hanTyped ? PINYIN_ONLY : undefined}
        style={[styles.input, styles.textarea, exercise.inputMode === 'hanzi' && styles.cnInput]}
      />
      {hanTyped && (
        <Text style={styles.dictationWarn} accessibilityRole="alert">
          {PINYIN_ONLY}
        </Text>
      )}
    </View>
  );
}

type Side = 'left' | 'right';
const WRONG_MS = 700;

/**
 * matching.html: tap one side, then the other. A right pair locks and joins its row; the log is the answer.
 * shortcut: the matched meaning moves at once, without the web's 180 ms slide; add it with an animated
 * meaning column if the PO wants that parity.
 */
export function Matching({
  pairs,
  rightOrder,
  moves,
  locked,
  finishNote,
  onMove,
}: {
  pairs: MatchingPair[];
  rightOrder: string[];
  moves: MatchingMove[];
  locked: boolean;
  /** Said after the last pair, in the same announcement, so a host's own verdict is not a second read. */
  finishNote?: string | null;
  onMove: (move: MatchingMove) => void;
}) {
  const styles = useStyles();
  const [picked, setPicked] = useState<{ side: Side; id: string } | null>(null);
  const [wrong, setWrong] = useState<MatchingMove | null>(null);
  useEffect(() => {
    if (!wrong) return;
    const timer = setTimeout(() => setWrong(null), WRONG_MS);
    return () => clearTimeout(timer);
  }, [wrong]);
  // Web `mt-shake`: the two cells that do not match.
  const shake = useShake(wrong ? 1 : 0, { distance: 4, duration: motion.base });
  const missed = (side: Side, pair: MatchingPair) => wrong !== null && (side === 'left' ? wrong.leftId : wrong.rightId) === pair.id;
  const done = matchingProgress(moves).locked;
  const words = useRef(new Map<string, ComponentRef<typeof View>>());
  const focusAfter = useRef<string | null>(null);
  // The matched cells are locked now: the screen reader goes to the next open word, wrapping (web).
  useEffect(() => {
    const matched = focusAfter.current;
    focusAfter.current = null;
    if (!matched) return;
    const locked = matchingProgress(moves).locked;
    const start = pairs.findIndex((p) => p.id === matched);
    const next = pairs.map((_, step) => pairs[(start + step + 1) % pairs.length]).find((p) => p && !locked.has(p.id));
    focusForScreenReader(next ? words.current.get(next.id) : null);
  }, [moves, pairs]);
  const rows = matchingRows(pairs.map((p) => p.id), rightOrder, moves);

  const tap = (side: Side, id: string) => {
    if (locked || wrong || done.has(id)) return;
    if (!picked || picked.side === side) {
      setPicked(picked?.side === side && picked.id === id ? null : { side, id });
      return;
    }
    const move = side === 'right' ? { leftId: picked.id, rightId: id } : { leftId: id, rightId: picked.id };
    setPicked(null);
    const word = pairs.find((p) => p.id === move.leftId);
    const meaning = pairs.find((p) => p.id === move.rightId);
    if (!word || !meaning) return;
    const spoken = word.leftReading ? `${word.left} ${word.leftReading}` : word.left;
    if (move.leftId === move.rightId) {
      focusAfter.current = move.leftId;
      const left = pairs.length - done.size - 1;
      AccessibilityInfo.announceForAccessibility(
        `Đúng: ${spoken} là ${meaning.right}. ${left > 0 ? `Còn ${left} cặp.` : `Đã ghép xong cả ${pairs.length} cặp.${finishNote ? ` ${finishNote}` : ''}`}`,
      );
    } else {
      setWrong(move);
      AccessibilityInfo.announceForAccessibility(`Chưa đúng: ${spoken} không phải ${meaning.right}. Chọn lại.`);
    }
    onMove(move);
  };

  const cell = (side: Side, pair: MatchingPair) => {
    const text = side === 'left' ? pair.left : pair.right;
    const name = side === 'left' && pair.leftReading ? `${pair.leftReading} ${pair.left}` : text;
    const matched = done.has(pair.id);
    const selected = picked?.side === side && picked.id === pair.id;
    const miss = missed(side, pair);
    return (
      <PressScale
        ref={
          side === 'left'
            ? (node) => {
                if (node) words.current.set(pair.id, node);
              }
            : undefined
        }
        accessibilityRole="button"
        accessibilityLabel={matched ? `${name}, đã ghép` : name}
        accessibilityState={{ selected, disabled: matched || locked }}
        disabled={matched || locked}
        onPress={() => tap(side, pair.id)}
        style={[styles.cell, selected && styles.optPicked, matched && styles.optRight, miss && styles.optWrong]}
      >
        {side === 'left' && pair.leftReading ? <Text style={styles.reading}>{pair.leftReading}</Text> : null}
        <Text style={[choiceFont(styles, text), miss && styles.wrongText]}>{text}</Text>
        <MarkIcon mark={matched ? 'right' : miss ? 'wrong' : null} />
      </PressScale>
    );
  };

  const half = (side: Side, pair: MatchingPair) => (
    <Animated.View style={[styles.half, missed(side, pair) && { transform: [{ translateX: shake }] }]}>{cell(side, pair)}</Animated.View>
  );

  return (
    <View style={styles.matching}>
      <Text style={styles.hint}>Chọn một ô bên trái, rồi chọn nghĩa của nó bên phải. Bấm lại ô đang chọn để bỏ chọn.</Text>
      <View style={styles.matchRow}>
        <Text style={styles.column}>Từ</Text>
        <Text style={styles.column}>Nghĩa</Text>
      </View>
      {pairs.map((pair, i) => {
        const meaning = pairs.find((p) => p.id === rows[i]);
        return (
          <View key={pair.id} style={styles.matchRow}>
            {half('left', pair)}
            {meaning ? half('right', meaning) : null}
          </View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => {
  const box = {
    borderWidth: 1,
    borderColor: semantic.borderControl,
    borderRadius: 10,
    backgroundColor: semantic.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;
  return {
  cn: { ...hanText, fontSize: fontSize.lg, color: semantic.textStrong, textAlign: 'center' },
  vi: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong, textAlign: 'center' },
  wrongText: { color: color.red800 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  opt: { ...box, flexBasis: '47%', flexGrow: 1, minHeight: 54, padding: space[3] },
  optPicked: { borderWidth: 1.5, borderColor: color.jade700 },
  optRight: { borderWidth: 1.5, borderColor: semantic.trackOn, backgroundColor: semantic.surfaceFaint },
  optWrong: { borderWidth: 1.5, borderColor: color.red600, backgroundColor: color.red100 },
  mark: { position: 'absolute', top: -4, right: -4, width: 19, height: 19, borderRadius: radius.pill, backgroundColor: color.jade600, alignItems: 'center', justifyContent: 'center' },
  markWrong: { backgroundColor: color.red600 },
  listening: { gap: space[2] },
  audio: { ...box, flexDirection: 'row', justifyContent: 'flex-start', gap: space[3], padding: space[2] },
  track: { flex: 1 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted, fontVariant: ['tabular-nums'] },
  wave: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 24, overflow: 'hidden' },
  waveBar: { width: 2, borderRadius: 2, backgroundColor: semantic.borderStrong },
  waveHeard: { backgroundColor: color.jade800 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'space-between', gap: space[2] },
  speed: { flexDirection: 'row', gap: space[2] },
  tool: { ...box, minWidth: 56, minHeight: MIN_TOUCH, paddingHorizontal: space[3] },
  toolOn: { borderColor: color.jade700, backgroundColor: color.jade50 },
  toolText: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textStrong },
  toolTextOn: { fontFamily: font.sansBold, color: color.jade800 },
  speedNote: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
  arrange: { gap: space[3] },
  hint: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  dictationWarn: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: fontSize.sm * 1.5, color: color.red700 },
  answerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, minHeight: MIN_TOUCH },
  empty: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  bank: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingBottom: space[3], borderBottomWidth: 1, borderColor: semantic.borderDefault },
  chip: { ...box, minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, paddingHorizontal: space[3] },
  bankChip: { backgroundColor: color.jade50, borderColor: color.jade50 },
  chipUsed: { backgroundColor: color.sand300, borderColor: color.sand300, opacity: 0.6 },
  hidden: { opacity: 0 },
  fill: { gap: space[4] },
  flex: { flex: 1 },
  dictation: { gap: space[3] },
  dictationHint: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  label: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  textarea: { minHeight: 96, paddingVertical: space[3], textAlignVertical: 'top' },
  cnInput: { ...hanText },
  sentence: { ...hanText, fontSize: 22, lineHeight: 36, color: semantic.textStrong },
  blank: { textDecorationLine: 'underline', color: color.jade800 },
  input: { minHeight: 48, paddingHorizontal: space[3], borderWidth: 1, borderColor: semantic.borderControl, borderRadius: radius.md, backgroundColor: semantic.surfaceCard, fontFamily: font.sans, fontSize: fontSize.lg, color: semantic.textStrong },
  matching: { gap: space[3] },
  matchRow: { flexDirection: 'row', gap: space[3], alignItems: 'stretch' },
  half: { flex: 1 },
  column: { flex: 1, fontFamily: font.sansBold, fontSize: fontSize.sm, color: semantic.textStrong },
  cell: { ...box, flex: 1, minHeight: 64, padding: space[2], borderRadius: radius.lg },
  reading: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  } as const;
});

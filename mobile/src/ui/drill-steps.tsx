/** The review drills that end a Từ vựng unit (vu-matching, vu-fill, vu-arrange-vi), graded on the phone (Q-G8). */
import { useEffect, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { PressScale } from './press-scale';
import { matchingProgress, type MatchingMove } from '../learn/exercise-model';
import { arrangedRight, type DrillChip, type DrillStep } from '../learn/vocabulary-drills';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, hanText, radius, space } from '../theme/tokens';
import { Button } from './button';
import { Matching } from './exercise-bodies';
import { FeedbackCard, type FeedbackTone } from './feedback-card';
import { Icon } from './icon';
import { focusForScreenReader } from './screen-reader-focus';
import { ListenPad } from './speech-buttons';
import { useAnnounce } from './use-announce';

type Verdict = { tone: FeedbackTone; title: string; text: string | null };

const NAMES: Record<DrillStep['kind'], string> = { match: 'Ghép từ với nghĩa', fill: 'Điền chỗ trống', arrange: 'Sắp xếp', listen: 'Nghe và sắp xếp' };

const sentenceVerdict = (right: boolean, sentence: string): Verdict =>
  right ? { tone: 'right', title: 'Chính xác', text: sentence } : { tone: 'wrong', title: 'Chưa đúng', text: `Câu đúng: ${sentence}` };

/** One drill: its body (scrolls) and its footer, where the verdict and "Tiếp tục" replace the checks. */
export function DrillView({
  step,
  place,
  count,
  headingRef,
  onNext,
}: {
  step: DrillStep;
  place: number;
  count: number;
  headingRef: Ref<ComponentRef<typeof Text>>;
  onNext: () => void;
}) {
  const styles = useStyles();
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  // The control just used is gone or disabled: the screen reader goes to "Tiếp tục" (web).
  const goOn = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    return verdict ? focusForScreenReader(goOn.current) : undefined;
  }, [verdict]);
  const kicker = `Ôn tập ${place}/${count} · ${NAMES[step.kind]}`;
  // Matching announces each pair itself, and the match verdict with its last pair (finishNote).
  useAnnounce(verdict && step.kind !== 'match' ? `${verdict.title}. ${verdict.text ?? ''}` : null);
  const frame = (body: ReactNode, check?: ReactNode) => (
    <>
      <ScrollView contentContainerStyle={styles.main}>{body}</ScrollView>
      <View style={styles.foot}>
        <View>{verdict ? <FeedbackCard unit tone={verdict.tone} title={verdict.title} text={verdict.text} /> : null}</View>
        {verdict ? <Button ref={goOn} label="Tiếp tục" size="md" onPress={onNext} /> : check}
      </View>
    </>
  );
  if (step.kind === 'match') return <MatchDrill step={step} title={kicker} headingRef={headingRef} frame={frame} onDone={setVerdict} />;
  if (step.kind === 'fill') return <FillDrill step={step} kicker={kicker} headingRef={headingRef} frame={frame} onDone={setVerdict} />;
  return <ArrangeDrill step={step} kicker={kicker} headingRef={headingRef} frame={frame} verdict={verdict} onDone={setVerdict} />;
}

type FrameProps<K> = {
  step: Extract<DrillStep, { kind: K }>;
  headingRef: Ref<ComponentRef<typeof Text>>;
  frame: (body: ReactNode, check?: ReactNode) => ReactNode;
  onDone: (verdict: Verdict) => void;
};

function MatchDrill({ step, title, headingRef, frame, onDone }: FrameProps<'match'> & { title: string }) {
  const styles = useStyles();
  const [moves, setMoves] = useState<MatchingMove[]>([]);
  const matched = matchingProgress(moves).locked.size;
  const done = matched === step.pairs.length;
  // Misses so far; the move that finishes is a right one, so this is the final count then.
  const mistakes = moves.length - matched;
  return frame(
    <>
      <Text ref={headingRef} accessibilityRole="header" style={styles.matchTitle}>
        {title}
      </Text>
      <Matching
        pairs={step.pairs}
        rightOrder={step.rightOrder}
        moves={moves}
        locked={done}
        finishNote={mistakes === 0 ? null : `Hoàn thành · Sai ${mistakes} lần.`}
        onMove={(move) => {
          const next = [...moves, move];
          setMoves(next);
          const right = matchingProgress(next).locked.size;
          if (right < step.pairs.length) return;
          const missed = next.length - right;
          onDone(
            missed === 0
              ? { tone: 'right', title: 'Chính xác', text: `Bạn đã ghép đúng cả ${step.pairs.length} cặp.` }
              : { tone: 'neutral', title: `Hoàn thành · Sai ${missed} lần`, text: null },
          );
        }}
      />
    </>,
  );
}

function ChipFace({ chip, big }: { chip: DrillChip; big?: boolean }) {
  const styles = useStyles();
  return (
    <>
      <Text style={styles.chipPinyin}>{chip.pinyin}</Text>
      <Text style={[styles.chipHanzi, big && styles.chipBig]}>{chip.hanzi}</Text>
    </>
  );
}

function Prompt({ kicker, title, headingRef }: { kicker: string; title: string; headingRef: Ref<ComponentRef<typeof Text>> }) {
  const styles = useStyles();
  return (
    <>
      <Text style={styles.kicker}>{kicker}</Text>
      <Text ref={headingRef} accessibilityRole="header" style={styles.question}>
        {title}
      </Text>
    </>
  );
}

function FillDrill({ step, kicker, headingRef, frame, onDone }: FrameProps<'fill'> & { kicker: string }) {
  const styles = useStyles();
  const { color } = useTheme();
  const [picked, setPicked] = useState<number | null>(null);
  const chosen = picked === null ? null : step.options[picked];
  return frame(
    <>
      <Prompt kicker={kicker} title="Chọn từ điền vào chỗ trống" headingRef={headingRef} />
      <Text style={styles.sentence} accessibilityLabel={`${step.before}${chosen ? chosen.hanzi : ' chỗ trống '}${step.after}`}>
        {step.before}
        <Text style={[styles.blank, picked !== null && picked !== step.answer && styles.blankWrong]}>{chosen ? chosen.hanzi : '＿＿'}</Text>
        {step.after}
      </Text>
      {step.vi ? <Text style={styles.sub}>{step.vi}</Text> : null}
      <View accessibilityRole="radiogroup" style={styles.grid}>
        {step.options.map((option, index) => {
          const checked = picked === index;
          const mark = picked === null ? null : index === step.answer ? 'right' : checked ? 'wrong' : null;
          const spoken = mark === 'wrong' ? ', sai' : mark === 'right' ? (checked ? ', đúng' : ', đáp án đúng') : '';
          return (
            <PressScale
              key={option.hanzi}
              accessibilityRole="radio"
              accessibilityLabel={`${option.hanzi} ${option.pinyin}${spoken}`}
              accessibilityState={{ checked, disabled: picked !== null }}
              disabled={picked !== null}
              onPress={() => {
                setPicked(index);
                onDone(sentenceVerdict(index === step.answer, step.sentence));
              }}
              style={[styles.option, mark === 'right' && styles.right, mark === 'wrong' && styles.wrong]}
            >
              <ChipFace chip={option} big />
              {mark ? <Icon name={mark === 'right' ? 'check-circle' : 'x-circle'} size={18} color={mark === 'right' ? color.jade700 : color.red600} /> : null}
            </PressScale>
          );
        })}
      </View>
    </>,
  );
}

/** "Xếp thành câu tiếng Trung" from its meaning, or "Nghe rồi xếp lại câu" from the phone's voice. */
function ArrangeDrill({ step, kicker, headingRef, frame, verdict, onDone }: FrameProps<'arrange' | 'listen'> & { kicker: string; verdict: Verdict | null }) {
  const styles = useStyles();
  // Chip indexes in the order the learner placed them.
  const [placed, setPlaced] = useState<number[]>([]);
  const left = step.chips.length - placed.length;
  const checked = verdict !== null;
  return frame(
    <>
      <Prompt kicker={kicker} title={step.kind === 'listen' ? 'Nghe rồi xếp lại câu' : 'Xếp thành câu tiếng Trung'} headingRef={headingRef} />
      {step.kind === 'listen' ? <ListenPad sentence={step.sentence} /> : <Text style={styles.prompt}>{step.vi}</Text>}
      <View accessibilityLabel="Câu bạn ghép" style={[styles.answer, verdict && (verdict.tone === 'right' ? styles.answerRight : styles.answerWrong)]}>
        {placed.length === 0 ? <Text style={styles.empty}>Chạm vào các mảnh bên dưới</Text> : null}
        {placed.map((chipIndex, place) => {
          const chip = step.chips[chipIndex];
          if (!chip) return null;
          return (
            <PressScale
              key={chipIndex}
              accessibilityRole="button"
              accessibilityLabel={checked ? chip.hanzi : `Bỏ ${chip.hanzi}`}
              accessibilityState={{ disabled: checked }}
              disabled={checked}
              onPress={() => setPlaced(placed.filter((_, at) => at !== place))}
              style={styles.token}
            >
              <ChipFace chip={chip} />
            </PressScale>
          );
        })}
      </View>
      <View accessibilityLabel="Các mảnh để chọn" style={styles.bank}>
        {step.bank.map((chipIndex) => {
          const chip = step.chips[chipIndex];
          if (!chip) return null;
          const used = placed.includes(chipIndex);
          return (
            <PressScale
              key={chipIndex}
              accessibilityRole="button"
              accessibilityLabel={`Thêm ${chip.hanzi}`}
              accessibilityState={{ disabled: used || checked }}
              // A used chip keeps its place but leaves the screen reader (web).
              accessibilityElementsHidden={used}
              importantForAccessibility={used ? 'no-hide-descendants' : 'auto'}
              disabled={used || checked}
              onPress={() => setPlaced([...placed, chipIndex])}
              style={[styles.token, used && styles.used]}
            >
              <ChipFace chip={chip} />
            </PressScale>
          );
        })}
      </View>
      {step.kind === 'listen' && checked ? <Text style={styles.sub}>{[step.pinyin, step.vi].filter(Boolean).join(' ')}</Text> : null}
    </>,
    <View style={styles.checkRow}>
      <Text style={styles.note}>{`Còn ${left} mảnh. Xếp đủ rồi bấm Xác nhận.`}</Text>
      <Button
        label="Xác nhận"
        size="md"
        disabled={left > 0}
        style={styles.confirm}
        onPress={() => onDone(sentenceVerdict(arrangedRight(step.chips, placed), step.sentence))}
      />
    </View>,
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  main: { padding: space[4], paddingBottom: space[6], gap: space[3] },
  foot: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[2] },
  matchTitle: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  kicker: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, lineHeight: 22, color: color.jade800 },
  question: { fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong },
  sentence: { ...hanText, marginVertical: space[3], fontSize: fontSize.xxl, lineHeight: 40, color: semantic.textStrong, textAlign: 'center' },
  blank: { color: color.jade800, textDecorationLine: 'underline' },
  blankWrong: { color: color.red700 },
  sub: { fontFamily: font.sans, fontSize: fontSize.base, color: semantic.textMuted, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  option: { flexBasis: '47%', flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 72, padding: space[3], borderWidth: 2, borderColor: semantic.borderDefault, borderRadius: radius.lg, backgroundColor: semantic.surfaceCard },
  right: { borderColor: color.jade600, backgroundColor: color.jade50 },
  wrong: { borderColor: color.red600, backgroundColor: color.red100 },
  chipPinyin: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  chipHanzi: { ...hanText, fontSize: 22, lineHeight: 28, color: semantic.textStrong },
  chipBig: { fontSize: fontSize.xxl, lineHeight: 36 },
  prompt: { padding: space[4], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.lg, backgroundColor: semantic.surfaceCard, fontFamily: font.sans, fontSize: fontSize.lg, color: semantic.textStrong },
  answer: { minHeight: 72, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2], padding: space[3], borderBottomWidth: 2, borderBottomColor: color.sand400 },
  answerRight: { borderBottomColor: color.jade600 },
  answerWrong: { borderBottomColor: color.red600 },
  empty: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted },
  bank: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[2], marginTop: space[6] },
  token: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[4], paddingVertical: space[1], borderWidth: 1, borderBottomWidth: 3, borderColor: color.sand400, borderRadius: radius.md, backgroundColor: semantic.surfaceCard },
  used: { opacity: 0 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  note: { flex: 2, fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  confirm: { flex: 1 },
}));

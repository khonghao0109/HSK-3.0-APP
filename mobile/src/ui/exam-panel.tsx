/**
 * "Danh sách câu" of the exam room and the "Xem lại" mode before submitting (web exam-take.tsx panel,
 * exam-pre-submit-review.tsx; Q216, Q225). Both show only the learner's own state: answered, flagged.
 */
import { ScrollView, Text, View } from 'react-native';
import { PressScale } from './press-scale';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EXAM_ROOM, panelCellLabel, reviewSections, type ExamAnswerState, type FlatQuestion } from '../exam/exam-model';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, radius, space } from '../theme/tokens';
import { Button } from './button';
import { FadeModal } from './fade-modal';
import { Icon } from './icon';
import { Rise } from './rise';

type Counts = { total: number; answered: number; unanswered: number; flagged: number };

/** One number of a grid. The state is drawn as a tick, a bookmark and a ring, and said in `label`. */
function Cell({ number, label, answered, flagged, current, onPress }: { number: number; label: string; answered: boolean; flagged: boolean; current: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: current }}
      onPress={onPress}
      style={[styles.cell, answered && styles.cellDone, current && styles.cellCurrent]}
    >
      <Text style={[styles.cellNumber, answered && styles.cellNumberDone]}>{number}</Text>
      {answered ? (
        <View style={styles.cellTick}>
          <Icon name="check" size={12} strokeWidth={3} color={semantic.textBrand} />
        </View>
      ) : null}
      {flagged ? (
        <View style={styles.cellFlag}>
          <Icon name="bookmark-fill" size={14} color={color.amberText} />
        </View>
      ) : null}
    </PressScale>
  );
}

function Legend({ answered, unanswered, flagged }: { answered: string; unanswered: string; flagged: string }) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  return (
    <View accessibilityLabel={EXAM_ROOM.reviewLegend} style={styles.legend}>
      <View style={styles.legendItem}>
        <Icon name="check" size={16} strokeWidth={3} color={semantic.textBrand} />
        <Text style={styles.legendText}>{answered}</Text>
      </View>
      <View style={styles.legendItem}>
        <View style={styles.legendEmpty} />
        <Text style={styles.legendText}>{unanswered}</Text>
      </View>
      <View style={styles.legendItem}>
        <Icon name="bookmark-fill" size={16} color={color.amberText} />
        <Text style={styles.legendText}>{flagged}</Text>
      </View>
    </View>
  );
}

/** The sheet with every question number, flat across the sections as on the web. */
export function ExamQuestionPanel({
  open,
  flat,
  states,
  index,
  counts,
  locked,
  busy,
  onPick,
  onReview,
  onSubmit,
  onClose,
}: {
  open: boolean;
  flat: readonly FlatQuestion[];
  states: ReadonlyMap<string, ExamAnswerState>;
  index: number;
  counts: Counts;
  /** The attempt takes no more answers: nothing to review or submit. */
  locked: boolean;
  /** A submit is on its way. */
  busy: boolean;
  onPick: (index: number) => void;
  onReview: () => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <FadeModal visible={open} onRequestClose={onClose}>
      <View style={styles.scrim}>
        <PressScale accessibilityRole="button" accessibilityLabel="Đóng danh sách câu" onPress={onClose} style={styles.away} />
        <Rise accessibilityViewIsModal style={[styles.sheet, { paddingBottom: space[4] + insets.bottom }]}>
          <View style={styles.head}>
            <Text accessibilityRole="header" style={styles.title}>
              {EXAM_ROOM.list}
            </Text>
            <Text style={styles.badge}>{`${counts.answered}/${counts.total}`}</Text>
          </View>
          <Legend answered={EXAM_ROOM.legendDone} unanswered={EXAM_ROOM.legendTodo} flagged={EXAM_ROOM.legendFlagged} />
          {/* Scrolls: a long paper or large text must leave the two buttons reachable. */}
          <ScrollView style={styles.scroll} contentContainerStyle={styles.grid}>
            {flat.map((entry, position) => {
              const state = states.get(entry.question.key);
              const answered = !!state && state.answer !== null;
              const flagged = state?.isFlagged === true;
              const current = position === index;
              return (
                <Cell
                  key={entry.question.key}
                  number={entry.number}
                  label={panelCellLabel(entry.number, { current, answered, flagged })}
                  answered={answered}
                  flagged={flagged}
                  current={current}
                  onPress={() => onPick(position)}
                />
              );
            })}
          </ScrollView>
          <View style={styles.actions}>
            <Button label={EXAM_ROOM.review} size="md" variant="outline" disabled={locked} style={styles.action} onPress={onReview} />
            <Button label={EXAM_ROOM.submit} size="md" disabled={locked || busy} style={styles.action} onPress={onSubmit} />
          </View>
        </Rise>
      </View>
    </FadeModal>
  );
}

/** The "Xem lại" mode: counts, then the numbers by section; a number goes back to its question. */
export function ExamReview({
  flat,
  states,
  index,
  counts,
  busy,
  onPick,
  onSubmit,
  onContinue,
}: {
  flat: readonly FlatQuestion[];
  states: ReadonlyMap<string, ExamAnswerState>;
  index: number;
  counts: Counts;
  busy: boolean;
  onPick: (index: number) => void;
  onSubmit: () => void;
  onContinue: () => void;
}) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const summary = [
    [EXAM_ROOM.reviewAnswered, counts.answered],
    [EXAM_ROOM.reviewUnanswered, counts.unanswered],
    [EXAM_ROOM.reviewFlagged, counts.flagged],
  ] as const;
  return (
    <View style={styles.review}>
      <View accessibilityLabel={EXAM_ROOM.reviewSummary} style={styles.summary}>
        {summary.map(([label, value]) => (
          <View key={label} accessible accessibilityLabel={`${label}: ${value}`} style={styles.summaryItem}>
            <Text style={styles.summaryValue}>{value}</Text>
            <Text style={styles.summaryLabel}>{label}</Text>
          </View>
        ))}
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        {EXAM_ROOM.reviewHeading}
      </Text>
      <Legend answered={EXAM_ROOM.reviewAnswered} unanswered={EXAM_ROOM.reviewUnanswered} flagged={EXAM_ROOM.reviewFlagged} />
      {reviewSections(flat, states).map((section) => (
        <View key={section.key} style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {section.title}
          </Text>
          <View style={styles.grid}>
            {section.cells.map((cell) => (
              <Cell key={cell.questionKey} number={cell.number} label={cell.label} answered={cell.answered} flagged={cell.flagged} current={cell.index === index} onPress={() => onPick(cell.index)} />
            ))}
          </View>
        </View>
      ))}
      <View style={styles.tip}>
        <Icon name="info" size={18} color={semantic.textStrong} />
        <Text style={styles.tipText}>
          <Text style={styles.tipLabel}>{EXAM_ROOM.reviewTipLabel}</Text> {EXAM_ROOM.reviewTip}
        </Text>
      </View>
      <View style={styles.reviewActions}>
        <Button label={EXAM_ROOM.submit} disabled={busy} onPress={onSubmit} />
        <Button label={EXAM_ROOM.reviewContinue} variant="outline" onPress={onContinue} />
      </View>
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: color.scrim },
  away: { flex: 1 },
  sheet: { maxHeight: '85%', gap: space[3], paddingTop: space[4], paddingHorizontal: space[4], borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: semantic.surfaceCard },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  title: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  badge: { paddingVertical: 2, paddingHorizontal: space[2], borderRadius: radius.pill, overflow: 'hidden', backgroundColor: semantic.surfaceFaint, fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand, fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space[4] },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  legendEmpty: { width: 14, height: 14, borderRadius: 4, borderWidth: 1.5, borderColor: semantic.borderStrong },
  legendText: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textBody },
  scroll: { flexGrow: 0 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  cell: { minWidth: MIN_TOUCH + 4, minHeight: MIN_TOUCH + 4, paddingHorizontal: space[1], alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1.5, borderColor: semantic.borderStrong, backgroundColor: semantic.surfaceCard },
  cellDone: { borderColor: color.jade600, backgroundColor: semantic.surfaceFaint },
  // A thicker, darker ring: the current question is not told by the fill colour.
  cellCurrent: { borderWidth: 3, borderColor: semantic.textStrong },
  cellNumber: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textBody, fontVariant: ['tabular-nums'] },
  cellNumberDone: { color: semantic.textBrand },
  cellTick: { position: 'absolute', left: 2, bottom: 1 },
  cellFlag: { position: 'absolute', right: 1, top: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  action: { flexGrow: 1, flexBasis: 120 },
  review: { gap: space[4] },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  summaryItem: { flexGrow: 1, flexBasis: 90, gap: 2, padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  summaryValue: { fontFamily: font.sansBold, fontSize: fontSize.xl, color: semantic.textStrong, fontVariant: ['tabular-nums'] },
  summaryLabel: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  section: { gap: space[2] },
  sectionTitle: { fontFamily: font.sansBold, fontSize: fontSize.sm, color: semantic.textBrand },
  tip: { flexDirection: 'row', gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: semantic.surfaceFaint },
  tipText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textBody },
  tipLabel: { fontFamily: font.sansBold },
  reviewActions: { gap: space[3] },
}));

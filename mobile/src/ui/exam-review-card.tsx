/** One question of the post-submit review (web exam-review-view.tsx `QuestionPanel`), M7.7c Pha F. */
import type { ComponentRef, Ref } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';

import type { ExamReviewQuestion } from '../api/exam-contract';
import {
  correctAnswerText,
  EXAM_REVIEW,
  learnerAnswerText,
  mcqOptions,
  questionStatus,
  REVIEW_STATUS_ICONS,
  REVIEW_STATUS_LABELS,
  type ReviewStatus,
} from '../exam/exam-review-model';
import type { ReviewMedia } from '../exam/use-review-media';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, hanText, radius, space } from '../theme/tokens';
import { Button } from './button';
import { ReviewAudio, ReviewImage } from './exam-review-media';
import { Icon, type IconName } from './icon';

const HAN = /\p{Script=Han}/u;

/** A word beside its icon: a state is never a colour alone. */
function Mark({ icon, text, tint }: { icon: IconName; text: string; tint: string }) {
  const styles = useStyles();
  return (
    <View style={styles.mark}>
      <Icon name={icon} size={14} strokeWidth={2.2} color={tint} />
      <Text style={[styles.markText, { color: tint }]}>{text}</Text>
    </View>
  );
}

function Line({ term, text }: { term: string; text: string }) {
  const styles = useStyles();
  return (
    <View accessible accessibilityLabel={`${term}: ${text}`} style={styles.line}>
      <Text style={styles.term}>{term}</Text>
      <Text style={HAN.test(text) ? styles.valueHan : styles.value}>{text}</Text>
    </View>
  );
}

export function ExamReviewCard({
  question,
  media,
  headingRef,
  onLayout,
  onAsk,
}: {
  question: ExamReviewQuestion;
  media: ReviewMedia;
  /** "Câu n": where the screen reader goes after a tap on the grid. */
  headingRef: Ref<ComponentRef<typeof Text>>;
  onLayout: (event: LayoutChangeEvent) => void;
  /** "Hỏi AI" about this question; absent when the account has no AI chat (chat-spec §1.3). */
  onAsk?: () => void;
}) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const tint: Record<ReviewStatus, string> = { correct: semantic.textBrand, wrong: color.red700, blank: semantic.textMuted };
  const status = questionStatus(question);
  const n = question.orderIndex;
  const options = question.type === 'mcq' ? mcqOptions(question) : [];
  return (
    <View testID={`review-question-${n}`} onLayout={onLayout} style={styles.card}>
      <View style={styles.head}>
        <Text ref={headingRef} accessibilityRole="header" style={styles.number}>{`Câu ${n}`}</Text>
        <Mark icon={REVIEW_STATUS_ICONS[status]} text={REVIEW_STATUS_LABELS[status]} tint={tint[status]} />
        {question.isFlagged ? <Mark icon="bookmark" text={EXAM_REVIEW.flagged} tint={color.amberText} /> : null}
      </View>
      {question.content.trim() ? <Text style={HAN.test(question.content) ? styles.contentHan : styles.content}>{question.content}</Text> : null}

      {options.length > 0 ? (
        <View accessibilityLabel={EXAM_REVIEW.options} style={styles.options}>
          {options.map((option) => {
            // The option the learner chose and got right carries only the mark of the right one.
            const mark = option.isCorrect ? EXAM_REVIEW.correct : option.isChosen ? EXAM_REVIEW.chosen : null;
            const text = option.letterOnly ? option.letter : `${option.letter}. ${option.text}`;
            return (
              <View key={option.id} accessible accessibilityLabel={mark ? `${text}, ${mark}` : text} style={[styles.option, option.isCorrect ? styles.green : option.isChosen ? styles.red : null]}>
                <View style={styles.optionRow}>
                  <Text style={styles.letter}>{option.letter}</Text>
                  {option.letterOnly ? null : <Text style={HAN.test(option.text) ? styles.optionHan : styles.optionText}>{option.text}</Text>}
                </View>
                {mark ? <Mark icon={option.isCorrect ? 'check' : 'x'} text={mark} tint={option.isCorrect ? semantic.textBrand : color.red700} /> : null}
              </View>
            );
          })}
        </View>
      ) : null}
      <Line term={EXAM_REVIEW.chosen} text={status === 'blank' ? REVIEW_STATUS_LABELS.blank : learnerAnswerText(question)} />
      <Line term={EXAM_REVIEW.correct} text={correctAnswerText(question)} />

      {question.audio ? <ReviewAudio item={question.audio} label={`Âm thanh câu ${n}`} media={media} /> : null}
      {question.image ? <ReviewImage item={question.image} label={`Hình ảnh câu ${n}`} media={media} /> : null}
      {question.explanation !== null ? (
        <View style={styles.why}>
          <Text style={styles.term}>{EXAM_REVIEW.why}</Text>
          <Text style={styles.explanation}>{question.explanation}</Text>
        </View>
      ) : null}
      {onAsk ? (
        // Q388: every graded question; filled where the learner needs it most (wrong or left blank).
        <Button label={EXAM_REVIEW.askAi} accessibilityLabel={`${EXAM_REVIEW.askAi} về Câu ${n}`} size="md" variant={status === 'correct' ? 'outline' : 'primary'} leading={<Icon name="sparkles" size={18} color={status === 'correct' ? semantic.textStrong : semantic.onAction} />} style={styles.ask} onPress={onAsk} />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  green: { borderColor: color.jade600, backgroundColor: color.jade50 },
  red: { borderColor: color.red600, backgroundColor: color.red100 },
  ask: { alignSelf: 'flex-start', marginTop: space[2] },
  card: { gap: space[3], padding: space[4], borderRadius: radius.lg, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space[3], rowGap: space[1] },
  number: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  markText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm },
  content: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  contentHan: { ...hanText, fontSize: 20, lineHeight: 32, color: semantic.textStrong },
  options: { gap: space[2] },
  option: { gap: space[1], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault },
  optionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  letter: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  optionText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textBody },
  optionHan: { ...hanText, flex: 1, fontSize: fontSize.lg, color: semantic.textStrong },
  line: { gap: 2 },
  term: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textMuted },
  value: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
  valueHan: { ...hanText, fontSize: fontSize.lg, color: semantic.textStrong },
  why: { gap: 2, paddingTop: space[3], borderTopWidth: 1, borderTopColor: semantic.borderDefault },
  explanation: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
}));

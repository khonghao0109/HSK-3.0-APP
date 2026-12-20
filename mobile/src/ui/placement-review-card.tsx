/** One answered question of the placement review (Q378; web placement-review-list). */
import { StyleSheet, Text, View } from 'react-native';

import type { PlacementReviewItem } from '../api/placement-result-contract';
import { optionLabel, SKILL_LABELS } from '../placement/placement-model';
import { reviewAnswerText, reviewOptions, type PlacementOptionState } from '../placement/placement-result-model';
import { card, color, font, fontSize, hanText, radius, semantic, space } from '../theme/tokens';
import { Icon } from './icon';
import { QuestionImage } from './question-image';

const HAN = /\p{Script=Han}/u;
const NO_ANSWER = 'Không đọc được đáp án.';
const GREEN = { borderColor: semantic.textBrand, backgroundColor: semantic.surfaceFaint };
const RED = { borderColor: color.red600, backgroundColor: color.red100 };

export function PlacementReviewCard({ item }: { item: PlacementReviewItem }) {
  const options = reviewOptions(item);
  const verdict = item.isCorrect ? 'Đúng' : 'Sai';
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title}>{`Câu ${item.index} · ${SKILL_LABELS[item.skill]}`}</Text>
        {/* Never colour alone: an icon and the word. */}
        <View style={styles.verdict} accessible accessibilityLabel={`Câu ${item.index}: ${verdict}`}>
          <Icon name={item.isCorrect ? 'check-circle' : 'x-circle'} size={18} color={item.isCorrect ? semantic.textBrand : color.alertErrorText} />
          <Text style={[styles.verdictText, !item.isCorrect && styles.wrongText]}>{verdict}</Text>
        </View>
      </View>
      {item.content.trim() ? <Text style={HAN.test(item.content) ? styles.contentHan : styles.content}>{item.content}</Text> : null}
      {item.image?.kind === 'image' ? <QuestionImage mediaId={item.image.mediaId} alt={`Hình minh hoạ câu ${item.index}`} /> : null}
      {options ? (
        <View style={styles.list}>
          {options.map((option, position) => (
            <Option key={option.id} option={option} position={position} />
          ))}
        </View>
      ) : (
        <View style={styles.list}>
          <Answer term="Bạn trả lời" text={reviewAnswerText(item, item.learnerAnswer)} right={item.isCorrect} />
          <Answer term="Đáp án đúng" text={reviewAnswerText(item, item.correctAnswer)} right />
        </View>
      )}
      {item.explanation ? (
        <Text style={styles.explanation}>
          <Text style={styles.explanationLead}>Giải thích: </Text>
          {item.explanation}
        </Text>
      ) : null}
    </View>
  );
}

function Option({ option, position }: { option: PlacementOptionState; position: number }) {
  const { letter, text } = optionLabel(option.text, position);
  const marks = [option.chosen && 'Bạn chọn', option.correct && 'Đáp án đúng'].filter((mark): mark is string => mark !== false);
  const label = [letter, text, ...marks].filter((part) => part !== null).join('. ');
  return (
    <View style={[styles.box, option.correct ? GREEN : option.chosen ? RED : null]} accessible accessibilityLabel={label}>
      <View style={styles.optionRow}>
        <Text style={styles.letter}>{letter}</Text>
        {text === null ? null : <Text style={HAN.test(text) ? styles.answerHan : styles.answer}>{text}</Text>}
      </View>
      {marks.length > 0 ? (
        <View style={styles.marks}>
          {option.chosen ? <Mark icon={option.correct ? 'check' : 'x'} text="Bạn chọn" /> : null}
          {option.correct ? <Mark icon="check-circle" text="Đáp án đúng" /> : null}
        </View>
      ) : null}
    </View>
  );
}

function Mark({ icon, text }: { icon: 'check' | 'x' | 'check-circle'; text: string }) {
  return (
    <View style={styles.mark}>
      <Icon name={icon} size={14} color={semantic.textStrong} />
      <Text style={styles.markText}>{text}</Text>
    </View>
  );
}

function Answer({ term, text, right }: { term: string; text: string | null; right: boolean }) {
  const shown = text ?? NO_ANSWER;
  return (
    <View style={[styles.box, right ? GREEN : RED]} accessible accessibilityLabel={`${term}: ${shown}`}>
      <Text style={styles.markText}>{term}</Text>
      <Text style={HAN.test(shown) ? styles.answerHan : styles.answer}>{shown}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { ...card, gap: space[3], padding: space[4], borderRadius: radius.lg },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  title: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verdictText: { fontFamily: font.sansBold, fontSize: fontSize.sm, color: semantic.textBrand },
  wrongText: { color: color.alertErrorText },
  content: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textStrong },
  contentHan: { ...hanText, fontSize: 20, lineHeight: 32, color: semantic.textStrong },
  list: { gap: space[2] },
  box: { gap: 4, padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  letter: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  answer: { flexShrink: 1, fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
  answerHan: { ...hanText, flexShrink: 1, fontSize: 20, lineHeight: 30, color: semantic.textStrong },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  markText: { fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: semantic.textStrong },
  explanation: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 20, color: semantic.textMuted },
  explanationLead: { fontFamily: font.sansBold, color: semantic.textStrong },
});

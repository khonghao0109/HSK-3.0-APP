/** The pending question of the placement test (mockup placement-test.html; behaviour of the web). */
import { useEffect, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PlacementQuestion } from '../api/placement-contract';
import { AudioButton, useLessonAudio } from '../audio/lesson-audio';
import { FILL_MAX_CODE_POINTS, optionLabel, placementOptions, placementPrompt, SKILL_LABELS, type PlacementDraft } from '../placement/placement-model';
import { color, font, fontSize, hanText, semantic, space } from '../theme/tokens';
import { ArrangeSentence, FillBlank } from './exercise-bodies';
import { QuestionImage } from './question-image';

const HAN = /\p{Script=Han}/u;

export function PlacementQuestionBody({
  question,
  draft,
  locked,
  headingRef,
  onChange,
  onSubmit,
}: {
  question: PlacementQuestion;
  draft: PlacementDraft;
  locked: boolean;
  headingRef: Ref<ComponentRef<typeof Text>>;
  onChange: (draft: PlacementDraft) => void;
  /** Return in the blank, with what the field holds. */
  onSubmit: (typed: string) => void;
}) {
  const { stop } = useLessonAudio();
  // This question's sound goes with it (the screen gives each question its own body).
  useEffect(() => stop, [stop]);
  const kicker = <Text style={styles.kicker}>{SKILL_LABELS[question.skill]}</Text>;
  const media = <QuestionMedia question={question} />;

  if (question.type === 'fill_blank') {
    return (
      <View style={styles.body}>
        {kicker}
        <Text style={styles.instruction}>{placementPrompt(question.type)}</Text>
        {media}
        <FillBlank
          headingRef={headingRef}
          prompt={question.content}
          value={draft.text}
          locked={locked}
          maxLength={FILL_MAX_CODE_POINTS}
          onChange={(text) => onChange({ ...draft, text })}
          onSubmit={onSubmit}
        />
      </View>
    );
  }

  if (question.type === 'arrange_sentence') {
    return (
      <View style={styles.body}>
        {kicker}
        <Text ref={headingRef} accessibilityRole="header" style={styles.heading}>
          {question.content || placementPrompt(question.type)}
        </Text>
        {media}
        <ArrangeSentence
          tokens={question.answers.tokens ?? []}
          placed={draft.order}
          locked={locked}
          result={null}
          onChange={(order) => onChange({ ...draft, order })}
        />
      </View>
    );
  }

  return (
    <View style={styles.body}>
      {kicker}
      <Text ref={headingRef} accessibilityRole="header" style={styles.heading}>
        {placementPrompt(question.type)}
      </Text>
      {question.content.trim() ? (
        <Text style={HAN.test(question.content) ? styles.contentHan : styles.content}>{question.content}</Text>
      ) : null}
      {media}
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={placementPrompt(question.type)}>
        {placementOptions(question).map((option, index) => {
          const { letter, text } = optionLabel(option.text, index);
          const selected = draft.choice === option.id;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityLabel={text === null ? letter : `${letter}. ${text}`}
              accessibilityState={{ checked: selected, disabled: locked }}
              disabled={locked}
              onPress={() => onChange({ ...draft, choice: option.id })}
              style={[styles.option, selected && styles.optionOn]}
            >
              <View style={styles.mark}>
                <Text style={styles.markText}>{letter}</Text>
              </View>
              {text === null ? null : <Text style={HAN.test(text) ? styles.optionHan : styles.optionText}>{text}</Text>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function QuestionMedia({ question }: { question: PlacementQuestion }) {
  if (question.image?.kind === 'image') {
    return <QuestionImage mediaId={question.image.mediaId} alt={`Hình minh hoạ câu ${question.index}`} />;
  }
  if (question.image?.kind === 'audio') {
    return <AudioButton mediaId={question.image.mediaId} label="Nghe câu hỏi" text="Nghe câu hỏi" />;
  }
  return null;
}

const styles = StyleSheet.create({
  body: { gap: space[3] },
  kicker: { fontFamily: font.sansBold, fontSize: fontSize.xs, color: color.jade800 },
  heading: { fontFamily: font.sansSemiBold, fontSize: 19, lineHeight: 26, color: color.navy900 },
  instruction: { fontFamily: font.sans, fontSize: 14, color: color.stone700 },
  content: { fontFamily: font.sans, fontSize: 14, lineHeight: 21, color: color.stone700 },
  contentHan: { ...hanText, fontSize: 22, lineHeight: 34, color: color.navy900 },
  // `.pt__options .option`.
  options: { marginTop: space[6], gap: 19 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    minHeight: 75,
    paddingVertical: space[3],
    paddingHorizontal: 22,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  optionOn: { borderWidth: 2, paddingVertical: space[3] - 1, paddingHorizontal: 21, borderColor: color.jade600, backgroundColor: color.jade50 },
  // Grows with the letter when text is large.
  mark: { minWidth: 36, minHeight: 36, paddingHorizontal: 4, borderRadius: 999, backgroundColor: color.jade800, alignItems: 'center', justifyContent: 'center' },
  markText: { fontFamily: font.sansBold, fontSize: 16, color: color.paper },
  optionHan: { ...hanText, flex: 1, fontSize: 22, color: color.navy900 },
  optionText: { flex: 1, fontFamily: font.sansMedium, fontSize: fontSize.md, color: color.navy900 },
});

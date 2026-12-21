/** One question of the mock exam: part, prompt, clip, picture and the answer area of its type (web exam-take). */
import type { ComponentRef, Ref } from 'react';
import { Text, View } from 'react-native';

import { EXAM_FILL_BLANK_MAX_CODE_POINTS, EXAM_UNSUPPORTED_TYPE, examOptions, imageAlt, isSupportedType, questionKicker, questionPrompt, type ExamDraft, type FlatQuestion } from '../exam/exam-model';
import type { QuestionAudio } from '../exam/use-question-audio';
import { makeStyles } from '../theme/theme';
import { font, fontSize, hanText, space } from '../theme/tokens';
import { ExamClipStatus, ExamQuestionAudio } from './exam-question-audio';
import { ArrangeSentence, Choices, FillBlank } from './exercise-bodies';
import { ReadyQuestionImage } from './question-image';
import { useAnnounce } from './use-announce';

const HAN = /\p{Script=Han}/u;

export function ExamQuestionBody({
  entry,
  draft,
  locked,
  imageUri,
  audio = null,
  error = null,
  headingRef,
  onChange,
  onSubmit,
  onImageRetry,
}: {
  entry: FlatQuestion;
  draft: ExamDraft;
  /** The attempt takes no more answers. */
  locked: boolean;
  /** Signed uri of `questionImage(entry)` from the grants; no picture until there is one. */
  imageUri?: string;
  /** The clip of the question or of its group (Q123); null when it has none. */
  audio?: QuestionAudio | null;
  /** What `answerOf` refused, shown under the answer. */
  error?: string | null;
  /** The part line, focused when the question changes. */
  headingRef: Ref<ComponentRef<typeof Text>>;
  onChange: (draft: ExamDraft) => void;
  /** Return in the blank, with what the field holds. */
  onSubmit?: (draft: ExamDraft) => void;
  /** The picture failed: the screen reads fresh grants. */
  onImageRetry: () => void;
}) {
  const styles = useStyles();
  const { question } = entry;
  useAnnounce(error);
  const fill = question.type === 'fill_blank';
  return (
    <View style={styles.body}>
      <Text ref={headingRef} accessibilityRole="header" style={styles.kicker}>
        {questionKicker(entry)}
      </Text>
      <Text style={styles.prompt}>{questionPrompt(entry)}</Text>
      {audio ? <ExamClipStatus state={audio.state} /> : null}
      {/* The blank renders its own sentence. */}
      {!fill && question.content.trim() ? <Text style={HAN.test(question.content) ? styles.contentHan : styles.content}>{question.content}</Text> : null}
      {audio ? <ExamQuestionAudio clip={audio} locked={locked} /> : null}
      {imageUri ? <ReadyQuestionImage uri={imageUri} alt={imageAlt(entry)} onRetry={onImageRetry} /> : null}
      {!isSupportedType(question.type) ? (
        <Text style={styles.note}>{EXAM_UNSUPPORTED_TYPE}</Text>
      ) : fill ? (
        <FillBlank
          headingRef={null}
          prompt={question.content}
          value={draft.text}
          locked={locked}
          maxLength={EXAM_FILL_BLANK_MAX_CODE_POINTS}
          onChange={(text) => onChange({ ...draft, text })}
          onSubmit={(text) => onSubmit?.({ ...draft, text })}
        />
      ) : question.type === 'arrange_sentence' ? (
        <ArrangeSentence tokens={question.answers.tokens ?? []} placed={draft.order} locked={locked} result={null} onChange={(order) => onChange({ ...draft, order })} />
      ) : (
        <Choices
          options={examOptions(question)}
          chosen={question.type === 'mcq' ? draft.choice : draft.value === null ? null : String(draft.value)}
          result={null}
          locked={locked}
          onChoose={(id) => onChange(question.type === 'mcq' ? { ...draft, choice: id } : { ...draft, value: id === 'true' })}
        />
      )}
      {error ? (
        <Text accessible accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  body: { gap: space[3] },
  kicker: { fontFamily: font.sansBold, fontSize: fontSize.xs, color: semantic.textBrand },
  prompt: { fontFamily: font.sansSemiBold, fontSize: 19, lineHeight: 26, color: semantic.textStrong },
  content: { fontFamily: font.sans, fontSize: 14, lineHeight: 21, color: color.stone700 },
  contentHan: { ...hanText, fontSize: 22, lineHeight: 34, color: semantic.textStrong },
  note: { fontFamily: font.sans, fontSize: fontSize.sm, color: color.stone700 },
  error: { fontFamily: font.sans, fontSize: fontSize.sm, color: color.alertErrorText },
}));

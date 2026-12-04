/** The pending question of the placement test (mockup placement-test.html; behaviour of the web). */
import { useEffect, useState, type ComponentRef, type Ref } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { requestJson } from '../api/client';
import { parseMediaGrant } from '../api/lesson-content-contract';
import type { PlacementQuestion } from '../api/placement-contract';
import { AudioButton, useLessonAudio } from '../audio/lesson-audio';
import { useSession } from '../auth/session-context';
import { getApiBaseUrl } from '../config';
import { FILL_MAX_CODE_POINTS, placementOptions, placementPrompt, SKILL_LABELS, type PlacementDraft } from '../placement/placement-model';
import { color, font, fontSize, hanText, radius, semantic, space } from '../theme/tokens';
import { Button } from './button';
import { ArrangeSentence, FillBlank } from './exercise-bodies';
import { useAnnounce } from './use-announce';

const HAN = /\p{Script=Han}/u;
const IMAGE_FAILED = 'Không tải được hình của câu này.';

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
  onSubmit: () => void;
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
          const letter = String.fromCharCode(65 + index);
          // A picture question labels its options A–F: shown once, not "A A" (web option-label).
          const letterOnly = option.text.trim().toUpperCase() === letter;
          const selected = draft.choice === option.id;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityLabel={letterOnly ? letter : `${letter}. ${option.text}`}
              accessibilityState={{ checked: selected, disabled: locked }}
              disabled={locked}
              onPress={() => onChange({ ...draft, choice: option.id })}
              style={[styles.option, selected && styles.optionOn]}
            >
              <View style={styles.mark}>
                <Text style={styles.markText}>{letter}</Text>
              </View>
              {letterOnly ? null : <Text style={HAN.test(option.text) ? styles.optionHan : styles.optionText}>{option.text}</Text>}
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

/** A picture through a fresh media grant (A.11); a failure says so and offers another grant. */
function QuestionImage({ mediaId, alt }: { mediaId: number; alt: string }) {
  const session = useSession();
  const [picture, setPicture] = useState<{ uri: string } | 'loading' | 'failed'>('loading');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    requestJson(session, `/media/${mediaId}/access`, parseMediaGrant).then(
      (grant) => live && setPicture({ uri: new URL(getApiBaseUrl()).origin + grant.url }),
      () => live && setPicture('failed'),
    );
    return () => {
      live = false;
    };
  }, [mediaId, session, tries]);
  useAnnounce(picture === 'failed' ? IMAGE_FAILED : null);

  if (picture === 'failed') {
    return (
      <View style={styles.imageFailed}>
        <Text accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.imageFailedText}>
          {IMAGE_FAILED}
        </Text>
        <Button
          label="Tải lại hình"
          size="md"
          variant="outline"
          onPress={() => {
            setPicture('loading');
            setTries((count) => count + 1);
          }}
        />
      </View>
    );
  }
  if (picture === 'loading') {
    return (
      <View style={styles.image} accessibilityState={{ busy: true }}>
        <ActivityIndicator color={color.jade700} />
      </View>
    );
  }
  return <Image source={picture} accessible accessibilityLabel={alt} onError={() => setPicture('failed')} style={styles.image} resizeMode="contain" />;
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
  mark: { width: 36, height: 36, borderRadius: 18, backgroundColor: color.jade600, alignItems: 'center', justifyContent: 'center' },
  markText: { fontFamily: font.sansBold, fontSize: 16, color: '#ffffff' },
  optionHan: { ...hanText, flex: 1, fontSize: 22, color: color.navy900 },
  optionText: { flex: 1, fontFamily: font.sansMedium, fontSize: fontSize.md, color: color.navy900 },
  image: { width: '100%', height: 180, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  imageFailed: { gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: color.alertErrorBorder, backgroundColor: color.red100 },
  imageFailedText: { fontFamily: font.sans, fontSize: fontSize.sm, color: color.alertErrorText },
});

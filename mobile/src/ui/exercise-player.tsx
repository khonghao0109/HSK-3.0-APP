/**
 * The activity player (web learner-lesson/lesson-player, M7.7b Pha 2b): one question at a time,
 * checked by the backend. Choices and the last matching pair send at once (PO 20/11/2026);
 * fill_blank and arrange_sentence wait for "Xác nhận". Nothing is written before the learner answers.
 */
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Attempt } from '../api/attempt-contract';
import { askConsentIfRequired } from '../auth/app-session';
import { useLessonAudio } from '../audio/lesson-audio';
import { useSession } from '../auth/session-context';
import {
  addMove,
  buildAnswer,
  correctAnswerText,
  EMPTY_INPUT,
  matchingProgress,
  topicToClose,
  type PlayerAnswer,
  type PlayerExercise,
  type PlayerInput,
} from '../learn/exercise-model';
import { freshKey, LessonLockedError, startLesson, submitAttempt } from '../learn/lesson-progress';
import { color, font, fontSize, radius, semantic, space } from '../theme/tokens';
import { Button } from './button';
import { ArrangeSentence, Choices, FillBlank, ListeningAudio, Matching } from './exercise-bodies';
import { FlowHeader } from './flow-header';
import { Icon } from './icon';
import { StateBlock } from './screen-state';
import { useAnnounce } from './use-announce';

export const SUBMIT_FAILED = 'Không gửi được câu trả lời. Vui lòng thử lại.';
const SENTENCE_END = /[.。!?！？]$/u;
/** The spoken result: ". " between parts, only a space after one that already ends a sentence. */
const joinSpoken = (parts: (string | null)[]) =>
  parts.reduce<string>((all, part) => (!part ? all : !all ? part : `${all}${SENTENCE_END.test(all) ? ' ' : '. '}${part}`), '');

const TONE_INK = { right: color.jade600, wrong: color.red600, neutral: semantic.textStrong } as const;

type Sent = { answer: PlayerAnswer; key: string; durationSeconds: number };

export function ExercisePlayer({
  lessonId,
  exercises,
  startIndex,
  needsStart,
  onTopicDone,
  onFinished,
  onExit,
}: {
  lessonId: number;
  exercises: PlayerExercise[];
  startIndex: number;
  /** The lesson is not started yet: it is started with the first answer, not on opening (the web does),
   * so that opening a screen on mobile never records progress (F2 bug A). */
  needsStart: boolean;
  /** A topic's last question is behind the learner and all of its questions are answered. */
  onTopicDone?: (topicId: number) => void;
  /** Every question of the run has an attempt. */
  onFinished: () => void;
  onExit: () => void;
}) {
  const session = useSession();
  const { stop } = useLessonAudio();
  // Sound left over from the unit's cards or the question before must not play over a question.
  useEffect(() => stop(), [stop]);
  const [index, setIndex] = useState(startIndex);
  const [answered, setAnswered] = useState<ReadonlySet<number>>(() => new Set(exercises.filter((e) => e.answered).map((e) => e.id)));
  const started = useRef(!needsStart);
  const exercise = exercises[index];

  // Only a question the app cannot show leaves the run without an answer (Q48).
  if (!exercise) {
    return (
      <View style={styles.center}>
        <StateBlock icon="info" title="Bạn đã làm xong phần luyện tập" text="Một số câu chưa làm được trên ứng dụng.">
          <Button label="Về bài học" variant="outline" size="md" onPress={onExit} />
        </StateBlock>
      </View>
    );
  }

  const send = async (sent: Sent) => {
    if (!started.current) {
      await startLesson(session, lessonId);
      started.current = true;
    }
    const attempt = await submitAttempt(session, exercise.id, sent);
    setAnswered((ids) => new Set(ids).add(exercise.id));
    return attempt;
  };

  const next = () => {
    stop();
    const last = index + 1 >= exercises.length;
    const topicId = topicToClose(exercises, index, answered);
    if (topicId !== null && !last) onTopicDone?.(topicId);
    if (last && exercises.every((e) => answered.has(e.id))) onFinished();
    else setIndex(index + 1);
  };

  return (
    <Question
      key={exercise.id}
      moved={index > startIndex}
      exercise={exercise}
      index={index}
      total={exercises.length}
      send={send}
      onNext={next}
      onExit={onExit}
    />
  );
}

function Question({
  moved,
  exercise,
  index,
  total,
  send,
  onNext,
  onExit,
}: {
  /** Reached with "Tiếp tục": the button that had the screen reader's focus is gone. */
  moved: boolean;
  exercise: PlayerExercise;
  index: number;
  total: number;
  send: (sent: Sent) => Promise<Attempt>;
  onNext: () => void;
  onExit: () => void;
}) {
  const [input, setInput] = useState<PlayerInput>(EMPTY_INPUT);
  const [result, setResult] = useState<Attempt | null>(null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  // The ref also stops a second tap in the same tick, before `sending` renders.
  const busy = useRef(false);
  /** The answer in flight: sending it again reuses its key and duration, so the backend replays it. */
  const pending = useRef<(Sent & { serialized: string }) | null>(null);
  const shownAt = useRef(0);
  const heading = useRef<ComponentRef<typeof Text>>(null);
  const focusPrompt = useRef(moved);
  useEffect(() => {
    shownAt.current = Date.now();
    if (focusPrompt.current && heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
  }, []);
  const locked = sending || result !== null;
  const answer = buildAnswer(exercise, input);

  const submit = async (value: PlayerAnswer | null) => {
    if (!value || busy.current || result) return;
    busy.current = true;
    setSending(true);
    setFailed(false);
    const serialized = JSON.stringify(value);
    if (pending.current?.serialized !== serialized) {
      const seconds = Math.round((Date.now() - shownAt.current) / 1000);
      pending.current = { serialized, answer: value, key: freshKey(), durationSeconds: Math.min(86_400, Math.max(0, seconds)) };
    }
    try {
      setResult(await send(pending.current));
    } catch (error) {
      // Locked (Q18): the lesson screen says why.
      if (error instanceof LessonLockedError) return onExit();
      askConsentIfRequired(error);
      setFailed(true);
    }
    busy.current = false;
    setSending(false);
  };

  const choose = (optionId: string) => {
    if (locked || busy.current) return;
    const next = { ...input, optionId };
    setInput(next);
    void submit(buildAnswer(exercise, next));
  };

  const isChoice = exercise.kind === 'mcq' || exercise.kind === 'listening';
  const sendsItself = isChoice || exercise.kind === 'matching';
  const matching = exercise.kind === 'matching';
  const shown = index + 1;

  let feedback: { title: string; text: string | null; answer: string | null } | null = null;
  if (result?.isCorrect) {
    feedback = {
      title: 'Chính xác',
      text: matching ? `Bạn đã ghép đúng cả ${exercise.pairs.length} cặp.` : 'Câu của bạn hoàn toàn đúng.',
      answer: null,
    };
  } else if (result) {
    const text = result.correctAnswer ? correctAnswerText(exercise, result.correctAnswer) : null;
    feedback = {
      title: matching ? `Hoàn thành · Sai ${matchingProgress(input.moves).mistakes} lần` : 'Chưa đúng',
      text: result.explanation?.trim() || null,
      answer: text ? `${exercise.kind === 'arrange_sentence' ? 'Câu đúng' : 'Đáp án đúng'}: ${text}` : null,
    };
  }
  const spoken = feedback ? joinSpoken([feedback.title, feedback.text, feedback.answer]) : failed ? SUBMIT_FAILED : null;
  useAnnounce(spoken);

  const choiceResult =
    result && isChoice
      ? { correct: result.isCorrect, answerId: result.correctAnswer && 'optionId' in result.correctAnswer ? result.correctAnswer.optionId : null }
      : null;
  // Q-G9 miss, or matching finished with wrong moves (not a failure: the web's neutral card).
  const tone = result && !result.isCorrect ? (matching ? 'neutral' : 'wrong') : 'right';

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlowHeader
        title="Luyện tập"
        exitLabel="Thoát bài luyện tập"
        onExit={onExit}
        shown={shown}
        total={total}
        countLabel={`Câu ${shown} trên ${total}`}
        progressLabel="Tiến độ luyện tập"
        value={Math.round(((index + (result ? 1 : 0)) / total) * 100)}
      />
      <ScrollView contentContainerStyle={styles.main} keyboardShouldPersistTaps="handled">
        {exercise.kind === 'unsupported' ? (
          <Text ref={heading} accessibilityRole="header" style={styles.prompt}>
            Dạng bài này sắp ra mắt.
          </Text>
        ) : exercise.kind === 'fill_blank' ? (
          <FillBlank
            headingRef={heading}
            prompt={exercise.prompt}
            value={input.text}
            locked={locked}
            onChange={(text) => setInput({ ...input, text })}
            onSubmit={() => void submit(answer)}
          />
        ) : (
          <>
            <Text ref={heading} accessibilityRole="header" style={styles.prompt}>
              {exercise.prompt}
            </Text>
            {exercise.kind === 'listening' ? <ListeningAudio mediaId={exercise.mediaId} duration={exercise.duration} /> : null}
            {exercise.kind === 'mcq' || exercise.kind === 'listening' ? (
              <Choices options={exercise.options} chosen={input.optionId} result={choiceResult} locked={locked} onChoose={choose} />
            ) : null}
            {exercise.kind === 'arrange_sentence' ? (
              <ArrangeSentence
                tokens={exercise.tokens}
                placed={input.tokenIds}
                locked={locked}
                result={result ? { correct: result.isCorrect } : null}
                onChange={(tokenIds) => setInput({ ...input, tokenIds })}
              />
            ) : null}
            {exercise.kind === 'matching' ? (
              <Matching
                pairs={exercise.pairs}
                rightOrder={exercise.rightOrder}
                moves={input.moves}
                locked={locked}
                onMove={(move) => {
                  const next = { ...input, moves: addMove(input.moves, move, exercise.pairs.length) };
                  setInput(next);
                  void submit(buildAnswer(exercise, next));
                }}
              />
            ) : null}
          </>
        )}
      </ScrollView>
      <View style={styles.foot}>
        <View testID="feedback-live" accessibilityLiveRegion="polite">
          {feedback ? (
            <View testID="feedback-card" style={[styles.feedback, tone === 'wrong' && styles.feedbackWrong, tone === 'neutral' && styles.feedbackNeutral]}>
              <Icon name={tone === 'wrong' ? 'x' : tone === 'neutral' ? 'check' : 'check-circle'} size={28} color={TONE_INK[tone]} />
              <View style={styles.flex}>
                <Text style={[styles.feedbackTitle, tone === 'wrong' && styles.feedbackTitleWrong, tone === 'neutral' && styles.feedbackTitleNeutral]}>
                  {feedback.title}
                </Text>
                {feedback.text ? <Text style={styles.feedbackText}>{feedback.text}</Text> : null}
                {feedback.answer ? <Text style={styles.feedbackAnswer}>{feedback.answer}</Text> : null}
              </View>
            </View>
          ) : sending && isChoice ? (
            <Text style={styles.note}>Đang chấm…</Text>
          ) : failed ? (
            <Text style={styles.error}>{SUBMIT_FAILED}</Text>
          ) : null}
        </View>
        {result || exercise.kind === 'unsupported' ? (
          <Button label="Tiếp tục" size="md" onPress={onNext} />
        ) : !sendsItself ? (
          <Button
            label={sending ? 'Đang kiểm tra…' : 'Xác nhận'}
            size="md"
            disabled={!answer || sending}
            onPress={() => void submit(answer)}
          />
        ) : failed ? (
          <Button label="Thử lại" size="md" onPress={() => void submit(answer)} />
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', padding: space[5] },
  main: { padding: space[4], paddingBottom: space[6], gap: space[4] },
  prompt: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  foot: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[2] },
  feedback: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], borderWidth: 1, borderColor: '#e3ead8', borderRadius: radius.md, backgroundColor: '#f2f6ea' },
  feedbackWrong: { borderColor: '#f6c9c4', backgroundColor: color.red100 },
  feedbackNeutral: { borderColor: semantic.borderDefault, backgroundColor: color.paper },
  feedbackTitle: { fontFamily: font.sansBold, fontSize: fontSize.md, color: '#0f6b4c' },
  feedbackTitleWrong: { color: '#b3261e' },
  feedbackTitleNeutral: { color: semantic.textStrong },
  feedbackText: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textStrong },
  feedbackAnswer: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  note: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted, textAlign: 'center' },
  error: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.alertErrorText, textAlign: 'center' },
});

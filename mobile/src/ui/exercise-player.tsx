/**
 * The activity player (web learner-lesson/lesson-player, M7.7b Pha 2b): one question at a time,
 * checked by the backend. Choices and the last matching pair send at once (PO 20/11/2026);
 * fill_blank and arrange_sentence wait for "Xác nhận". Nothing is written before the learner answers.
 */
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useAiStatus } from '../ai/use-ai-status';
import type { Attempt } from '../api/attempt-contract';
import { askConsentIfRequired } from '../auth/app-session';
import { useLessonAudio } from '../audio/lesson-audio';
import { useSession } from '../auth/session-context';
import { EXAM_REVIEW } from '../exam/exam-review-model';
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
import { openAskAboutExercise } from '../learn/navigation';
import { useRefocus } from '../learn/use-refocus';
import { color, font, fontSize, radius, semantic, space } from '../theme/tokens';
import { Button } from './button';
import { ArrangeSentence, Choices, Dictation, FillBlank, ListeningAudio, Matching } from './exercise-bodies';
import { FeedbackCard } from './feedback-card';
import { FlowHeader } from './flow-header';
import { Icon } from './icon';
import { StateBlock } from './screen-state';
import { SPEAKING, SpeakingExercise, type SpeakingStatus } from './speaking-exercise';
import { focusForScreenReader } from './screen-reader-focus';

export const SUBMIT_FAILED = 'Không gửi được câu trả lời. Vui lòng thử lại.';
const SENTENCE_END = /[.。!?！？]$/u;
/** The spoken result: ". " between parts, only a space after one that already ends a sentence. */
const joinSpoken = (parts: (string | null)[]) =>
  parts.reduce<string>((all, part) => (!part ? all : !all ? part : `${all}${SENTENCE_END.test(all) ? ' ' : '. '}${part}`), '');


export type Sent = { answer: PlayerAnswer; key: string; durationSeconds: number };
/** Q455: said under a dictation answered with the right syllables in the wrong tones (still wrong). */
export const TONE_MISMATCH = 'Đúng âm, sai thanh.';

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
  // "Hỏi AI" exists only while the status says so (chat-spec §1.3); a read that fails or is slow changes nothing else here.
  const { ai, reload } = useAiStatus();
  // The chat was on top: access taken away meanwhile must not leave the button here.
  useRefocus(reload);
  const askAi = ai?.available === true;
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
      askAi={askAi}
      send={send}
      onNext={next}
      onExit={onExit}
    />
  );
}

/** One question of a run; the mistakes review (M3.6) reuses it with its own title, labels and note. */
export function Question({
  moved,
  exercise,
  index,
  askNumber,
  total,
  askAi,
  send,
  onNext,
  onExit,
  title = 'Luyện tập',
  exitLabel = 'Thoát bài luyện tập',
  progressLabel = 'Tiến độ luyện tập',
  wrongNote,
}: {
  /** Reached with "Tiếp tục": the button that had the screen reader's focus is gone. */
  moved: boolean;
  exercise: PlayerExercise;
  index: number;
  /** "Câu N" for Hỏi AI when it differs from the run position (mistakes review: the place in the lesson). */
  askNumber?: number;
  total: number;
  askAi: boolean;
  send: (sent: Sent) => Promise<Attempt>;
  onNext: () => void;
  onExit: () => void;
  title?: string;
  exitLabel?: string;
  progressLabel?: string;
  /** Shown under the verdict of a wrong answer. */
  wrongNote?: string;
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
    return focusPrompt.current ? focusForScreenReader(heading.current) : undefined;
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

  const setSpeaking = useCallback((speaking: SpeakingStatus) => setInput((now) => ({ ...now, speaking })), []);

  const isChoice = exercise.kind === 'mcq' || exercise.kind === 'listening';
  const sendsItself = isChoice || exercise.kind === 'matching';
  const matching = exercise.kind === 'matching';
  const speaking = exercise.kind === 'speaking';
  const shown = index + 1;

  let feedback: { title: string; text: string | null; answer: string | null } | null = null;
  if (result?.isCorrect === null) {
    // Q534: the approved line stays; an authored note comes after it.
    feedback = { title: SPEAKING.done, text: [SPEAKING.doneText, result.explanation?.trim()].filter(Boolean).join('\n'), answer: null };
  } else if (result?.isCorrect) {
    feedback = {
      title: 'Chính xác',
      text: matching ? `Bạn đã ghép đúng cả ${exercise.pairs.length} cặp.` : 'Câu của bạn hoàn toàn đúng.',
      answer: null,
    };
  } else if (result) {
    const text = result.correctAnswer ? correctAnswerText(exercise, result.correctAnswer) : null;
    feedback = {
      title: matching ? `Hoàn thành · Sai ${matchingProgress(input.moves).mistakes} lần` : 'Chưa đúng',
      text: [result.toneMismatch && exercise.kind === 'dictation' ? TONE_MISMATCH : null, result.explanation?.trim() || null].filter(Boolean).join('\n') || null,
      answer: text ? `${exercise.kind === 'arrange_sentence' ? 'Câu đúng' : 'Đáp án đúng'}: ${text}` : null,
    };
  }
  const missed = result?.isCorrect === false;
  const note = missed && wrongNote ? wrongNote : null;
  const spoken = feedback ? joinSpoken([feedback.title, feedback.text?.replace(/\n/gu, ' ') ?? null, feedback.answer, note]) : failed ? SUBMIT_FAILED : null;
  // The skip button is gone with the answer: the screen reader goes to what comes next, then hears the result.
  const onward = useRef<ComponentRef<typeof View>>(null);
  const spoke = speaking && result !== null;
  useEffect(() => (spoke ? focusForScreenReader(onward.current) : undefined), [spoke]);
  // Spoken on both platforms: TalkBack read nothing from a live region here (M-P6), so there is none.
  useEffect(() => {
    if (spoken) AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);

  const choiceResult =
    result && result.isCorrect !== null && isChoice
      ? { correct: result.isCorrect, answerId: result.correctAnswer && 'optionId' in result.correctAnswer ? result.correctAnswer.optionId : null }
      : null;
  // Q-G9 miss, or matching finished with wrong moves (not a failure: the web's neutral card).
  const tone = result?.isCorrect === null || (missed && matching) ? 'neutral' : missed ? 'wrong' : 'right';

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlowHeader
        title={title}
        exitLabel={exitLabel}
        onExit={onExit}
        shown={shown}
        total={total}
        countLabel={`Câu ${shown} trên ${total}`}
        progressLabel={progressLabel}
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
            onSubmit={(text) => void submit(buildAnswer(exercise, { ...input, text }))}
          />
        ) : (
          <>
            <Text ref={heading} accessibilityRole="header" style={styles.prompt}>
              {exercise.prompt}
            </Text>
            {exercise.kind === 'listening' ? <ListeningAudio mediaId={exercise.mediaId} duration={exercise.duration} /> : null}
            {exercise.kind === 'dictation' ? (
              <Dictation
                exercise={exercise}
                value={input.text}
                locked={locked}
                onChange={(text) => setInput({ ...input, text })}
                onSubmit={(text) => void submit(buildAnswer(exercise, { ...input, text }))}
              />
            ) : null}
            {exercise.kind === 'speaking' ? <SpeakingExercise exercise={exercise} locked={locked} onStatus={setSpeaking} /> : null}
            {exercise.kind === 'mcq' || exercise.kind === 'listening' ? (
              <Choices options={exercise.options} chosen={input.optionId} result={choiceResult} locked={locked} onChoose={choose} />
            ) : null}
            {exercise.kind === 'arrange_sentence' ? (
              <ArrangeSentence
                tokens={exercise.tokens}
                placed={input.tokenIds}
                locked={locked}
                result={result && result.isCorrect !== null ? { correct: result.isCorrect } : null}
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
        <View testID="feedback-live">
          {feedback ? (
            <FeedbackCard tone={tone} title={feedback.title} text={feedback.text} answer={feedback.answer} />
          ) : sending && isChoice ? (
            <Text style={styles.note}>Đang chấm…</Text>
          ) : failed ? (
            <Text style={styles.error}>{SUBMIT_FAILED}</Text>
          ) : null}
        </View>
        {note ? (
          <View style={styles.later}>
            <Icon name="lightbulb" size={18} color={color.jade800} />
            <Text style={styles.laterText}>{note}</Text>
          </View>
        ) : null}
        {/* Q388: under a wrong answer only. The chat opens on top of this run, which stays as it is underneath.
            Not for matching (PO 09/12/2026): finished with wrong moves is no miss, and the assistant is not told the moves. */}
        {askAi && missed && !matching && result.attemptId !== undefined ? (
          <Button
            label={EXAM_REVIEW.askAi}
            accessibilityLabel={`${EXAM_REVIEW.askAi} về Câu ${askNumber ?? shown}`}
            size="md"
            variant="outline"
            leading={<Icon name="sparkles" size={18} color={color.navy900} />}
            onPress={() => openAskAboutExercise(result.attemptId as number, askNumber ?? shown)}
          />
        ) : null}
        {result || exercise.kind === 'unsupported' ? (
          <Button ref={onward} label="Tiếp tục" size="md" onPress={onNext} />
        ) : speaking ? (
          input.speaking === 'blocked' ? null : (
            <Button label={sending ? SPEAKING.saving : 'Tiếp tục'} size="md" busy={sending} disabled={!answer} onPress={() => void submit(answer)} />
          )
        ) : !sendsItself ? (
          <Button
            label={sending ? 'Đang kiểm tra…' : 'Xác nhận'}
            size="md"
            busy={sending}
            disabled={!answer}
            onPress={() => void submit(answer)}
          />
        ) : failed ? (
          <Button label="Thử lại" size="md" onPress={() => void submit(answer)} />
        ) : null}
        {speaking && !result ? <Button label={SPEAKING.skip} size="md" variant="outline" disabled={sending} onPress={() => void submit({ done: true })} /> : null}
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
  later: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: color.jade50 },
  laterText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textStrong },
  note: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted, textAlign: 'center' },
  error: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.alertErrorText, textAlign: 'center' },
});

import { router, useLocalSearchParams } from 'expo-router';
import { useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from 'react-native';
import { PressScale } from '../../ui/press-scale';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CHAT, limitOf, timeOf } from '../../ai/ai-model';
import { useChat, type Bubble } from '../../ai/use-chat';
import type { AiChatContext, AiStatus } from '../../api/ai-contract';
import { resetTo } from '../../auth/reset-stack';
import { makeStyles, useTheme, type Theme } from '../../theme/theme';
import { fixedFill, font, fontSize, hanText, MIN_TOUCH, radius, space } from '../../theme/tokens';
import { AnswerExtras, AskingAbout, Starts } from '../../ui/assistant-extras';
import { AssistantGate, ToLocked } from '../../ui/assistant-gate';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { ScreenState } from '../../ui/screen-state';
import { NotFoundScreen } from '../../ui/system-screens';
import { useToast } from '../../ui/toast';
import { useAnnounce } from '../../ui/use-announce';

/** `/assistant/new` and `/assistant/<conversation id>`: mockup assistant.html, states of assistant-states.html. */
export default function AssistantChatScreen() {
  const { id, attemptId, questionKey, n, exerciseAttemptId } = useLocalSearchParams<{ id: string; attemptId?: string; questionKey?: string; n?: string; exerciseAttemptId?: string }>();
  const conversationId = id === 'new' ? null : ID.test(id) ? Number(id) : undefined;
  // "Hỏi AI" about one question (only for a new conversation): ids only, in the shapes the backend takes (chat-spec §6.1).
  const asked = conversationId === null && [attemptId, questionKey, n, exerciseAttemptId].some((value) => value !== undefined);
  const about = useMemo<About | null>(() => {
    if (!asked || !ID.test(n ?? '')) return null;
    const exam = attemptId !== undefined || questionKey !== undefined;
    // An exercise answered wrong: its attempt alone. With an exam question beside it, neither.
    if (exerciseAttemptId !== undefined) return !exam && ID.test(exerciseAttemptId) ? { text: CHAT.askingExercise(Number(n)), context: { type: 'exercise_attempt', attemptId: Number(exerciseAttemptId) } } : null;
    return ID.test(attemptId ?? '') && /^q[1-9]\d{0,8}$/.test(questionKey ?? '') ? { text: CHAT.asking(Number(n)), context: { type: 'exam_question', attemptId: Number(attemptId), questionKey: questionKey as string } } : null;
  }, [asked, attemptId, questionKey, n, exerciseAttemptId]);
  if (conversationId === undefined || (asked && !about)) return <NotFoundScreen />;
  return <AssistantGate locked={<ToLocked />}>{(status, recheck) => <Chat conversationId={conversationId} about={about} status={status} recheck={recheck} />}</AssistantGate>;
}

const ID = /^[1-9]\d{0,9}$/;
type About = { text: string; context: AiChatContext };

const toList = () => (router.canGoBack() ? router.back() : router.replace('/assistant'));

function Chat({ conversationId, about, status, recheck }: { conversationId: number | null; about: About | null; status: AiStatus; recheck: () => void }) {
  const styles = useStyles();
  const theme = useTheme();
  const { color, semantic } = theme;
  const [text, setText] = useState('');
  const { show, toast } = useToast({ tabbed: false });
  const chat = useChat(conversationId, status, { leave: () => resetTo('/home'), missing: () => router.dismissTo({ pathname: '/assistant', params: { gone: '1' } }), restore: setText }, about?.context);
  const log = useRef<ComponentRef<typeof ScrollView>>(null);
  // The last change of the log was at its top (older messages, or their control): set and cleared by the two effects below.
  const topChanged = useRef(false);
  // The home indicator's strip belongs to the input row and to the log's last line, not to the keyboard gap.
  const { bottom } = useSafeAreaInsets();

  // Opened by "Hỏi AI": the question is underneath, unless a link opened this screen on its own (then `toList` leads to the list).
  const toQuestion = about !== null && router.canGoBack();
  const limit = limitOf(status);
  const resetsAt = chat.quota.resetsAt ?? status.resetsAt;
  const exhausted = chat.quota.remaining === 0;
  // The status carries it only while the pause lasts (chat-spec §5).
  const pausedUntil = status.pausedUntil ?? null;
  const off = chat.notice?.kind === 'off';
  // Nothing can be asked: no start is offered either.
  const blocked = off || exhausted || pausedUntil !== null;
  // Everything that can change the end of the log: its last bubble as it grows and gains what hangs under it, and what is said below it.
  const last = chat.bubbles.at(-1);
  const end = [chat.history, last?.key, last?.text.length, last?.typing, last?.incomplete, last?.messageId, last?.sources?.length, last?.actions?.length, chat.notice?.text, exhausted, pausedUntil].join('|');
  const top = `${chat.older}|${chat.bubbles[0]?.key}`;
  // Kept by effects, not read when the size changes: a change that does not resize the log (a sentence of the same
  // height) must not be mistaken for the next one that does. In this order: when both ends change at once (the
  // first page arriving, the first question), the end wins.
  // Layout effects: in place before the native view can report the new size of this commit.
  useLayoutEffect(() => {
    topChanged.current = true;
  }, [top]);
  useLayoutEffect(() => {
    topChanged.current = false;
  }, [end]);
  const latest = chat.bubbles.findLast((bubble) => bubble.fresh);
  // Q406: one rating block, under the last answer of the conversation.
  const newest = chat.bubbles.findLast((bubble) => bubble.role === 'model');
  // The answer with every note the learner can see on it, read out once it is finished.
  useAnnounce(latest ? [latest.outOfCurriculum ? CHAT.outOfCurriculum : '', latest.text, latest.incomplete ? CHAT.incomplete : ''].filter(Boolean).join(' ') : null);

  const submit = () => {
    // A second tap of a double tap finds the input emptied by the first: not an empty question.
    if (chat.busy) return;
    if (text.trim() === '') return show(CHAT.empty);
    if (chat.send(text)) setText('');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.bar}>
        <PressScale accessibilityRole="button" accessibilityLabel={toQuestion ? CHAT.backToQuestion : CHAT.back} onPress={toList} style={styles.barBtn}>
          <Icon name="arrow-left" size={22} strokeWidth={2} color={semantic.textStrong} />
        </PressScale>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1} maxFontSizeMultiplier={2}>
          {CHAT.title}
        </Text>
        <PressScale accessibilityRole="button" accessibilityLabel={CHAT.about} onPress={() => show(CHAT.aboutText)} style={styles.barBtn}>
          <Icon name="sparkles" size={26} color={violet(theme).spark} />
        </PressScale>
      </View>
      <KeyboardAvoidingView style={styles.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={-bottom}>
        <ScrollView
          ref={log}
          accessibilityLabel={CHAT.log}
          style={styles.log}
          contentContainerStyle={styles.logContent}
          keyboardShouldPersistTaps="handled"
          // Older messages come in above what is being read: the first message that was on screen stays where it is.
          maintainVisibleContentPosition={{ minIndexForVisible: 1 }}
          onContentSizeChange={() => {
            // The log follows what grows at its end; what came in at its top leaves it where the learner is reading.
            if (!topChanged.current) log.current?.scrollToEnd({ animated: true });
          }}
        >
          {chat.history === 'ready' ? null : <ScreenState compact status={chat.history} onRetry={chat.reload} />}
          {chat.history === 'ready' && chat.older ? <Older state={chat.older} onRead={() => void chat.readOlder()} /> : null}
          {about ? <AskingAbout text={about.text} fresh={chat.bubbles.length === 0 && !blocked} onAsk={(question) => void chat.send(question)} /> : null}
          {conversationId === null && !about && chat.bubbles.length === 0 && !blocked ? (
            <Starts tutor={status.tutorEnabled === true} onCoach={() => void chat.send(CHAT.coachMessage, { type: 'coach_review' })} onRoleplay={(scenario) => void chat.send(scenario, { type: 'roleplay', scenario })} />
          ) : null}
          {chat.bubbles.map((bubble) => (bubble.role === 'user' ? <Question key={bubble.key} bubble={bubble} /> : <Answer key={bubble.key} bubble={bubble} latest={bubble === latest} newest={bubble === newest} onRate={chat.rate} onSaid={show} />))}

          {chat.notice && !off ? (
            <Notice text={chat.notice.text}>
              {chat.notice.kind === 'retry' ? <Button label={CHAT.retry} size="md" variant="outline" onPress={chat.retry} /> : null}
              {chat.notice.kind === 'tutor' ? <Button label={CHAT.openProfile} size="md" variant="outline" onPress={() => router.navigate('/profile')} /> : null}
            </Notice>
          ) : null}
          {off ? (
            <Halt title={CHAT.offTitle} text={CHAT.off}>
              <Button label={CHAT.retry} size="md" variant="outline" onPress={chat.retry} />
              <Button label={CHAT.home} size="md" onPress={() => router.replace('/home')} />
            </Halt>
          ) : exhausted ? (
            <Halt title={CHAT.quotaTitle} text={resetsAt ? CHAT.quota(limit, resetsAt) : CHAT.quotaTitle}>
              <Button label={toQuestion ? CHAT.backToQuestion : CHAT.toList} size="md" onPress={toList} />
            </Halt>
          ) : pausedUntil ? (
            <Notice text={CHAT.paused(pausedUntil)}>
              <Button label={CHAT.retry} size="md" variant="outline" onPress={recheck} />
            </Notice>
          ) : null}
        </ScrollView>

        {off || exhausted || pausedUntil ? (
          <View style={{ height: bottom }} />
        ) : (
          <View style={[styles.compose, { paddingBottom: bottom }]}>
            {chat.quota.remaining !== null && resetsAt ? <Text style={styles.turns}>{CHAT.turns(chat.quota.remaining, limit, resetsAt)}</Text> : null}
            <View style={styles.composeRow}>
              <TextInput
                accessibilityLabel={CHAT.input}
                placeholder={CHAT.placeholder}
                placeholderTextColor={semantic.textPlaceholder}
                style={styles.input}
                value={text}
                onChangeText={setText}
                maxLength={1000}
                multiline
                // At the largest text sizes the box (three lines at most) would cut its own hint; up to 200% it scales with the rest (the rule), beyond that it stays at 2×.
                maxFontSizeMultiplier={2}
                submitBehavior="submit"
                onSubmitEditing={submit}
                returnKeyType="send"
              />
              {/* Busy, not `disabled`: it keeps the screen reader's focus; the hook lets one request through. */}
              <PressScale accessibilityRole="button" accessibilityLabel={CHAT.send} accessibilityState={{ busy: chat.busy }} onPress={submit} style={[styles.send, chat.busy && styles.waiting]}>
                <Icon name="send-fill" size={20} color={color.paper} />
              </PressScale>
            </View>
            <Text style={styles.note}>{CHAT.note}</Text>
          </View>
        )}
      </KeyboardAvoidingView>
      {toast}
    </SafeAreaView>
  );
}

function Question({ bubble }: { bubble: Bubble }) {
  const styles = useStyles();
  return (
    <View style={styles.question}>
      <Text style={styles.questionText}>{bubble.text}</Text>
      <Text style={styles.questionTime}>{timeOf(bubble.at)}</Text>
    </View>
  );
}

const Avatar = () => {
  const styles = useStyles();
  return <Image source={require('../../../assets/assistant-avatar.png')} style={styles.avatar} accessibilityIgnoresInvertColors />;
};

type Extras = Pick<Parameters<typeof AnswerExtras>[0], 'onRate' | 'onSaid'>;

function Answer({ bubble, latest, newest, onRate, onSaid }: { bubble: Bubble; latest: boolean; newest: boolean } & Extras) {
  const styles = useStyles();
  return (
    <View style={styles.answer}>
      <Avatar />
      <View style={styles.answerColumn}>
        {bubble.typing ? (
          // Keyed: Android kept the "đang trả lời" label on the reused view when the answer took its place (emulator, 07/12).
          <View key="typing" accessible accessibilityRole="progressbar" accessibilityLabel={CHAT.typing} style={[styles.card, styles.typing]}>
            {[0, 1, 2].map((dot) => (
              <View key={dot} style={styles.dot} />
            ))}
          </View>
        ) : (
          // Read out by `useAnnounce` in the screen, notes included.
          <View key="answer" testID={latest ? 'assistant-answer-latest' : undefined} style={styles.card}>
            {bubble.outOfCurriculum ? <Text style={styles.tag}>{CHAT.outOfCurriculum}</Text> : null}
            <Text style={styles.answerText}>{bubble.text}</Text>
            {bubble.incomplete ? <Text style={styles.incomplete}>{CHAT.incomplete}</Text> : null}
          </View>
        )}
        <AnswerExtras bubble={bubble} newest={newest} onRate={onRate} onSaid={onSaid} />
      </View>
    </View>
  );
}

/**
 * At the top of a reopened conversation that has more messages than the page shown (Pha D). One control for the three
 * states, of one height: it keeps the screen reader's focus, and nothing is added above the message being read.
 */
function Older({ state, onRead }: { state: 'idle' | 'loading' | 'failed'; onRead: () => void }) {
  const styles = useStyles();
  // Said on both platforms; the control keeps the focus, so its new name is there to re-read.
  useAnnounce(state === 'failed' ? CHAT.olderFailed : null);
  const label = state === 'loading' ? CHAT.olderLoading : state === 'failed' ? `${CHAT.olderFailed} ${CHAT.retry}` : CHAT.older;
  return (
    <PressScale testID="assistant-older" accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy: state === 'loading' }} onPress={state === 'loading' ? undefined : onRead} style={styles.older}>
      <Text style={[styles.olderText, state === 'loading' && styles.olderWaiting]}>{label}</Text>
    </PressScale>
  );
}

/** One sentence about a message that did not go through, with what the learner can do about it. */
function Notice({ text, children }: { text: string; children?: ReactNode }) {
  const styles = useStyles();
  useAnnounce(text);
  return (
    <View style={styles.notice}>
      <View accessible accessibilityRole="alert" style={styles.warn}>
        <Text style={styles.warnText}>{text}</Text>
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

/** `.uxa-state` of assistant-states.html: the assistant cannot be asked for now. */
function Halt({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  const styles = useStyles();
  useAnnounce(`${title}. ${text}`);
  return (
    <View style={styles.notice}>
      <View style={styles.answer}>
        <Avatar />
        <View accessible accessibilityRole="alert" style={[styles.warn, styles.answerColumn]}>
          <Text style={styles.warnTitle}>{title}</Text>
          <Text style={styles.warnText}>{text}</Text>
        </View>
      </View>
      <View style={styles.actions}>{children}</View>
      <Text style={styles.fine}>{CHAT.fine}</Text>
    </View>
  );
}

// `--m05-*` of docs/ui_reference/mobile/css/m05.css.
const violet = ({ color, semantic }: Theme) => ({ bubble: fixedFill.question, strong: fixedFill.question, soft: color.violet100, spark: color.violet300, line: semantic.borderDefault });

// The question bubble and send button keep their violet in both themes: their white words need it.
const useStyles = makeStyles((theme) => {
  const { color, semantic } = theme;
  const VIOLET = violet(theme);
  return {
  safe: { flex: 1, backgroundColor: semantic.surfaceHeader },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 2, backgroundColor: semantic.surfaceHeader },
  barBtn: { width: 52, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.sansBold, fontSize: 17, color: semantic.textStrong },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  log: { flex: 1 },
  logContent: { flexGrow: 1, padding: space[3], gap: space[3] },
  // `.as-user`: the learner's bubble, right, at most 82% wide.
  question: { alignSelf: 'flex-end', maxWidth: '82%', paddingTop: 10, paddingBottom: 6, paddingHorizontal: 15, borderRadius: 13, backgroundColor: VIOLET.bubble },
  questionText: { ...hanText, fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: color.paper },
  questionTime: { alignSelf: 'flex-end', fontFamily: font.sans, fontSize: 11, lineHeight: 14, color: color.paper },
  // `.as-bot`: avatar, then the card and what belongs to it.
  answer: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  avatar: { width: 42, height: 42, borderRadius: 21 },
  answerColumn: { flex: 1, gap: space[2] },
  card: { alignSelf: 'flex-start', maxWidth: '100%', paddingVertical: 9, paddingHorizontal: 15, borderRadius: radius.md, borderWidth: 1, borderColor: VIOLET.line, backgroundColor: semantic.surfaceCard, gap: 4 },
  answerText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  tag: { alignSelf: 'flex-start', paddingVertical: 2, paddingHorizontal: space[2], borderRadius: radius.sm, overflow: 'hidden', backgroundColor: color.amber100, fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: color.amberText },
  incomplete: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 18, color: semantic.textMuted },
  typing: { flexDirection: 'row', gap: 5, paddingVertical: 15 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.stone500 },
  older: { alignSelf: 'center', minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space[4], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  olderText: { textAlign: 'center', fontFamily: font.sansSemiBold, fontSize: fontSize.sm, lineHeight: 20, color: semantic.textStrong },
  olderWaiting: { fontFamily: font.sans, color: semantic.textMuted },
  notice: { gap: space[3] },
  // `.uxa-bubble--warn`.
  warn: { paddingVertical: space[3], paddingHorizontal: space[4], borderRadius: radius.md, borderWidth: 1, borderColor: color.amberLine, backgroundColor: color.amber100, gap: 2 },
  warnTitle: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  warnText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: color.amberText },
  // Wraps under large text: each button keeps its full label.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  fine: { fontFamily: font.sans, fontSize: fontSize.xs, lineHeight: 18, color: semantic.textMuted },
  compose: { paddingTop: space[2], paddingHorizontal: space[4], gap: 6, backgroundColor: semantic.surfaceCanvas },
  turns: { fontFamily: font.sans, fontSize: fontSize.xs, lineHeight: 16, color: semantic.textMuted },
  composeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2] },
  // Grows with the text up to a few lines; the mockup's 34.5px row is under the 44px touch minimum.
  input: { flex: 1, minHeight: MIN_TOUCH, maxHeight: 120, paddingVertical: 10, paddingHorizontal: space[3], borderRadius: 9, borderWidth: 1, borderColor: semantic.borderControl, backgroundColor: semantic.surfaceCard, fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textStrong },
  send: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: VIOLET.strong },
  waiting: { opacity: 0.5 },
  note: { paddingBottom: space[2], textAlign: 'center', fontFamily: font.sans, fontSize: 11, color: semantic.textMuted },
  };
});

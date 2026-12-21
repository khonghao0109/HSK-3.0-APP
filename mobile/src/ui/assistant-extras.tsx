/** What the chat gained in M7.4d3 Pha B: the starts of a new conversation, and what hangs under an answer (sources, next steps, rating). */
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { PressScale } from './press-scale';

import { CHAT, type NamedSource } from '../ai/ai-model';
import type { Bubble } from '../ai/use-chat';
import type { AiFeedbackBody, AiFeedbackRating } from '../api/ai-contract';
import { openLesson, openWord } from '../learn/navigation';
import { makeStyles, useTheme, type Theme } from '../theme/theme';
import { font, fontSize, hanText, MIN_TOUCH, radius, space } from '../theme/tokens';
import { ErrorAlert } from './alert';
import { Button } from './button';
import { Icon, type IconName } from './icon';
import { Dialog } from './dialog';

/** "Hỏi AI" about one question (mock exam, exercise): which one, and two questions ready to send. */
export function AskingAbout({ text, fresh, onAsk }: { text: string; fresh: boolean; onAsk: (text: string) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.block}>
      <Text style={styles.asking}>{text}</Text>
      {fresh ? (
        <View style={styles.row}>
          {CHAT.suggestions.map((text) => (
            <Button key={text} label={text} size="md" variant="outline" onPress={() => onAsk(text)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Start({ icon, title, hint, onPress }: { icon: IconName; title: string; hint: string; onPress: () => void }) {
  const styles = useStyles();
  const { color } = useTheme();
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={`${title}. ${hint}`} onPress={onPress} style={styles.start}>
      <Icon name={icon} size={22} color={color.violet600} />
      <View style={styles.startText}>
        <Text style={styles.startTitle}>{title}</Text>
        <Text style={styles.startHint}>{hint}</Text>
      </View>
    </PressScale>
  );
}

/** A new conversation before its first message: the tutor's review (only while the tutor is on) and roleplay. */
export function Starts({ tutor, onCoach, onRoleplay }: { tutor: boolean; onCoach: () => void; onRoleplay: (scenario: string) => void }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const [asking, setAsking] = useState(false);
  const [scenario, setScenario] = useState('');
  const [empty, setEmpty] = useState(false);
  if (!asking) {
    return (
      <View style={styles.block}>
        {tutor ? <Start icon="sparkles" title={CHAT.coach} hint={CHAT.coachHint} onPress={onCoach} /> : null}
        <Start icon="message-circle" title={CHAT.roleplay} hint={CHAT.roleplayHint} onPress={() => setAsking(true)} />
      </View>
    );
  }
  const begin = () => {
    const text = scenario.trim();
    if (text === '') return setEmpty(true);
    onRoleplay(text);
  };
  return (
    <View style={styles.block}>
      <Text style={styles.label}>{CHAT.scenario}</Text>
      {/* Q397: at most 200 characters; the backend stores it with the conversation. */}
      <TextInput accessibilityLabel={CHAT.scenario} placeholder={CHAT.scenarioExample} placeholderTextColor={semantic.textPlaceholder} style={styles.input} value={scenario} onChangeText={(text) => (setScenario(text), setEmpty(false))} maxLength={200} multiline />
      <ErrorAlert message={empty ? CHAT.scenarioEmpty : null} />
      <View style={styles.row}>
        <Button label={CHAT.cancel} size="md" variant="outline" onPress={() => (setAsking(false), setScenario(''), setEmpty(false))} />
        <Button label={CHAT.start} size="md" onPress={begin} />
      </View>
    </View>
  );
}

const SOURCE_ICON: Record<NamedSource['type'], IconName> = { word: 'book-open', grammar: 'file-text', topic: 'file-text', lesson: 'file-text' };
/** chat-spec §3.2: a word and a lesson have a screen; a grammar point has none, so it is its label only. */
function openSource(source: NamedSource): (() => void) | null {
  if (source.type === 'word' && source.wordId) return () => openWord(source.wordId as number);
  // A topic's label is not its lesson's title: the lesson screen shows its own while it loads.
  if ((source.type === 'lesson' || source.type === 'topic') && source.lessonId) return () => openLesson({ id: source.lessonId as number, ...(source.type === 'lesson' ? { title: source.label } : {}) }, '');
  return null;
}

const ratings = ({ color, semantic }: Theme): { rating: AiFeedbackRating; icon: IconName; tint: string }[] => [
  { rating: 'helpful', icon: 'thumbs-up-fill', tint: semantic.textBrand },
  { rating: 'unclear', icon: 'thumbs-down', tint: semantic.textStrong },
  { rating: 'report', icon: 'flag', tint: color.cinnabar600 },
];

/** Under a finished answer: "Nguồn bài học", the next steps of a coach answer, and "Bạn thấy câu trả lời thế nào?" (assistant.html). */
export function AnswerExtras({ bubble, newest, onRate, onSaid }: { bubble: Bubble; /** The last answer of the conversation: the only one that can be rated (Q406). */ newest: boolean; onRate: (messageId: number, body: AiFeedbackBody) => Promise<'saved' | 'failed' | 'busy'>; onSaid: (text: string) => void }) {
  const styles = useStyles();
  const theme = useTheme();
  const { color, semantic } = theme;
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState<string>(CHAT.reportReasons[0]);
  const [note, setNote] = useState('');
  const messageId = bubble.messageId;
  // Not while it is written, and not for one that broke off: there is no whole answer to rate.
  const rateable = newest && messageId !== undefined && !bubble.typing && !bubble.incomplete && bubble.rating !== undefined;

  const send = async (body: AiFeedbackBody) => {
    if (messageId === undefined) return 'failed';
    const outcome = await onRate(messageId, body);
    if (outcome === 'saved') onSaid(body.rating === 'report' ? CHAT.reported : CHAT.thanks);
    // `busy` with another rating than the one on its way: it was not taken, so say so. The same one twice is a double tap.
    else if (outcome === 'failed' || body.rating !== bubble.rating) onSaid(CHAT.feedbackFailed);
    return outcome;
  };
  const report = () => {
    setReporting(false);
    const text = note.trim();
    // The note is kept until the report is in: a failed one is sent again without typing it twice.
    void send({ rating: 'report', reason, ...(text ? { note: text } : {}) }).then((outcome) => {
      if (outcome === 'saved') setNote('');
    });
  };

  return (
    <>
      {bubble.sources?.length ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.cardTitle}>
            {CHAT.sources}
          </Text>
          <View style={[styles.row, styles.centred]}>
            {bubble.sources.map((source, index) => {
              const open = openSource(source);
              const inside = (
                <>
                  <Icon name={SOURCE_ICON[source.type]} size={15} color={color.violet600} />
                  <Text style={styles.chipText}>{source.label}</Text>
                  {open ? <Icon name="chevron-right" size={13} color={semantic.textStrong} /> : null}
                </>
              );
              return open ? (
                <PressScale key={index} accessibilityRole="button" accessibilityLabel={source.label} onPress={open} style={[styles.chip, styles.chipPress]}>
                  {inside}
                </PressScale>
              ) : (
                <View key={index} style={styles.chip}>
                  {inside}
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
      {bubble.actions?.length ? (
        <View style={styles.row}>
          {bubble.actions.map((action, index) => (
            // `review` is the only target the contract lets through (chat-spec §7).
            <Button key={index} label={action.label} size="md" trailing="arrow-right" onPress={() => router.navigate('/review')} />
          ))}
        </View>
      ) : null}
      {rateable ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.cardTitle}>
            {CHAT.feedback}
          </Text>
          <View style={styles.row}>
            {ratings(theme).map(({ rating, icon, tint }) => {
              const chosen = bubble.rating === rating;
              return (
                <PressScale
                  key={rating}
                  accessibilityRole="button"
                  accessibilityLabel={CHAT.ratings[rating]}
                  accessibilityState={{ selected: chosen }}
                  onPress={() => (rating === 'report' ? setReporting(true) : void send({ rating }))}
                  style={[styles.rate, chosen && styles.rateChosen]}
                >
                  <Icon name={icon} size={16} color={tint} />
                  <Text style={styles.rateText}>{CHAT.ratings[rating]}</Text>
                </PressScale>
              );
            })}
          </View>
        </View>
      ) : null}
      <Dialog open={reporting} testID="assistant-report-dialog" title={CHAT.reportTitle} onClose={() => setReporting(false)}>
        <Text style={styles.label}>{CHAT.reportReason}</Text>
        <View accessibilityRole="radiogroup" style={styles.reasons}>
          {CHAT.reportReasons.map((text) => (
            <PressScale key={text} accessibilityRole="radio" accessibilityLabel={text} accessibilityState={{ checked: reason === text }} onPress={() => setReason(text)} style={styles.reason}>
              <View style={[styles.radio, reason === text && styles.radioOn]} />
              <Text style={styles.reasonText}>{text}</Text>
            </PressScale>
          ))}
        </View>
        <Text style={styles.label}>{CHAT.reportNote}</Text>
        <TextInput accessibilityLabel={CHAT.reportNote} placeholder={CHAT.reportNoteExample} placeholderTextColor={semantic.textPlaceholder} style={styles.input} value={note} onChangeText={setNote} maxLength={500} multiline />
        <View style={[styles.row, styles.end]}>
          <Button label={CHAT.cancel} size="md" variant="outline" onPress={() => setReporting(false)} />
          <Button label={CHAT.reportSend} size="md" onPress={report} />
        </View>
      </Dialog>
    </>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  block: { gap: space[2] },
  asking: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  // Wraps under large text: each button keeps its full label.
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  // A label-only source keeps its own height beside one that is a 44-point target.
  centred: { alignItems: 'center' },
  end: { justifyContent: 'flex-end', marginTop: space[2] },
  start: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 64, paddingVertical: space[3], paddingHorizontal: space[4], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  startText: { flex: 1, gap: 2 },
  startTitle: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  startHint: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 18, color: semantic.textMuted },
  label: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  input: { minHeight: MIN_TOUCH * 1.5, paddingVertical: 10, paddingHorizontal: space[3], borderRadius: 9, borderWidth: 1, borderColor: semantic.borderControl, backgroundColor: semantic.surfaceCard, fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textStrong, textAlignVertical: 'top' },
  // `.as-src`, `.as-fb` of m05.css.
  card: { alignSelf: 'stretch', gap: 6, paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  cardTitle: { fontFamily: font.sansSemiBold, fontSize: fontSize.xs, lineHeight: 18, color: semantic.textStrong },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30, paddingVertical: 5, paddingHorizontal: 9, borderRadius: radius.sm, backgroundColor: color.violet100 },
  // A source that opens a screen is a full touch target of its own; a hit slop cannot reach past the row.
  chipPress: { minHeight: MIN_TOUCH },
  chipText: { ...hanText, flexShrink: 1, fontFamily: font.sansMedium, fontSize: fontSize.xs, color: semantic.textStrong },
  rate: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: MIN_TOUCH, paddingHorizontal: space[3], borderRadius: radius.sm, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  rateChosen: { borderColor: color.violet600, backgroundColor: color.violet100 },
  rateText: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textStrong },
  reasons: { gap: 2 },
  reason: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: semantic.borderControl },
  radioOn: { borderColor: color.violet600, borderWidth: 6 },
  reasonText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textBody },
}));

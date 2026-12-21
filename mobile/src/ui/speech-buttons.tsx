/** "Nghe câu" / "Nghe chậm" (vu-example) and the big speaker of "Nghe và sắp xếp" (vu-listen-arrange). */
import { Pressable, Text, View } from 'react-native';

import { SPEECH_RATE, SPEECH_RATE_SLOW } from '../audio/chinese-voice';
import { useLessonAudio } from '../audio/lesson-audio';
import { makeStyles, useTheme } from '../theme/theme';
import { color as light, font, fontSize, MIN_TOUCH, radius, space } from '../theme/tokens';
import { Icon } from './icon';
import { useAnnounce } from './use-announce';

export const NO_VOICE =
  'Máy chưa có giọng đọc tiếng Trung nên không nghe được bằng giọng máy. Hãy cài giọng tiếng Trung trong phần Chuyển văn bản thành giọng nói của Cài đặt rồi mở lại bài.';
export const SPEECH_FAILED = 'Không đọc được bằng giọng máy. Thử lại sau.';

/** What the phone's voice cannot do, in words; nothing while all is well. */
export function SpeechNote({ missing }: { missing: boolean }) {
  const styles = useStyles();
  const { speechFailed } = useLessonAudio();
  const text = missing ? NO_VOICE : speechFailed ? SPEECH_FAILED : null;
  useAnnounce(text);
  return text ? (
    <Text style={styles.note}>
      {text}
    </Text>
  ) : null;
}

/** Nothing without a Chinese voice (web). */
export function SayRow({ sentence }: { sentence: string }) {
  const styles = useStyles();
  const { voice, speak } = useLessonAudio();
  const { color, semantic } = useTheme();
  if (voice !== 'ready') return null;
  const say = (label: string, rate: number, slow: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => speak(sentence, rate)} style={({ pressed }) => [styles.pill, slow && styles.slow, pressed && styles.pressed]}>
      <Icon name="volume" size={18} color={slow ? semantic.textBody : color.blue600} />
      <Text style={[styles.pillText, slow && styles.slowText]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {say('Nghe câu', SPEECH_RATE, false)}
      {say('Nghe chậm', SPEECH_RATE_SLOW, true)}
    </View>
  );
}

export function ListenPad({ sentence }: { sentence: string }) {
  const styles = useStyles();
  const { speak } = useLessonAudio();
  const { color } = useTheme();
  return (
    <View style={styles.pad}>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" accessibilityLabel="Nghe câu" onPress={() => speak(sentence, SPEECH_RATE)} style={({ pressed }) => [styles.big, pressed && styles.pressed]}>
          <Icon name="volume" size={36} color={color.paper} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Nghe chậm" onPress={() => speak(sentence, SPEECH_RATE_SLOW)} style={({ pressed }) => [styles.pill, styles.slow, pressed && styles.pressed]}>
          <Text style={[styles.pillText, styles.slowText]}>Nghe chậm</Text>
        </Pressable>
      </View>
      <SpeechNote missing={false} />
    </View>
  );
}

// A solid blue sound button with a white icon in both themes (the dark blue600 is too light for white).
const fixedBlue = light.blue600;

const useStyles = makeStyles(({ color, semantic }) => ({
  pad: { gap: space[2] },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: space[3] },
  pill: { minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], paddingHorizontal: space[5], borderWidth: 1, borderColor: color.blue600, borderRadius: radius.pill, backgroundColor: color.blue100 },
  slow: { borderColor: semantic.borderStrong, backgroundColor: semantic.surfaceCard },
  pillText: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: color.blue600 },
  slowText: { color: semantic.textBody },
  big: { width: 88, height: 88, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: fixedBlue },
  pressed: { transform: [{ translateY: 1 }] },
  note: { fontFamily: font.sansMedium, fontSize: fontSize.sm, textAlign: 'center', color: semantic.textBody },
}));

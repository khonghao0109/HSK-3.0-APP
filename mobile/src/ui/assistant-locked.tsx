import { router } from 'expo-router';
import { Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CHAT, LIST, LOCKED } from '../ai/ai-model';
import { makeStyles, useTheme } from '../theme/theme';
import { fixedFill, font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, space } from '../theme/tokens';
import { Icon } from './icon';
import { PressScale } from './press-scale';
import { useAnnounce } from './use-announce';

/**
 * `/assistant` for an account the chat is not open to (Q560): what the assistant is, its chat dimmed and
 * closed, and why. Reads nothing and sends nothing; the access is still only granted by an admin (Q393).
 */
export function AssistantLocked() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const { bottom } = useSafeAreaInsets();
  useAnnounce(LOCKED.notice);
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.bar}>
        <PressScale accessibilityRole="button" accessibilityLabel={LIST.back} onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} style={styles.barBtn}>
          <Icon name="arrow-left" size={22} strokeWidth={2} color={semantic.textStrong} />
        </PressScale>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1} maxFontSizeMultiplier={2}>
          {LIST.title}
        </Text>
        <View style={styles.barBtn} />
      </View>
      <View style={[styles.body, { paddingBottom: space[4] + bottom }]}>
        <View style={styles.content}>
          <Text style={styles.badge}>{LOCKED.badge}</Text>
          <Text style={styles.about}>{CHAT.aboutText}</Text>
          <View testID="assistant-locked-chat" style={styles.chat}>
            <View style={styles.composeRow}>
              <TextInput
                accessibilityLabel={CHAT.input}
                accessibilityState={{ disabled: true }}
                editable={false}
                placeholder={CHAT.placeholder}
                placeholderTextColor={semantic.textPlaceholder}
                maxFontSizeMultiplier={2}
                style={styles.input}
              />
              <View accessible accessibilityRole="button" accessibilityLabel={CHAT.send} accessibilityState={{ disabled: true }} style={styles.send}>
                <Icon name="send-fill" size={20} color={fixedFill.onFill} />
              </View>
            </View>
          </View>
          <View style={styles.notice}>
            <Icon name="lock" size={18} color={semantic.textMuted} />
            <Text style={styles.noticeText}>{LOCKED.notice}</Text>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ semantic, color }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceHeader },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 6, backgroundColor: semantic.surfaceHeader },
  barBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.sansSemiBold, fontSize: fontSize.lg, color: semantic.textStrong },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: space[4], gap: space[3] },
  // The small label of the list's rows (`.uxa-conv` kind), for "Đang thử nghiệm".
  badge: { alignSelf: 'flex-start', paddingVertical: 1, paddingHorizontal: space[2], borderRadius: radius.sm, overflow: 'hidden', backgroundColor: color.violet100, fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: color.violet700 },
  about: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textStrong },
  // The chat's own compose row, dimmed: there, but closed.
  chat: { opacity: 0.5, paddingVertical: space[3] },
  composeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2] },
  input: { flex: 1, minHeight: MIN_TOUCH, paddingVertical: 10, paddingHorizontal: space[3], borderRadius: 9, borderWidth: 1, borderColor: semantic.borderControl, backgroundColor: semantic.surfaceCard, fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textStrong },
  send: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: fixedFill.question },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  noticeText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 20, color: semantic.textMuted },
}));

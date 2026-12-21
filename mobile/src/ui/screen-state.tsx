import type { ReactNode } from 'react';
import { Animated, Pressable, Text, useWindowDimensions, View } from 'react-native';

import type { ResourceStatus } from '../learn/use-resource';
import { STATE_TEXT } from '../learn/load-text';
import { makeStyles, useTheme, type Theme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, motion, space } from '../theme/tokens';
import { Button } from './button';
import { useAnnounce } from './use-announce';
import { Icon, type IconName } from './icon';
import { Rise } from './rise';
import { between, usePulse } from './use-motion';

export { STATE_TEXT };

const tones = ({ color, semantic }: Theme) => ({
  jade: { bg: semantic.surfaceFaint, fg: color.jade800, line: 'transparent' },
  danger: { bg: color.red100, fg: color.red800, line: color.alertErrorBorder },
  warn: { bg: color.amber100, fg: color.amberText, line: color.amberLine },
});

/** `.uxd-state` of state-empty / state-offline: round icon, title, text, actions. */
export function StateBlock({
  icon,
  tone = 'jade',
  title,
  text,
  children,
}: {
  icon: IconName;
  tone?: keyof ReturnType<typeof tones>;
  title?: string;
  text: string;
  children?: ReactNode;
}) {
  const styles = useStyles();
  const t = tones(useTheme())[tone];
  const alert = tone !== 'jade';
  // A warning or a failure reads itself out (use-announce.ts): callers do not announce it again.
  useAnnounce(alert ? (title ? `${title}. ${text}` : text) : null);
  return (
    <Rise style={styles.state}>
      {/* Only the message is one element: iOS VoiceOver cannot reach a button inside an `accessible` view. */}
      <View style={styles.message} accessible={alert} accessibilityRole={alert ? 'alert' : undefined}>
        <View style={[styles.icon, { backgroundColor: t.bg, borderColor: t.line }]}>
          <Icon name={icon} size={28.8} color={t.fg} />
        </View>
        {title ? <Text accessibilityRole="header" style={styles.title}>{title}</Text> : null}
        <Text style={styles.text}>{text}</Text>
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </Rise>
  );
}

/** Breathes while it waits; stands still with "reduce motion". */
function Skeleton() {
  const styles = useStyles();
  const breath = usePulse(motion.skeleton);
  return (
    <Animated.View
      style={[styles.loading, { opacity: between(breath, 1, 0.5) }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={STATE_TEXT.loading}
      accessibilityState={{ busy: true }}
    >
      {[70, 60, 80].map((width) => (
        <View key={width} style={styles.row}>
          <View style={styles.avatar} />
          <View style={styles.lines}>
            <View style={[styles.skel, { height: 16, width: `${width}%` }]} />
            <View style={[styles.skel, { height: 10, width: `${width - 30}%` }]} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

/** Whole-screen state while there is no data yet (state-loading skeleton, offline, error). */
export function ScreenState({ status, title, compact, onRetry }: { status: ResourceStatus; title?: string; /** Inside a card or above a keyboard: no centring. */ compact?: boolean; onRetry: () => void }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const { height } = useWindowDimensions();
  const text = status === 'offline' ? STATE_TEXT.offline : STATE_TEXT.error;
  if (status === 'loading' || status === 'ready') {
    return <Skeleton />;
  }
  // Mostly inside a scroll view, where flex cannot centre it (MB-25).
  return (
    <View testID="screen-state" style={compact ? null : { minHeight: height * 0.6, justifyContent: 'center' }}>
      <StateBlock
        icon={status === 'offline' ? 'wifi-off' : 'alert-triangle'}
        tone={status === 'offline' ? 'danger' : 'warn'}
        title={title}
        text={text}
      >
        {/* The mockup's `.btn`: icon beside the word. The large button pins a leading icon over the label here. */}
        <Button label="Thử lại" size="md" style={styles.retry} leading={<Icon name="refresh" color={semantic.onAction} />} onPress={onRetry} />
      </StateBlock>
    </View>
  );
}

/** Data is still on screen but the refresh failed: say so and offer "Thử lại" (no offline storage). */
export function StaleBanner({ status, onRetry }: { status: ResourceStatus; onRetry: () => void }) {
  const styles = useStyles();
  const theme = useTheme();
  useAnnounce(status === 'offline' ? STATE_TEXT.offline : status === 'error' ? STATE_TEXT.error : null);
  if (status !== 'offline' && status !== 'error') return null;
  return (
    <Rise style={styles.banner}>
      <View style={styles.bannerMessage} accessible accessibilityRole="alert">
        <Icon name={status === 'offline' ? 'wifi-off' : 'alert-triangle'} size={18} color={tones(theme).danger.fg} />
        <Text style={styles.bannerText}>{status === 'offline' ? STATE_TEXT.offline : STATE_TEXT.error}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Thử lại" onPress={onRetry} style={styles.bannerBtn}>
        <Text style={styles.bannerBtnText}>Thử lại</Text>
      </Pressable>
    </Rise>
  );
}

const useStyles = makeStyles((theme) => {
  const { color, semantic } = theme;
  const TONE = tones(theme);
  return {
  state: { alignItems: 'center', gap: 12, paddingVertical: 24, paddingHorizontal: 12 },
  message: { alignSelf: 'stretch', alignItems: 'center', gap: 12 },
  icon: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.sansBold, fontSize: fontSize.lg, lineHeight: 24, color: semantic.textStrong, textAlign: 'center' },
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 23, color: semantic.textMuted, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 4 },
  retry: { paddingHorizontal: space[5] },
  loading: { padding: 20, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: semantic.borderDefault },
  lines: { flex: 1, gap: 8 },
  skel: { borderRadius: 6, backgroundColor: semantic.borderDefault },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 16,
    paddingLeft: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: TONE.danger.line,
    backgroundColor: color.red100,
  },
  bannerMessage: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  bannerText: { flex: 1, paddingVertical: 10, fontFamily: font.sans, fontSize: fontSize.sm, color: TONE.danger.fg },
  bannerBtn: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, paddingHorizontal: 12, justifyContent: 'center' },
  bannerBtnText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: TONE.danger.fg },
  };
});

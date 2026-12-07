import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ResourceStatus } from '../learn/use-resource';
import { color, font, fontSize, MIN_TOUCH, semantic, space } from '../theme/tokens';
import { Button } from './button';
import { Icon, type IconName } from './icon';

export const STATE_TEXT = {
  offline: 'Không kết nối được máy chủ. Kiểm tra kết nối mạng rồi thử lại.',
  error: 'Không tải được nội dung. Vui lòng thử lại.',
  loading: 'Đang tải nội dung',
} as const;

const TONE = {
  jade: { bg: color.jade50, fg: color.jade800, line: 'transparent' },
  danger: { bg: color.red100, fg: '#b3261e', line: '#f6c9c4' },
  warn: { bg: '#fff4d6', fg: '#9a5b00', line: '#f0d49a' },
} as const;

/** `.uxd-state` of state-empty / state-offline: round icon, title, text, actions. */
export function StateBlock({
  icon,
  tone = 'jade',
  title,
  text,
  children,
}: {
  icon: IconName;
  tone?: keyof typeof TONE;
  title?: string;
  text: string;
  children?: ReactNode;
}) {
  const t = TONE[tone];
  const alert = tone !== 'jade';
  return (
    <View style={styles.state}>
      {/* Only the message is one element: iOS VoiceOver cannot reach a button inside an `accessible` view. */}
      <View style={styles.message} accessible={alert} accessibilityRole={alert ? 'alert' : undefined}>
        <View style={[styles.icon, { backgroundColor: t.bg, borderColor: t.line }]}>
          <Icon name={icon} size={28.8} color={t.fg} />
        </View>
        {title ? <Text style={styles.title}>{title}</Text> : null}
        <Text style={styles.text}>{text}</Text>
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

/** Whole-screen state while there is no data yet (state-loading skeleton, offline, error). */
export function ScreenState({ status, onRetry }: { status: ResourceStatus; onRetry: () => void }) {
  if (status === 'loading' || status === 'ready') {
    return (
      <View
        style={styles.loading}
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
      </View>
    );
  }
  return (
    <StateBlock
      icon={status === 'offline' ? 'wifi-off' : 'alert-triangle'}
      tone={status === 'offline' ? 'danger' : 'warn'}
      text={status === 'offline' ? STATE_TEXT.offline : STATE_TEXT.error}
    >
      {/* The mockup's `.btn`: icon beside the word. The large button pins a leading icon over the label here. */}
      <Button label="Thử lại" size="md" style={styles.retry} leading={<Icon name="refresh" color="#ffffff" />} onPress={onRetry} />
    </StateBlock>
  );
}

/** Data is still on screen but the refresh failed: say so and offer "Thử lại" (no offline storage). */
export function StaleBanner({ status, onRetry }: { status: ResourceStatus; onRetry: () => void }) {
  if (status !== 'offline' && status !== 'error') return null;
  return (
    <View style={styles.banner}>
      <View style={styles.bannerMessage} accessible accessibilityRole="alert" accessibilityLiveRegion="polite">
        <Icon name={status === 'offline' ? 'wifi-off' : 'alert-triangle'} size={18} color={TONE.danger.fg} />
        <Text style={styles.bannerText}>{status === 'offline' ? STATE_TEXT.offline : STATE_TEXT.error}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Thử lại" onPress={onRetry} style={styles.bannerBtn}>
        <Text style={styles.bannerBtnText}>Thử lại</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  state: { alignItems: 'center', gap: 12, paddingVertical: 24, paddingHorizontal: 12 },
  message: { alignSelf: 'stretch', alignItems: 'center', gap: 12 },
  icon: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.sansBold, fontSize: fontSize.lg, lineHeight: 24, color: semantic.textStrong, textAlign: 'center' },
  text: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 23, color: semantic.textMuted, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 4 },
  retry: { paddingHorizontal: space[5] },
  loading: { padding: 20, gap: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.sand300 },
  lines: { flex: 1, gap: 8 },
  skel: { borderRadius: 6, backgroundColor: color.sand300 },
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
});

import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, MIN_TOUCH, semantic } from '../theme/tokens';
import { Icon } from './icon';

// m02.css `--m02-hairline`, `--m02-bar-bg`.
const HAIRLINE = '#efe9e2';

/**
 * `.path-next` of path.html and course-detail.html: fixed above the tab bar (its 56pt row
 * plus the home-indicator inset, then the mockup's 10pt gap).
 */
export function NextLessonBar({
  title,
  action,
  actionLabel,
  onPress,
}: {
  title: string;
  /** Button text: "Bắt đầu" on the path (Q31), "Học tiếp" on a course. */
  action: string;
  actionLabel: string;
  onPress: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { bottom: 66 + insets.bottom }]} accessibilityLabel="Bài tiếp theo">
      <Icon name="book-open" size={22} color={color.jade700} />
      <View style={styles.grow}>
        <Text style={styles.label}>Bài tiếp theo</Text>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={actionLabel} onPress={onPress} style={styles.btn}>
        <Text style={styles.btnText}>{action}</Text>
        <Icon name="arrow-right" size={15} strokeWidth={2.2} color="#ffffff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 52,
    paddingLeft: 11,
    paddingRight: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: HAIRLINE,
    backgroundColor: '#f3f5ec',
    shadowColor: '#14182b',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -2 },
    elevation: 2,
  },
  grow: { flex: 1, minWidth: 0 },
  label: { fontFamily: font.sans, fontSize: 10, color: semantic.textStrong },
  title: { fontFamily: font.sansSemiBold, fontSize: 14, color: semantic.textStrong },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    width: 105,
    minHeight: MIN_TOUCH,
    borderRadius: 8,
    backgroundColor: color.jade800,
  },
  btnText: { fontFamily: font.sansBold, fontSize: 12, color: '#ffffff' },
});

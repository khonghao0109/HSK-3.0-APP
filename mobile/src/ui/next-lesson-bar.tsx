import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles, useTheme } from '../theme/theme';
import { font, MIN_TOUCH } from '../theme/tokens';
import { Icon } from './icon';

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
  const styles = useStyles();
  const { color, semantic } = useTheme();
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
        <Icon name="arrow-right" size={15} strokeWidth={2.2} color={semantic.onAction} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles(({ semantic, elevation }) => ({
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
    // m02.css `--m02-hairline`, `--m02-bar-bg`.
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceBand,
    ...elevation.e1,
  },
  grow: { flex: 1, minWidth: 0 },
  label: { fontFamily: font.sans, fontSize: 11, color: semantic.textStrong },
  title: { fontFamily: font.sansSemiBold, fontSize: 14, color: semantic.textStrong },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    width: 105,
    minHeight: MIN_TOUCH,
    borderRadius: 8,
    backgroundColor: semantic.actionPrimary,
  },
  btnText: { fontFamily: font.sansBold, fontSize: 12, color: semantic.onAction },
}));

/** Top bar and progress of a unit or practice run: exit, title, "x/y". */
import { Pressable, Text, View } from 'react-native';

import { makeStyles } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, space } from '../theme/tokens';
import { Icon } from './icon';
import { ProgressBar } from './progress';

export function FlowHeader({
  title,
  exitLabel,
  onExit,
  shown,
  total,
  countLabel,
  progressLabel,
  value,
}: {
  title: string;
  exitLabel: string;
  onExit: () => void;
  shown: number;
  total: number;
  /** Spoken form of "x/y". */
  countLabel: string;
  progressLabel: string;
  /** 0–100. */
  value: number;
}) {
  const styles = useStyles();
  return (
    <>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel={exitLabel} onPress={onExit} style={styles.iconBtn}>
          <Icon name="x" size={22} strokeWidth={2} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.count} accessibilityLabel={countLabel}>{`${shown}/${total}`}</Text>
      </View>
      <View style={styles.progress}>
        <View style={styles.flex}>
          <ProgressBar label={progressLabel} value={value} />
        </View>
        <Text style={styles.progressCount} importantForAccessibility="no" accessibilityElementsHidden>{`${shown}/${total}`}</Text>
      </View>
    </>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: space[1] },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  count: { minWidth: MIN_TOUCH, textAlign: 'right', paddingRight: space[2], fontFamily: font.sansBold, fontSize: fontSize.sm, color: semantic.textStrong },
  progress: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4] },
  progressCount: { fontFamily: font.sansBold, fontSize: fontSize.sm, color: semantic.textStrong },
}));

/** A filter chip of the exam screens: one of a `radiogroup`, checked with a tick, never by colour alone. */
import { Text } from 'react-native';
import { PressScale } from './press-scale';

import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, radius, space } from '../theme/tokens';
import { Icon } from './icon';

export function ExamChip({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
    <PressScale accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked }} onPress={onPress} style={[styles.chip, checked && styles.chipOn]}>
      {checked ? <Icon name="check" size={14} strokeWidth={2.4} color={semantic.onAction} /> : null}
      <Text style={[styles.chipText, checked && styles.chipTextOn]}>{label}</Text>
    </PressScale>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[4],
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: semantic.borderStrong,
    backgroundColor: semantic.surfaceCard,
  },
  chipOn: { borderColor: semantic.actionPrimary, backgroundColor: semantic.actionPrimary },
  chipText: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
  chipTextOn: { color: semantic.onAction },
}));

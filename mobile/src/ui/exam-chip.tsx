/** A filter chip of the exam screens: one of a `radiogroup`, checked with a tick, never by colour alone. */
import { StyleSheet, Text } from 'react-native';
import { PressScale } from './press-scale';

import { font, fontSize, MIN_TOUCH, radius, semantic, space, color } from '../theme/tokens';
import { Icon } from './icon';

export function ExamChip({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  return (
    <PressScale accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked }} onPress={onPress} style={[styles.chip, checked && styles.chipOn]}>
      {checked ? <Icon name="check" size={14} strokeWidth={2.4} color={color.paper} /> : null}
      <Text style={[styles.chipText, checked && styles.chipTextOn]}>{label}</Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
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
  chipTextOn: { color: color.paper },
});

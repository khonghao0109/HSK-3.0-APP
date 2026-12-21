import type { ReactNode } from 'react';
import { Animated, View, type ViewStyle } from 'react-native';

import { makeStyles } from '../theme/theme';
import { MIN_TOUCH, motion } from '../theme/tokens';
import { PressScale } from '../ui/press-scale';
import { useFollow } from '../ui/use-motion';

/** One radio card (`.mc-option`, `.goal`, `.minute`): bordered, jade when selected. */
export function RadioCard({
  label,
  selected,
  disabled,
  onPress,
  children,
  style,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  children: ReactNode;
  style?: ViewStyle;
}) {
  const styles = useStyles();
  const chosen = selected ? 1 : 0;
  const shown = useFollow(chosen, { duration: motion.fast });
  return (
    <PressScale
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.card, disabled && styles.off, style]}
    >
      {/* Over the card's own edge: a thicker border on the card would move the words. */}
      <Animated.View testID="choice-mark" pointerEvents="none" style={[styles.mark, { borderRadius: style?.borderRadius ?? CORNER, opacity: shown ?? chosen }]} />
      {children}
    </PressScale>
  );
}

export function Radio({ selected }: { selected: boolean }) {
  const styles = useStyles();
  return <View style={[styles.radio, selected && styles.radioOn]} />;
}

const CORNER = 14;

const useStyles = makeStyles(({ card, semantic }) => ({
  // Q548: the edge of a control is 3:1.
  card: { ...card, minHeight: MIN_TOUCH, borderRadius: CORNER, borderColor: semantic.borderControl, padding: 14 },
  mark: { position: 'absolute', top: -1, right: -1, bottom: -1, left: -1, borderWidth: 2, borderColor: semantic.textBrand, backgroundColor: semantic.surfaceFaint },
  off: { opacity: 0.5 },
  // `.mc-option__radio`: a 2px ring, a 6px jade ring when picked.
  radio: { width: 22, height: 22, marginTop: 2, borderRadius: 11, borderWidth: 2, borderColor: semantic.borderControl, backgroundColor: semantic.surfaceCard },
  radioOn: { borderWidth: 6, borderColor: semantic.textBrand },
}));

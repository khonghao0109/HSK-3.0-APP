/** The app bar and colours of the module 03 mockups (dictionary.html, word.html). */
import type { ComponentRef, ReactNode, Ref } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { color, font, MIN_TOUCH } from '../theme/tokens';
import { Icon, type IconName } from './icon';

export { m03 } from '../theme/tokens';

export function BarButton({ icon, label, onPress, size = 20, buttonRef, expanded }: {
  icon: IconName;
  label: string;
  onPress: () => void;
  size?: number;
  /** For screen-reader focus. */
  buttonRef?: Ref<ComponentRef<typeof View>>;
  expanded?: boolean;
}) {
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={styles.button}
    >
      <Icon name={icon} size={size} strokeWidth={2} color={color.paper} />
    </Pressable>
  );
}

/** Navy bar: back, a centred title if the screen has one, actions at the end. */
export function DictionaryBar({
  title,
  onBack,
  backLabel = 'Quay lại',
  backIcon = 'arrow-left',
  end,
}: {
  title?: string;
  onBack: () => void;
  backLabel?: string;
  backIcon?: IconName;
  end?: ReactNode;
}) {
  return (
    <View style={styles.bar}>
      <BarButton icon={backIcon} size={22} label={backLabel} onPress={onBack} />
      {title ? (
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
      ) : (
        <View style={styles.title} />
      )}
      <View style={styles.end}>{end ?? <View style={styles.button} />}</View>
    </View>
  );
}

/** The mockup's rule for large zoom (note 37, at most 299 CSS px): what the text size leaves of the width. */
export function useLargeText() {
  const { width, fontScale } = useWindowDimensions();
  return width / fontScale <= 299;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingTop: 4, paddingHorizontal: 2, backgroundColor: color.navy900 },
  button: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.sansBold, fontSize: 16, color: color.paper },
  end: { flexDirection: 'row' },
});

/** The app bar and colours of the module 03 mockups (dictionary.html, word.html). */
import { StatusBar } from 'expo-status-bar';
import type { ComponentRef, ReactNode, Ref } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { PressScale } from './press-scale';

import { makeStyles } from '../theme/theme';
import { font, MIN_TOUCH } from '../theme/tokens';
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
  const styles = useStyles();
  return (
    <PressScale
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={styles.button}
    >
      <Icon name={icon} size={size} strokeWidth={2} />
    </PressScale>
  );
}

/** Back, a centred title if the screen has one, actions at the end; on the canvas, as AppBar (Q551). */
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
  const styles = useStyles();
  return (
    <View style={styles.bar}>
      <StatusBar style="auto" />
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

const useStyles = makeStyles(({ semantic }) => ({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingTop: 4, paddingHorizontal: 2, borderBottomWidth: 1, borderBottomColor: semantic.borderDefault, backgroundColor: semantic.surfaceCanvas },
  button: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.sansBold, fontSize: 16, color: semantic.textStrong },
  end: { flexDirection: 'row' },
}));

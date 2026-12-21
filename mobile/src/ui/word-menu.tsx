/** `.m03-menu` of word.html under ⋮ (Q67; "Xem cách viết Hán tự" opens the board on mobile, PO 04/12). */
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PressScale } from './press-scale';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { font, MIN_TOUCH, semantic, elevation } from '../theme/tokens';
import { m03 } from './dictionary-bar';
import { FadeModal } from './fade-modal';
import { Icon, type IconName } from './icon';
import { Rise } from './rise';

export type MenuItem = { icon: IconName; label: string; onPress: () => void };

type Props = {
  open: boolean;
  onClose: () => void;
  /** iOS only: the closed menu has left the screen. */
  onGone: () => void;
  items: MenuItem[];
};

export function WordMenu({ open, onClose, onGone, items }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <FadeModal testID="word-menu" visible={open} statusBarTranslucent onRequestClose={onClose} onDismiss={onGone}>
      <View style={styles.flex} accessibilityViewIsModal>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng tuỳ chọn" onPress={onClose} style={StyleSheet.absoluteFill} />
        <Rise style={[styles.menu, { top: insets.top + 48 }]}>
          {items.map((item) => (
            <PressScale key={item.label} accessibilityRole="button" accessibilityLabel={item.label} onPress={item.onPress} style={styles.item}>
              <Icon name={item.icon} size={18} color={semantic.textMuted} />
              <Text style={styles.label}>{item.label}</Text>
            </PressScale>
          ))}
        </Rise>
      </View>
    </FadeModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  menu: {
    position: 'absolute',
    right: 8,
    minWidth: 196,
    maxWidth: '92%',
    padding: 6,
    borderWidth: 1,
    borderColor: m03.line,
    borderRadius: 12,
    backgroundColor: semantic.surfaceCard,
    ...elevation.e3,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: MIN_TOUCH, paddingHorizontal: 12, borderRadius: 8 },
  label: { flexShrink: 1, fontFamily: font.sans, fontSize: 14, color: m03.ink },
});

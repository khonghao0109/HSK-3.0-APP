/** `.m03-menu` of word.html under ⋮ (Q67; "Xem cách viết Hán tự" opens the board on mobile, PO 04/12). */
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, MIN_TOUCH, semantic } from '../theme/tokens';
import { m03 } from './dictionary-bar';
import { Icon, type IconName } from './icon';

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
  // No fade, as .m03-menu: a pick made while a modal is still appearing may not close it cleanly on iOS.
  return (
    <Modal testID="word-menu" visible={open} transparent animationType="none" statusBarTranslucent onRequestClose={onClose} onDismiss={onGone}>
      <View style={styles.flex} accessibilityViewIsModal>
        <Pressable accessibilityRole="button" accessibilityLabel="Đóng tuỳ chọn" onPress={onClose} style={StyleSheet.absoluteFill} />
        <View style={[styles.menu, { top: insets.top + 48 }]}>
          {items.map((item) => (
            <Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.label} onPress={item.onPress} style={styles.item}>
              <Icon name={item.icon} size={18} color={color.stone600} />
              <Text style={styles.label}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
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
    shadowColor: '#0b1c46',
    shadowOpacity: 0.16,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: MIN_TOUCH, paddingHorizontal: 12, borderRadius: 8 },
  label: { flexShrink: 1, fontFamily: font.sans, fontSize: 14, color: m03.ink },
});

/** The app's dialog (C2, M7.5b Pha A: moved from `profile-privacy-rights.tsx`, unchanged). */
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, font, fontSize, semantic, space } from '../theme/tokens';

/** The app's dialog (exam room, courses): a modal the screen reader stays inside, title as its heading, Back closes it. */
export function Dialog({ open, title, testID, onClose, icon, children }: { open: boolean; title: string; testID: string; onClose: () => void; icon?: ReactNode; children: ReactNode }) {
  // A dialog grown by the keyboard or by large text stops short of the status bar. Top only: on Android the bottom
  // inset of the screen behind includes the keyboard, and adding it squeezed the dialog into a strip (emulator, 07/12).
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      {/* iOS does not shrink a Modal for the keyboard (as auth-chrome): without this the alert and the buttons sit under it. */}
      <KeyboardAvoidingView style={styles.avoiding} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.scrim, { paddingTop: space[4] + insets.top }]}>
          <View testID={testID} style={styles.dialog} accessibilityViewIsModal>
            {/* Scrolls: at large font on a small screen the two buttons must stay reachable. */}
            <ScrollView style={styles.dialogScroll} contentContainerStyle={styles.dialogBody} keyboardShouldPersistTaps="handled">
              {icon}
              <Text accessibilityRole="header" style={styles.dialogTitle}>
                {title}
              </Text>
              {children}
            </ScrollView>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  avoiding: { flex: 1 },
  scrim: { flex: 1, justifyContent: 'center', padding: space[4], backgroundColor: color.scrim },
  dialog: { maxHeight: '100%', borderRadius: 20, backgroundColor: semantic.surfaceCard },
  dialogScroll: { flexGrow: 0 },
  dialogBody: { gap: space[3], padding: space[6] },
  dialogTitle: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
});

/** The app's dialog (C2, M7.5b Pha A: moved from `profile-privacy-rights.tsx`, unchanged). */
import { useEffect, useRef, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { makeStyles } from '../theme/theme';
import { font, fontSize, space } from '../theme/tokens';
import { FadeModal } from './fade-modal';
import { Rise } from './rise';

type DialogProps = {
  open: boolean;
  title: string;
  testID: string;
  onClose: () => void;
  icon?: ReactNode;
  /** For a long form whose field is at its end: the keyboard must not leave that field out of view. */
  typesAtEnd?: boolean;
  /** iOS only: the dialog has left the screen. */
  onGone?: () => void;
  children: ReactNode;
};

/** The app's dialog (exam room, courses): a modal the screen reader stays inside, title as its heading, Back closes it. */
export function Dialog({ open, title, testID, onClose, icon, typesAtEnd = false, onGone, children }: DialogProps) {
  const styles = useStyles();
  const scroll = useRef<ScrollViewInstance>(null);
  const followTyping = () => {
    if (typesAtEnd && TextInput.State.currentlyFocusedInput()) scroll.current?.scrollToEnd({ animated: false });
  };
  // Not onLayout: on iOS it comes while the dialog is still shrinking, and the scroll stops short of the buttons.
  useEffect(() => {
    if (!open || !typesAtEnd) return;
    const shown = Keyboard.addListener('keyboardDidShow', () => scroll.current?.scrollToEnd({ animated: false }));
    return () => shown.remove();
  }, [open, typesAtEnd]);
  // A dialog grown by the keyboard or by large text stops short of the status bar. Top only: on Android the bottom
  // inset of the screen behind includes the keyboard, and adding it squeezed the dialog into a strip (emulator, 07/12).
  const insets = useSafeAreaInsets();
  return (
    <FadeModal testID={`${testID}-modal`} visible={open} onRequestClose={onClose} onDismiss={onGone}>
      {/* iOS does not shrink a Modal for the keyboard (as auth-chrome): without this the alert and the buttons sit under it. */}
      <KeyboardAvoidingView style={styles.avoiding} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.scrim, { paddingTop: space[4] + insets.top }]}>
          <Rise testID={testID} style={styles.dialog} accessibilityViewIsModal>
            {/* Scrolls: at large font on a small screen the two buttons must stay reachable. */}
            <ScrollView
              ref={scroll}
              testID={`${testID}-scroll`}
              style={styles.dialogScroll}
              contentContainerStyle={styles.dialogBody}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={followTyping}
            >
              {icon}
              <Text accessibilityRole="header" style={styles.dialogTitle}>
                {title}
              </Text>
              {children}
            </ScrollView>
          </Rise>
        </View>
      </KeyboardAvoidingView>
    </FadeModal>
  );
}

const useStyles = makeStyles(({ color, semantic, elevation }) => ({
  avoiding: { flex: 1 },
  scrim: { flex: 1, justifyContent: 'center', padding: space[4], backgroundColor: color.scrim },
  dialog: { maxHeight: '100%', borderRadius: 20, backgroundColor: semantic.surfaceCard, ...elevation.e3 },
  dialogScroll: { flexGrow: 0 },
  dialogBody: { gap: space[3], padding: space[6] },
  dialogTitle: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
}));

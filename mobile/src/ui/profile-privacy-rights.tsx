/** Data export and account deletion of Hồ sơ (web `privacy-rights-panel.tsx`, variant "profile"). */
import { useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { requestJson } from '../api/client';
import { parseDataExports } from '../api/privacy-contract';
import { resetTo } from '../auth/reset-stack';
import { NetworkError } from '../auth/session';
import { useSession } from '../auth/session-context';
import { useRefocus } from '../learn/use-refocus';
import { useResource } from '../learn/use-resource';
import { deletionError, exportError, exportState, exportTitle, RIGHTS } from '../profile/profile-model';
import { color, font, fontSize, semantic, space } from '../theme/tokens';
import { ErrorAlert } from './alert';
import { Button } from './button';
import { Icon } from './icon';
import { Row } from './placement-profile-section';
import { TextField } from './text-field';
import { useAnnounce } from './use-announce';

export function ProfilePrivacyRights() {
  const session = useSession();
  // One line for every outcome; a later one replaces an earlier one (web PRP:289-291).
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'export' | 'delete' | null>(null);
  // One request at a time for both dialogs, as the web's `sending`. A ref: two taps in one frame see the same state.
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);
  // The password lives here only: emptied when the dialog opens, closes or succeeds, gone with the screen; never logged or stored.
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  useAnnounce(notice);
  // Only the newest list read may speak, and it takes back only a line a list read wrote.
  const reads = useRef(0);
  const noticeFromList = useRef(false);

  const close = () => {
    setDialog(null);
    setPassword('');
    setPasswordError(null);
  };

  // Read on entry, after a request and when the tab comes back; never polled (web PRP:155-173).
  const { data: exports, retry: readExports } = useResource(async (s) => {
    const mine = ++reads.current;
    try {
      const list = await requestJson(s, '/users/me/data-exports', parseDataExports);
      // The list is here: a line saying it could not be read is no longer true.
      if (mine === reads.current && noticeFromList.current) {
        noticeFromList.current = false;
        setNotice(null);
      }
      return list;
    } catch (error) {
      if (mine === reads.current) {
        noticeFromList.current = true;
        setNotice(error instanceof NetworkError ? RIGHTS.network : RIGHTS.listFailed);
      }
      throw error;
    }
  });
  useRefocus(readExports);

  /** Starts clean (web PRP:295-299): a refusal that arrived after Huỷ must not be waiting in the dialog. */
  const openDeletion = () => {
    close();
    setDialog('delete');
  };

  /** Web PRP:175-199: the dialog closes on any reply; only an accepted request reads the list again. */
  const requestExport = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    try {
      // The reply is not read: a 2xx alone means the request was taken (web PRP:183).
      await requestJson(session, '/users/me/data-exports', () => null, { method: 'POST' });
      noticeFromList.current = false;
      setNotice(RIGHTS.exportRequested);
      readExports();
    } catch (error) {
      noticeFromList.current = false;
      setNotice(exportError(error));
    } finally {
      sending.current = false;
      setBusy(false);
      // Only its own dialog: after Huỷ the learner may already be typing in the delete dialog.
      setDialog((now) => (now === 'export' ? null : now));
    }
  };

  /** Web PRP:201-236: nothing leaves without a password; every refusal is explained under the field. */
  const requestDeletion = async () => {
    if (sending.current) return;
    if (password === '') {
      setPasswordError(RIGHTS.passwordMissing);
      return;
    }
    sending.current = true;
    setBusy(true);
    setPasswordError(null);
    try {
      // The reply is not read: a 2xx alone means the account is scheduled and its sessions are gone.
      await requestJson(session, '/users/me/deletion-request', () => null, { method: 'POST', body: { password } });
    } catch (error) {
      setPasswordError(deletionError(error));
      sending.current = false;
      setBusy(false);
      return;
    }
    setPassword('');
    // Before anything else: the server has revoked every session, so a read with the old token would
    // end on "session expired" instead of welcome. `sending` stays set: nothing more leaves this screen.
    await session.logout();
    resetTo('/welcome');
  };

  return (
    <View>
      <Row icon="download" title={RIGHTS.exportRow} detail={RIGHTS.exportHelper} onPress={() => setDialog('export')} divided />
      {/* PO 07/12: the list and its state only; the app has no "Tải về". */}
      {exports?.map((item) => (
        <View key={item.id} accessible style={styles.item}>
          <Text style={styles.itemTitle}>{exportTitle(item)}</Text>
          <Text style={styles.itemState}>{exportState(item)}</Text>
        </View>
      ))}
      {notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {notice}
        </Text>
      ) : null}
      <Row icon="trash" title={RIGHTS.deleteRow} detail={RIGHTS.deleteHelper} onPress={openDeletion} divided danger />

      <Dialog open={dialog === 'export'} testID="profile-export-dialog" title={RIGHTS.exportTitle} onClose={close}>
        <Text style={styles.dialogText}>{RIGHTS.exportBody}</Text>
        <View style={styles.dialogActions}>
          <Button label={RIGHTS.cancel} size="md" variant="outline" onPress={close} />
          {/* Busy, not `disabled`: it keeps the screen reader's focus; the ref lets one POST through. The web has no "processing" text. */}
          <Button label={RIGHTS.exportConfirm} size="md" accessibilityState={{ busy }} style={busy && styles.waiting} onPress={() => void requestExport()} />
        </View>
      </Dialog>

      <Dialog
        open={dialog === 'delete'}
        testID="profile-delete-dialog"
        title={RIGHTS.deleteTitle}
        onClose={close}
        icon={
          <View testID="profile-delete-icon" style={styles.dialogIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Icon name="trash" size={24} color={DANGER} />
          </View>
        }
      >
        <Text style={styles.dialogText}>{RIGHTS.deleteBody}</Text>
        <TextField
          label={RIGHTS.passwordLabel}
          icon="lock"
          secure
          invalid={passwordError !== null}
          autoComplete="current-password"
          textContentType="password"
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={() => void requestDeletion()}
        />
        <ErrorAlert message={passwordError} />
        <View style={styles.dialogActions}>
          <Button label={RIGHTS.cancel} size="md" variant="outline" onPress={close} />
          <Button label={RIGHTS.deleteRow} size="md" accessibilityState={{ busy }} style={[styles.danger, busy && styles.waiting]} onPress={() => void requestDeletion()} />
        </View>
      </Dialog>
    </View>
  );
}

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

const DANGER = '#c73429';

const styles = StyleSheet.create({
  item: { gap: 2, paddingVertical: space[2], paddingHorizontal: space[4] },
  itemTitle: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.navy900 },
  itemState: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 18, color: semantic.textMuted },
  notice: { paddingVertical: space[2], paddingHorizontal: space[4], fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  waiting: { opacity: 0.5 },
  danger: { backgroundColor: DANGER },
  avoiding: { flex: 1 },
  scrim: { flex: 1, justifyContent: 'center', padding: space[4], backgroundColor: color.scrim },
  dialog: { maxHeight: '100%', borderRadius: 20, backgroundColor: semantic.surfaceCard },
  dialogScroll: { flexGrow: 0 },
  dialogBody: { gap: space[3], padding: space[6] },
  // Web `.privacy-dialog__ico`: a 52px red-100 circle.
  dialogIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: color.red100 },
  dialogTitle: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  dialogText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted },
  // Wraps under large text: each button keeps its full label.
  dialogActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[3], marginTop: space[2] },
});

/** Data export and account deletion of Hồ sơ (web `privacy-rights-panel.tsx`, variant "profile"). */
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { requestJson } from '../api/client';
import { parseDataExports } from '../api/privacy-contract';
import { resetTo } from '../auth/reset-stack';
import { NetworkError } from '../auth/session';
import { useSession } from '../auth/session-context';
import { useRefocus } from '../learn/use-refocus';
import { useResource } from '../learn/use-resource';
import { deletionError, exportError, exportState, exportTitle, RIGHTS } from '../profile/profile-model';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, space } from '../theme/tokens';
import { ErrorAlert } from './alert';
import { Button } from './button';
import { Dialog } from './dialog';
import { Icon } from './icon';
import { Row } from './placement-profile-section';
import { TextField } from './text-field';
import { useAnnounce } from './use-announce';

export function ProfilePrivacyRights({ divided = true }: { /** Rows stand above it in the same card. */ divided?: boolean }) {
  const styles = useStyles();
  const { semantic } = useTheme();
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
      <Row icon="download" title={RIGHTS.exportRow} detail={RIGHTS.exportHelper} onPress={() => setDialog('export')} divided={divided} />
      {/* PO 07/12: the list and its state only; the app has no "Tải về". */}
      {exports?.map((item) => (
        <View key={item.id} accessible style={styles.item}>
          <Text style={styles.itemTitle}>{exportTitle(item)}</Text>
          <Text style={styles.itemState}>{exportState(item)}</Text>
        </View>
      ))}
      {notice ? (
        <Text style={styles.notice}>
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
            <Icon name="trash" size={24} color={semantic.danger} />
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

const useStyles = makeStyles(({ color, semantic }) => ({
  item: { gap: 2, paddingVertical: space[2], paddingHorizontal: space[4] },
  itemTitle: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  itemState: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 18, color: semantic.textMuted },
  notice: { paddingVertical: space[2], paddingHorizontal: space[4], fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  waiting: { opacity: 0.5 },
  danger: { backgroundColor: semantic.danger },
  // Web `.privacy-dialog__ico`: a 52px red-100 circle.
  dialogIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: color.red100 },
  dialogText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted },
  // Wraps under large text: each button keeps its full label.
  dialogActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[3], marginTop: space[2] },
}));

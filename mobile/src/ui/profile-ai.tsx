/** Hồ sơ: the AI tutor switch and "Xoá lịch sử chat AI" (chat-spec §1.2, §1.3, §8). Nothing here unless the status says so. */
import { useRef, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import { deleteAllConversations, saveTutor } from '../ai/ai-api';
import { PROFILE_AI } from '../ai/ai-model';
import { useAiStatus } from '../ai/use-ai-status';
import { ApiError } from '../auth/session';
import { useSession } from '../auth/session-context';
import { useRefocus } from '../learn/use-refocus';
import { switchError } from '../profile/profile-model';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, space } from '../theme/tokens';
import { ErrorAlert } from './alert';
import { Button } from './button';
import { Row } from './placement-profile-section';
import { Dialog } from './dialog';
import { useAnnounce } from './use-announce';

export function ProfileAi() {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const session = useSession();
  const { ai, reload } = useAiStatus();
  // What the learner sees while a write is on its way, and the server's answer after it; else the status decides.
  const [shown, setShown] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [asking, setAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const clearing = useRef(false);
  useAnnounce(notice);
  useRefocus(() => {
    if (saving.current) return;
    setShown(null);
    reload();
  });

  /** As the consent switches: shown at once, one write, and back to what the server has when it refuses. */
  const change = async (tutorEnabled: boolean) => {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    setShown(tutorEnabled);
    try {
      setShown(await saveTutor(session, tutorEnabled));
    } catch (reason) {
      setShown(null);
      setError(switchError(reason));
      // A chat that went away meanwhile (404) takes the switch with it; any other failure leaves it, with its sentence.
      if (reason instanceof ApiError && reason.status === 404) reload();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  /** Runs whatever the status says, even before the current terms are accepted (§1.2). */
  const clear = async () => {
    if (clearing.current) return;
    clearing.current = true;
    try {
      await deleteAllConversations(session);
      setNotice(PROFILE_AI.cleared);
      reload();
    } catch {
      setNotice(PROFILE_AI.clearFailed);
    } finally {
      clearing.current = false;
      setAsking(false);
    }
  };

  const on = shown ?? ai?.tutorEnabled ?? false;
  return (
    <View>
      {ai?.available ? (
        <View style={styles.row}>
          {/* The line takes the finger, the switch stays the one control read out (as the consent switches). */}
          <Pressable accessible={false} style={styles.line} onPress={() => void change(!on)}>
            <View style={styles.text}>
              <Text style={styles.name}>{PROFILE_AI.tutor}</Text>
              <Text style={styles.hint}>{PROFILE_AI.tutorHint}</Text>
            </View>
            <Switch
              accessibilityRole="switch"
              accessibilityLabel={PROFILE_AI.tutor}
              accessibilityHint={PROFILE_AI.tutorHint}
              accessibilityState={{ checked: on, busy }}
              value={on}
              onValueChange={(value) => void change(value)}
              trackColor={{ true: semantic.trackOn, false: semantic.trackOff }}
              thumbColor={color.paper}
              ios_backgroundColor={semantic.trackOff}
            />
          </Pressable>
          <ErrorAlert message={error} />
        </View>
      ) : null}
      {/* One block with its line below: the row that follows (Quyền riêng tư) draws none above itself. */}
      {ai?.available || ai?.hasHistory || notice ? (
        <View style={styles.block}>
          {ai?.available || ai?.hasHistory ? <Row icon="trash" title={PROFILE_AI.clearRow} detail={PROFILE_AI.clearHelper} onPress={() => setAsking(true)} /> : null}
          {notice ? (
            <Text style={styles.notice}>
              {notice}
            </Text>
          ) : null}
        </View>
      ) : null}
      <Dialog open={asking} testID="profile-ai-clear-dialog" title={PROFILE_AI.clearTitle} onClose={() => setAsking(false)}>
        <Text style={styles.dialogText}>{PROFILE_AI.clearBody}</Text>
        <View style={styles.dialogActions}>
          <Button label={PROFILE_AI.cancel} size="md" variant="outline" onPress={() => setAsking(false)} />
          <Button label={PROFILE_AI.clearConfirm} size="md" style={styles.danger} onPress={() => void clear()} />
        </View>
      </Dialog>
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  // The consent switches' row (profile-consent-switches.tsx).
  row: { minHeight: 64, justifyContent: 'center', paddingVertical: space[3], paddingHorizontal: space[4], borderBottomWidth: 1, borderBottomColor: semantic.borderDefault },
  block: { borderBottomWidth: 1, borderBottomColor: semantic.borderDefault },
  line: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH },
  text: { flex: 1, gap: 2 },
  name: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  hint: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 18, color: semantic.textMuted },
  notice: { paddingVertical: space[2], paddingHorizontal: space[4], fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  dialogText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted },
  dialogActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[3], marginTop: space[2] },
  danger: { backgroundColor: semantic.danger },
}));

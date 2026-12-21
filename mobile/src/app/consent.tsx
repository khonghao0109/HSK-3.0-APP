import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PressScale } from '../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestJson } from '../api/client';
import { parseUserConsents } from '../api/consent-contract';
import { getConsentGate } from '../auth/app-session';
import { resetTo } from '../auth/reset-stack';
import { useSession } from '../auth/session-context';
import { ApiError, NetworkError } from '../auth/session';
import {
  agreementSentence,
  CONSENT_MESSAGES,
  DOC_NAMES,
  dueDocuments,
  formatDate,
  type DueDocument,
} from '../consent/consent-model';
import { useResource } from '../learn/use-resource';
import { PROFILE } from '../profile/profile-model';
import { stopReminders, turnOffReminders } from '../reminders/reminders';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH } from '../theme/tokens';
import { ErrorAlert } from '../ui/alert';
import { AppBar } from '../ui/app-bar';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { Row } from '../ui/placement-profile-section';
import { ProfilePrivacyRights } from '../ui/profile-privacy-rights';
import { Rise } from '../ui/rise';
import { ScreenState } from '../ui/screen-state';
import { useAnnounce } from '../ui/use-announce';

function leave(outcome: 'accepted' | 'nothing-to-accept' | 'dismissed') {
  getConsentGate().closed(outcome);
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** consent.html: blocks until the learner accepts the current terms/privacy versions. */
export default function ConsentScreen() {
  const styles = useStyles();
  const { data, status, retry } = useResource(
    async (session) => dueDocuments((await requestJson(session, '/users/me/consents', parseUserConsents)).documents),
    { consentGate: false },
  );
  const left = useRef(false);
  useEffect(() => {
    if (data && data.length === 0 && !left.current) {
      left.current = true;
      leave('nothing-to-accept');
    }
  }, [data]);
  // Hardware back / swipe-back closes the gate too, so later 403s can open the screen again.
  useEffect(() => () => getConsentGate().closed('dismissed'), []);

  return (
    <SafeAreaView testID="consent-root" style={styles.safe} edges={['top']}>
      <AppBar title="Điều khoản & quyền riêng tư" />
      <SafeAreaView testID="consent-body" style={styles.body} edges={['bottom']}>
        {data && data.length > 0 ? <ConsentForm docs={data} /> : <ScreenState status={status} onRetry={retry} />}
      </SafeAreaView>
    </SafeAreaView>
  );
}

function ConsentForm({ docs }: { docs: DueDocument[] }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const session = useSession();
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);
  useAnnounce(reminderNotice);
  const canDefer = docs.every((doc) => doc.status === 'pending');

  const signOut = async () => {
    setSigningOut(true);
    // As Hồ sơ (Q485): while the token still works.
    await stopReminders(session).catch(() => undefined);
    await session.logout();
    resetTo('/welcome');
  };

  const turnOff = async () => {
    setReminderNotice(null);
    try {
      await turnOffReminders(session);
      setReminderNotice(CONSENT_MESSAGES.reminderOff);
    } catch (error) {
      setReminderNotice(error instanceof NetworkError ? CONSENT_MESSAGES.offline : CONSENT_MESSAGES.reminderFailed);
    }
  };

  const submit = async () => {
    if (!checked) {
      setMessage(CONSENT_MESSAGES.tick);
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      await requestJson(session, '/users/me/consents/accept', () => null, {
        method: 'POST',
        body: { documents: docs.map(({ type, version, sha256 }) => ({ type, version, sha256 })) },
      });
      leave('accepted');
    } catch (error) {
      setPending(false);
      if (error instanceof NetworkError) setMessage(CONSENT_MESSAGES.offline);
      else if (error instanceof ApiError && error.status === 409) setMessage(CONSENT_MESSAGES.stale);
      else setMessage(CONSENT_MESSAGES.saveFailed);
    }
  };

  return (
    // "handled": the deletion dialog is a child of this view (as in Hồ sơ).
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.main}>
      <Rise style={styles.part}>
        <View style={styles.kicker}>
          <Icon name="shield" size={16} color={semantic.textBrand} />
          <Text style={styles.kickerText}>Cập nhật chính sách</Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>
          Chúng tôi đã cập nhật điều khoản
        </Text>
      </Rise>
      <Rise index={1}>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.h3}>
            Văn bản cần đồng ý
          </Text>
          {docs.map((doc) => {
            const effective = formatDate(doc.effectiveAt);
            const deadline = doc.status === 'pending' ? formatDate(doc.deadline) : null;
            return (
              <View key={doc.type} style={styles.doc}>
                <Text style={styles.docName}>{DOC_NAMES[doc.type]}</Text>
                <Text style={styles.fine}>
                  Phiên bản {doc.version}
                  {effective ? ` · Hiệu lực ${effective}` : ''}
                </Text>
                {deadline ? <Text style={styles.fine}>Hạn đồng ý {deadline}</Text> : null}
              </View>
            );
          })}
        </View>
      </Rise>
      <Rise index={2}>
        <View style={styles.rows}>
          {docs.map((doc, index) => (
            <Row
              key={doc.type}
              icon={doc.type === 'terms' ? 'file-text' : 'lock'}
              title={`Đọc ${DOC_NAMES[doc.type]}`}
              detail={`Phiên bản ${doc.version}`}
              onPress={() => router.push(doc.type === 'terms' ? '/terms' : '/privacy')}
              divided={index > 0}
            />
          ))}
        </View>
      </Rise>
      <Rise index={3}>
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.h3}>
            Đồng ý để tiếp tục sử dụng
          </Text>
          <PressScale
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            accessibilityLabel={agreementSentence(docs)}
            onPress={() => {
              setChecked((value) => !value);
              setMessage(null);
            }}
            style={styles.check}
          >
            <View style={[styles.box, checked && styles.boxOn]}>
              {checked ? <Icon name="check" size={16} strokeWidth={3} color={semantic.onAction} /> : null}
            </View>
            <Text style={styles.checkText}>{agreementSentence(docs)}</Text>
          </PressScale>
        </View>
      </Rise>
      {message ? <ErrorAlert message={message} /> : null}
      <Rise index={4} style={styles.part}>
        <View style={styles.actions}>
          <Button
            label={pending ? 'Đang lưu…' : 'Đồng ý và tiếp tục'}
            busy={pending}
            accessibilityState={{ disabled: pending || !checked, ...(pending && { busy: true }) }}
            onPress={() => void submit()}
          />
          {canDefer ? <Button variant="outline-navy" label="Để sau" onPress={() => leave('dismissed')} /> : null}
        </View>
        <Text style={styles.fine}>Nút Đồng ý chỉ bấm được khi bạn đã tick ô xác nhận ở trên.</Text>
        {/* Blocked: the rights the texts promise even without consent, as the web's `PrivacyRightsPanel`. */}
        {canDefer ? null : (
          <>
            <Text accessibilityRole="header" style={styles.h3}>
              Quyền của bạn
            </Text>
            <Text style={styles.fine}>Bạn vẫn xuất được dữ liệu, tắt nhắc học, xoá tài khoản hoặc đăng xuất khi chưa đồng ý.</Text>
            <View style={styles.rows}>
              <Row icon="bell" title="Tắt nhắc học" detail="Dừng email nhắc học và thông báo trên máy này" onPress={() => void turnOff()} />
            </View>
            {reminderNotice ? <Text style={styles.fine}>{reminderNotice}</Text> : null}
            <View style={styles.rows}>
              <ProfilePrivacyRights divided={false} />
            </View>
            <Button
              variant="outline-navy"
              label={signingOut ? PROFILE.signingOut : PROFILE.signOut}
              busy={signingOut}
              onPress={() => void signOut()}
            />
          </>
        )}
      </Rise>
    </ScrollView>
  );
}

const useStyles = makeStyles(({ semantic, card }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: 20, gap: 16 },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kickerText: { color: semantic.textBrand, fontFamily: font.sansSemiBold, fontSize: fontSize.sm },
  title: { fontFamily: font.serifBold, fontSize: 24, lineHeight: 32, color: semantic.textStrong },
  part: { gap: 16 },
  card: { ...card, borderRadius: 14, padding: 16, gap: 12 },
  rows: { ...card, borderRadius: 14 },
  h3: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  doc: { gap: 2 },
  docName: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  fine: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 20, color: semantic.textMuted },
  check: { flexDirection: 'row', gap: 12, minHeight: MIN_TOUCH, alignItems: 'flex-start' },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: semantic.borderControl,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  boxOn: { backgroundColor: semantic.actionPrimary, borderColor: semantic.actionPrimary },
  checkText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.base, lineHeight: 22, color: semantic.textStrong },
  actions: { gap: 12 },
}));

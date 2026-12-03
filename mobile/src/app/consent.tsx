import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestJson } from '../api/client';
import { parseUserConsents } from '../api/consent-contract';
import { getConsentGate } from '../auth/app-session';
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
import { color, font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, semantic } from '../theme/tokens';
import { ErrorAlert } from '../ui/alert';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { ScreenState } from '../ui/screen-state';

function leave(outcome: 'accepted' | 'nothing-to-accept' | 'dismissed') {
  getConsentGate().closed(outcome);
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** consent.html: blocks until the learner accepts the current terms/privacy versions. */
export default function ConsentScreen() {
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
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
      <View style={styles.appbar}>
        <Text accessibilityRole="header" style={styles.appbarTitle}>
          Điều khoản & quyền riêng tư
        </Text>
      </View>
      {/* The status-bar strip stays navy like the app bar; the body below is cream. */}
      <SafeAreaView testID="consent-body" style={styles.body} edges={['bottom']}>
        {data && data.length > 0 ? <ConsentForm docs={data} /> : <ScreenState status={status} onRetry={retry} />}
      </SafeAreaView>
    </SafeAreaView>
  );
}

function ConsentForm({ docs }: { docs: DueDocument[] }) {
  const session = useSession();
  const [checked, setChecked] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const canDefer = docs.every((doc) => doc.status === 'pending');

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
    <ScrollView contentContainerStyle={styles.main}>
      <View style={styles.kicker}>
        <Icon name="shield" size={16} color={color.jade700} />
        <Text style={styles.kickerText}>Cập nhật chính sách</Text>
      </View>
      <Text accessibilityRole="header" style={styles.title}>
        Chúng tôi đã cập nhật điều khoản
      </Text>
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
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.h3}>
          Đồng ý để tiếp tục sử dụng
        </Text>
        <Pressable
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
            {checked ? <Icon name="check-circle" size={18} color="#ffffff" /> : null}
          </View>
          <Text style={styles.checkText}>{agreementSentence(docs)}</Text>
        </Pressable>
      </View>
      {message ? <ErrorAlert message={message} /> : null}
      <View style={styles.actions}>
        <Button
          label={pending ? 'Đang lưu…' : 'Đồng ý và tiếp tục'}
          disabled={pending}
          accessibilityState={{ disabled: pending || !checked }}
          onPress={() => void submit()}
        />
        {canDefer ? <Button variant="outline-navy" label="Để sau" onPress={() => leave('dismissed')} /> : null}
      </View>
      <Text style={styles.fine}>Nút Đồng ý chỉ bấm được khi bạn đã tick ô xác nhận ở trên.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  appbar: { minHeight: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: color.navy900 },
  appbarTitle: { color: '#ffffff', fontFamily: font.sansSemiBold, fontSize: fontSize.lg },
  main: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: 20, gap: 16 },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kickerText: { color: color.jade700, fontFamily: font.sansSemiBold, fontSize: fontSize.sm },
  title: { fontFamily: font.serifBold, fontSize: 24, lineHeight: 32, color: color.navy900 },
  card: {
    backgroundColor: semantic.surfaceCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    padding: 16,
    gap: 12,
  },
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
    borderColor: semantic.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  boxOn: { backgroundColor: semantic.actionPrimary, borderColor: semantic.actionPrimary },
  checkText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.base, lineHeight: 22, color: semantic.textStrong },
  actions: { gap: 12 },
});

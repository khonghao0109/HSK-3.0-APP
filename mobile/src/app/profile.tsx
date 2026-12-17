import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { parseMeResponse } from '../api/auth-contract';
import { requestJson } from '../api/client';
import { parseLearningHome } from '../api/learning-contract';
import { parseCurrentGoal } from '../api/onboarding-contract';
import { resetTo } from '../auth/reset-stack';
import { useSession } from '../auth/session-context';
import { useRefocus } from '../learn/use-refocus';
import { useResource } from '../learn/use-resource';
import { LEGAL, PROFILE } from '../profile/profile-model';
import { MY_REPORTS } from '../reports/report-model';
import { REMINDER_COPY } from '../reminders/reminder-plan';
import { stopReminders } from '../reminders/reminders';
import { color, font, fontSize, LEARNER_MAX_WIDTH, radius, semantic, space } from '../theme/tokens';
import { Button } from '../ui/button';
import { MyReports } from '../ui/my-reports';
import { PlacementProfileSection, Row } from '../ui/placement-profile-section';
import { ProfileAi } from '../ui/profile-ai';
import { BlockLoading, ProfileConsentSwitches } from '../ui/profile-consent-switches';
import { ProfilePrivacyRights } from '../ui/profile-privacy-rights';
import { ScreenState } from '../ui/screen-state';
import { TabBar } from '../ui/tab-bar';

/**
 * Tab "Hồ sơ": the web profile page below 1024px, in its order (frontend learn/profile/page.tsx:96-156).
 * Each block reads for itself, so one that fails leaves the others on screen.
 */
export default function ProfileTab() {
  const session = useSession();
  const [signingOut, setSigningOut] = useState(false);
  // Q530: "Hỗ trợ" on Home opens at the requests. The blocks above load one by one and move them, so it follows until the learner touches the page.
  const { section } = useLocalSearchParams<{ section?: string }>();
  const toSupport = useRef(section === 'yeu-cau-ho-tro');
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);

  const signOut = async () => {
    setSigningOut(true);
    // Q485: while the token still works, so the reminder email comes back; the schedule goes too.
    await stopReminders(session).catch(() => undefined);
    await session.logout();
    resetTo('/welcome');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
      <View style={styles.appbar}>
        <Text accessibilityRole="header" style={styles.title}>
          {PROFILE.title}
        </Text>
      </View>
      {/* Scrolls: large text must not push anything off the screen. */}
      {/* "handled": the dialogs are children of this view; otherwise a first tap on their buttons only closes the keyboard. */}
      <ScrollView
        ref={scroller}
        onTouchStart={() => {
          toSupport.current = false;
        }}
        testID="profile-body"
        keyboardShouldPersistTaps="handled"
        style={styles.body}
        contentContainerStyle={styles.content}
      >
        <View style={styles.column}>
          <View style={styles.card}>
            <Name />
            <Email />
          </View>
          <Button label={signingOut ? PROFILE.signingOut : PROFILE.signOut} variant="outline-navy" disabled={signingOut} onPress={() => void signOut()} />
        </View>
        <View style={[styles.column, styles.card]}>
          <Row icon="bookmark" title={PROFILE.savedWords} detail={PROFILE.savedWordsHelper} onPress={() => router.push('/dictionary/saved')} />
        </View>
        <PlacementProfileSection />
        <NotificationOptions />
        <View style={styles.column}>
          <Text accessibilityRole="header" style={styles.heading}>
            {PROFILE.privacyTitle}
          </Text>
          <View style={styles.card}>
            <ProfileConsentSwitches />
            <ProfileAi />
            <Row icon="lock" title={LEGAL.privacy.row} detail={LEGAL.privacy.helper} onPress={() => router.push('/privacy')} />
            <Row icon="file-text" title={LEGAL.terms.row} detail={LEGAL.terms.helper} onPress={() => router.push('/terms')} divided />
            <ProfilePrivacyRights />
          </View>
        </View>
        <View
          testID="support-section"
          style={styles.column}
          onLayout={({ nativeEvent }) => {
            if (toSupport.current) scroller.current?.scrollTo({ y: nativeEvent.layout.y - space[4], animated: false });
          }}
        >
          <Text accessibilityRole="header" style={styles.heading}>
            {MY_REPORTS.title}
          </Text>
          <View style={styles.card}>
            <MyReports />
          </View>
        </View>
      </ScrollView>
      <TabBar current="profile" />
    </SafeAreaView>
  );
}

/** M7.3 (Q487): mobile/profile.html's row, opening "Nhắc học"; none without a goal, as the web's F3. */
function NotificationOptions() {
  const { data } = useResource((session) => requestJson(session, '/onboarding/goals/current', parseCurrentGoal));
  if (!data) return null;
  return (
    <View style={styles.column}>
      <View style={styles.card}>
        <Row icon="bell" title={REMINDER_COPY.row} detail={REMINDER_COPY.rowHint} onPress={() => router.push('/notifications')} />
      </View>
    </View>
  );
}

/** Web: `greetingName` of GET /learning/home, with its two fallbacks (page.tsx:107-109). */
function Name() {
  const { data, status, retry } = useResource((session) => requestJson(session, '/learning/home', parseLearningHome));
  // The web says "tải lại trang"; coming back to the tab is this screen's reload.
  useRefocus(retry);
  return (
    <Field label={PROFILE.name}>
      {data ? <Text style={styles.value}>{data.greetingName ?? PROFILE.noName}</Text> : status === 'loading' ? <BlockLoading /> : <Text style={styles.value}>{PROFILE.nameFailed}</Text>}
    </Field>
  );
}

/** Web: the session's user (GET /auth/me). The web fails the whole page here; this block alone says so. */
function Email() {
  const { data, status, retry } = useResource((session) => requestJson(session, '/auth/me', parseMeResponse));
  if (!data && status !== 'loading') return <ScreenState compact status={status} onRetry={retry} />;
  return (
    <Field label={PROFILE.email} divided>
      {data ? <Text style={styles.value}>{data.email}</Text> : <BlockLoading />}
    </Field>
  );
}

function Field({ label, divided, children }: { label: string; divided?: boolean; children: ReactNode }) {
  return (
    <View style={[styles.field, divided && styles.divided]}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  // Navy under the status bar like every other app-bar screen; the body keeps the canvas.
  safe: { flex: 1, backgroundColor: color.navy900 },
  appbar: { minHeight: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: color.navy900 },
  title: { color: '#ffffff', fontFamily: font.sansSemiBold, fontSize: fontSize.lg },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { flexGrow: 1, padding: space[5], gap: space[4] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  heading: { fontFamily: font.sansBold, fontSize: fontSize.base, color: color.navy900 },
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  field: { gap: 2, paddingVertical: space[3], paddingHorizontal: space[4] },
  divided: { borderTopWidth: 1, borderTopColor: semantic.borderDefault },
  label: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  value: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
});

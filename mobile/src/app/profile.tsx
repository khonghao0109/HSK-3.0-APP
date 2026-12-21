import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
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
import { makeStyles } from '../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, radius, space } from '../theme/tokens';
import { AppBar } from '../ui/app-bar';
import { Button } from '../ui/button';
import { MyReports } from '../ui/my-reports';
import { PlacementProfileSection, Row } from '../ui/placement-profile-section';
import { ProfileAi } from '../ui/profile-ai';
import { BlockLoading, ProfileConsentSwitches } from '../ui/profile-consent-switches';
import { ProfilePrivacyRights } from '../ui/profile-privacy-rights';
import { Rise } from '../ui/rise';
import { ScreenState } from '../ui/screen-state';
import { TabBar } from '../ui/tab-bar';

const SUPPORT_FOLLOW_MS = 3000;

/**
 * Tab "Hồ sơ": the web profile page below 1024px, in its order (frontend learn/profile/page.tsx:96-156).
 * Each block reads for itself, so one that fails leaves the others on screen.
 */
export default function ProfileTab() {
  const styles = useStyles();
  const session = useSession();
  const [signingOut, setSigningOut] = useState(false);
  // Q530: "Hỗ trợ" on Home opens at the requests. The blocks above load one by one and move them,
  // so it follows for as long as they may take, or until the learner touches the page. Not longer: a screen reader scrolls without a touch.
  const { section } = useLocalSearchParams<{ section?: string }>();
  const toSupport = useRef(section === 'yeu-cau-ho-tro');
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const supportY = useRef<number | null>(null);
  const showSupport = () => {
    if (toSupport.current && supportY.current !== null) scroller.current?.scrollTo({ y: supportY.current - space[4], animated: false });
  };

  useEffect(() => {
    const settled = setTimeout(() => {
      toSupport.current = false;
    }, SUPPORT_FOLLOW_MS);
    return () => clearTimeout(settled);
  }, []);

  const signOut = async () => {
    setSigningOut(true);
    // Q485: while the token still works, so the reminder email comes back; the schedule goes too.
    await stopReminders(session).catch(() => undefined);
    await session.logout();
    resetTo('/welcome');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <AppBar title={PROFILE.title} />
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
        // Again: Android stops a scroll at the end of the content it has drawn, and the section is laid out before that has grown.
        onContentSizeChange={() => requestAnimationFrame(showSupport)}
      >
        <Rise style={styles.column}>
          <View style={styles.card}>
            <Name />
            <Email />
          </View>
          <Button label={signingOut ? PROFILE.signingOut : PROFILE.signOut} variant="outline-navy" busy={signingOut} onPress={() => void signOut()} />
        </Rise>
        <Rise index={1} style={styles.column}>
          <View style={styles.card}>
            <Row icon="bookmark" title={PROFILE.savedWords} detail={PROFILE.savedWordsHelper} onPress={() => router.push('/dictionary/saved')} />
          </View>
        </Rise>
        <PlacementProfileSection index={2} />
        <NotificationOptions index={3} />
        <Rise index={4} style={styles.column}>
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
        </Rise>
        <Rise
          index={5}
          testID="support-section"
          style={styles.column}
          onLayout={({ nativeEvent }) => {
            supportY.current = nativeEvent.layout.y;
            showSupport();
          }}
        >
          <Text accessibilityRole="header" style={styles.heading}>
            {MY_REPORTS.title}
          </Text>
          <View style={styles.card}>
            <MyReports />
          </View>
        </Rise>
      </ScrollView>
      <TabBar current="profile" />
    </SafeAreaView>
  );
}

/** M7.3 (Q487): mobile/profile.html's row, opening "Nhắc học"; none without a goal, as the web's F3. */
function NotificationOptions({ index }: { index: number }) {
  const styles = useStyles();
  const { data } = useResource((session) => requestJson(session, '/onboarding/goals/current', parseCurrentGoal));
  if (!data) return null;
  return (
    <Rise index={index} style={styles.column}>
      <View style={styles.card}>
        <Row icon="bell" title={REMINDER_COPY.row} detail={REMINDER_COPY.rowHint} onPress={() => router.push('/notifications')} />
      </View>
    </Rise>
  );
}

/** Web: `greetingName` of GET /learning/home, with its two fallbacks (page.tsx:107-109). */
function Name() {
  const styles = useStyles();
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
  const styles = useStyles();
  const { data, status, retry } = useResource((session) => requestJson(session, '/auth/me', parseMeResponse));
  if (!data && status !== 'loading') return <ScreenState compact status={status} onRetry={retry} />;
  return (
    <Field label={PROFILE.email} divided>
      {data ? <Text style={styles.value}>{data.email}</Text> : <BlockLoading />}
    </Field>
  );
}

function Field({ label, divided, children }: { label: string; divided?: boolean; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={[styles.field, divided && styles.divided]}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const useStyles = makeStyles(({ semantic, card }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1 },
  content: { flexGrow: 1, padding: space[5], gap: space[4] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  heading: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  card: { ...card, borderRadius: radius.lg },
  field: { gap: 2, paddingVertical: space[3], paddingHorizontal: space[4] },
  divided: { borderTopWidth: 1, borderTopColor: semantic.borderDefault },
  label: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  value: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
}));

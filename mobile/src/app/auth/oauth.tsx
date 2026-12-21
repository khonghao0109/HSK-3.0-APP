import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { OAUTH_EXCHANGE_FAILED, oauthErrorMessage } from '../../auth/oauth-start';
import { resetTo } from '../../auth/reset-stack';
import { useSession } from '../../auth/session-context';
import { goAfterSignIn } from '../../learn/onboarding-api';
import { Button } from '../../ui/button';
import { Rise } from '../../ui/rise';
import { useAnnounce } from '../../ui/use-announce';
import { makeStyles, useTheme } from '../../theme/theme';
import { font, fontSize } from '../../theme/tokens';

/**
 * `hanlo://auth/oauth?code=…` (M2.1e, Q452): the deep link the server's return
 * page opens. The one-time code plus the binding kept in memory since the app
 * opened the browser buy a session; a link the app did not start is refused.
 */
export default function OAuthReturnScreen() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const session = useSession();
  const { code, error } = useLocalSearchParams<{ code?: string; error?: string }>();
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const usable = typeof code === 'string' && /^[A-Za-z0-9_-]{43}$/.test(code) && !!session.completeOAuth;

  const problem = failed || !usable ? (failed ? OAUTH_EXCHANGE_FAILED : oauthErrorMessage(typeof error === 'string' ? error : undefined)) : null;
  useAnnounce(problem ?? 'Đang đăng nhập…');

  useEffect(() => {
    if (started.current || !usable || typeof code !== 'string') return;
    started.current = true;
    session
      .completeOAuth?.(code)
      .then(() => goAfterSignIn(session, resetTo))
      .catch(() => setFailed(true));
  }, [code, session, usable]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        {problem ? (
          <Rise style={styles.parts}>
            <Text accessibilityRole="alert" style={styles.text}>
              {problem}
            </Text>
            <Button label="Về trang đăng nhập" onPress={() => router.replace('/sign-in')} />
          </Rise>
        ) : (
          <View style={styles.parts}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <ActivityIndicator testID="oauth-busy" color={semantic.actionPrimary} />
            </View>
            <Text style={styles.text}>
              Đang đăng nhập…
            </Text>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, justifyContent: 'center', padding: 24 },
  parts: { gap: 16 },
  text: { fontFamily: font.sans, fontSize: fontSize.base, color: semantic.textStrong, textAlign: 'center' },
}));

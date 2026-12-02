import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { parseErrorEnvelope, parseMeResponse } from '../api/auth-contract';
import { requestErrorMessage } from '../auth/auth-messages';
import { ApiError } from '../auth/session';
import { useSession } from '../auth/session-context';
import { color, fontSize, LEARNER_MAX_WIDTH, semantic, space } from '../theme/tokens';
import { ErrorAlert } from '../ui/alert';
import { Button } from '../ui/button';

/**
 * shortcut: placeholder home for M7.7a only (email from GET /auth/me + sign-out);
 * the real learner home, onboarding and path arrive with M7.7b.
 * `/auth/me` returns `{ id, email, role }` without `name`, so only the email shows.
 */
export default function HomePlaceholderScreen() {
  const session = useSession();
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await session.request('/auth/me');
        const body: unknown = await response.json().catch(() => null);
        if (!active) return;
        if (response.ok) setEmail(parseMeResponse(body).email);
        else if (response.status !== 401) {
          // 401 here means the session already moved to "expired" and the layout redirects.
          setError(requestErrorMessage(new ApiError(response.status, parseErrorEnvelope(body)?.code ?? null)));
        }
      } catch (caught) {
        if (active) setError(requestErrorMessage(caught));
      }
    })();
    return () => {
      active = false;
    };
  }, [session]);

  async function signOut() {
    setSigningOut(true);
    await session.logout();
    router.replace('/welcome');
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.screen}>
        <Text accessibilityRole="header" style={styles.title}>
          Hán Lộ
        </Text>
        <Text style={styles.label}>Bạn đang đăng nhập bằng</Text>
        <Text style={styles.email}>{email ?? '…'}</Text>
        <ErrorAlert message={error} />
        <View style={styles.actions}>
          <Button
            label={signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
            variant="outline-navy"
            disabled={signingOut}
            onPress={() => void signOut()}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  screen: { flex: 1, width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: space[6] },
  title: { fontFamily: 'serif', fontWeight: '700', fontSize: fontSize.xxl, color: color.navy900 },
  label: { marginTop: space[6], fontSize: fontSize.md, color: semantic.textMuted },
  email: { marginTop: space[1], fontSize: fontSize.lg, fontWeight: '600', color: semantic.textStrong },
  actions: { marginTop: space[8] },
});

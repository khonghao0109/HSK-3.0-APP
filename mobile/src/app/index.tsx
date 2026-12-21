import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { AUTH_MESSAGES } from '../auth/auth-messages';
import { useSession } from '../auth/session-context';
import { goAfterSignIn } from '../learn/onboarding-api';
import { makeStyles, useTheme } from '../theme/theme';
import { font, space } from '../theme/tokens';
import { Button } from '../ui/button';
import { Rise } from '../ui/rise';

/** Start-up: stored refresh token → refresh → home; none or refused → welcome. */
export default function StartScreen() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const session = useSession();
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    session.restore().then((result) => {
      if (!active) return;
      if (result === 'signed-in') void goAfterSignIn(session, (path) => router.replace(path));
      else if (result === 'signed-out') router.replace('/welcome');
      else setUnavailable(true);
    }, () => {
      if (active) setUnavailable(true);
    });
    return () => {
      active = false;
    };
  }, [session, attempt]);

  return (
    <View style={styles.screen}>
      {unavailable ? (
        <Rise style={styles.parts}>
          <Text accessibilityRole="alert" style={styles.text}>
            {AUTH_MESSAGES.network}
          </Text>
          <Button
            label="Thử lại"
            onPress={() => {
              setUnavailable(false);
              setAttempt((value) => value + 1);
            }}
          />
        </Rise>
      ) : (
        <ActivityIndicator accessibilityLabel="Đang tải" color={semantic.actionPrimary} />
      )}
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  screen: { flex: 1, justifyContent: 'center', padding: space[6], backgroundColor: semantic.surfaceCanvas },
  parts: { gap: space[4] },
  text: { color: semantic.textStrong, fontFamily: font.sans, fontSize: 16, textAlign: 'center' },
}));

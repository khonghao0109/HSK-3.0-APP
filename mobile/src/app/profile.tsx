import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { requestJson } from '../api/client';
import { parseMeResponse } from '../api/auth-contract';
import { resetTo } from '../auth/reset-stack';
import { useSession } from '../auth/session-context';
import { useResource } from '../learn/use-resource';
import { font, fontSize, semantic } from '../theme/tokens';
import { Button } from '../ui/button';
import { ComingSoonTab } from '../ui/coming-soon';
import { PlacementProfileSection } from '../ui/placement-profile-section';

/**
 * shortcut: the profile screens come later in M7.7c; this tab has "Xếp trình độ" and the account
 * area (email from GET /auth/me + "Đăng xuất") under the "sắp có" state.
 */
export default function ProfileTab() {
  const session = useSession();
  const { data } = useResource((s) => requestJson(s, '/auth/me', parseMeResponse));
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async () => {
    setSigningOut(true);
    await session.logout();
    resetTo('/welcome');
  };

  return (
    <ComingSoonTab tab="profile" title="Hồ sơ" icon="user" above={<PlacementProfileSection />}>
      {data ? <Text style={styles.email}>{data.email}</Text> : null}
      <Button
        label={signingOut ? 'Đang đăng xuất…' : 'Đăng xuất'}
        variant="outline-navy"
        disabled={signingOut}
        onPress={() => void signOut()}
      />
    </ComingSoonTab>
  );
}

const styles = StyleSheet.create({
  email: { width: '100%', textAlign: 'center', fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
});

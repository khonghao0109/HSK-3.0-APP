/** The optional consents of Hồ sơ (web `optional-consent-switches.tsx`, Q190/Q361): the choice is only recorded (Q200). */
import { useRef, useState } from 'react';
import { Animated, Pressable, Switch, Text, View } from 'react-native';

import { requestJson } from '../api/client';
import { parseUserConsents } from '../api/consent-contract';
import { parseOptionalConsent, type OptionalConsentType } from '../api/privacy-contract';
import { useSession } from '../auth/session-context';
import { useRefocus } from '../learn/use-refocus';
import { useResource } from '../learn/use-resource';
import { CONSENT_SWITCHES, switchError, SWITCHES_UNAVAILABLE } from '../profile/profile-model';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, motion, space } from '../theme/tokens';
import { ErrorAlert } from './alert';
import { STATE_TEXT } from './screen-state';
import { useAnnounce } from './use-announce';
import { between, usePulse } from './use-motion';

/** One block of Hồ sơ still on its way: the web page has no loading text, so only the app's label for screen readers. */
export function BlockLoading() {
  const styles = useStyles();
  const breath = usePulse(motion.skeleton);
  return (
    <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={STATE_TEXT.loading} accessibilityState={{ busy: true }} style={[styles.loading, { opacity: between(breath, 1, 0.5) }]}>
      <View style={styles.skeleton} />
    </Animated.View>
  );
}

export function ProfileConsentSwitches() {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const session = useSession();
  const { data, status, retry, discard, setData } = useResource((s) => requestJson(s, '/users/me/consents', parseUserConsents));
  // A ref: two taps in one frame both see the same state, and only one may write.
  const saving = useRef<Partial<Record<OptionalConsentType, boolean>>>({});
  const [busy, setBusy] = useState<Partial<Record<OptionalConsentType, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<OptionalConsentType, string | null>>>({});
  // The web says "tải lại trang"; coming back to the tab is this screen's reload. Not over a write on its way.
  useRefocus(() => {
    if (!Object.values(saving.current).some(Boolean)) retry();
  });

  useAnnounce(!data && status !== 'loading' ? SWITCHES_UNAVAILABLE : null);

  const show = (type: OptionalConsentType, granted: boolean) =>
    setData((before) => before && { ...before, optional: [...before.optional.filter((entry) => entry.type !== type), { type, granted }] });

  /** Web SW:66-95: shown at once, one write per switch, and back to what the server has when it refuses. */
  const change = async (type: OptionalConsentType, granted: boolean, server: boolean) => {
    if (saving.current[type]) return;
    saving.current[type] = true;
    // A read still on its way was taken before this write.
    discard();
    setBusy((now) => ({ ...now, [type]: true }));
    setErrors((now) => ({ ...now, [type]: null }));
    show(type, granted);
    try {
      const saved = await requestJson(session, `/users/me/consents/optional/${type}`, parseOptionalConsent, { method: 'PUT', body: { granted } });
      show(type, saved.granted);
    } catch (error) {
      show(type, server);
      setErrors((now) => ({ ...now, [type]: switchError(error) }));
    } finally {
      saving.current[type] = false;
      setBusy((now) => ({ ...now, [type]: false }));
    }
  };

  if (!data) {
    return (
      <View style={styles.row}>
        {status === 'loading' ? (
          <BlockLoading />
        ) : (
          // No guessed switches (web SW:58-64).
          <Text style={styles.hint}>
            {SWITCHES_UNAVAILABLE}
          </Text>
        )}
      </View>
    );
  }
  return (
    <View>
      {CONSENT_SWITCHES.map(({ type, name, hint }) => {
        // On only when the server says so (web legal-documents-service.ts:42-52).
        const on = data.optional.some((entry) => entry.type === type && entry.granted);
        return (
          <View key={type} style={styles.row}>
            {/* The line takes the finger: the Android switch has no hitSlop and is under 44 high. Not an element itself: the switch stays the one control read out. */}
            <Pressable accessible={false} style={styles.line} onPress={() => void change(type, !on, on)}>
              <View style={styles.text}>
                <Text style={styles.name}>{name}</Text>
                <Text style={styles.hint}>{hint}</Text>
              </View>
              <Switch
                accessibilityRole="switch"
                accessibilityLabel={name}
                accessibilityHint={hint}
                accessibilityState={{ checked: on, busy: !!busy[type] }}
                value={on}
                onValueChange={(granted) => void change(type, granted, on)}
                trackColor={{ true: semantic.trackOn, false: semantic.trackOff }}
                thumbColor={color.paper}
                ios_backgroundColor={semantic.trackOff}
              />
            </Pressable>
            <ErrorAlert message={errors[type] ?? null} />
          </View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  loading: { minHeight: 24, justifyContent: 'center' },
  skeleton: { height: 14, width: '60%', borderRadius: 6, backgroundColor: semantic.borderDefault },
  row: { minHeight: 64, justifyContent: 'center', paddingVertical: space[3], paddingHorizontal: space[4], borderBottomWidth: 1, borderBottomColor: semantic.borderDefault },
  line: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH },
  // Wraps under large text; the switch keeps its place at the end.
  text: { flex: 1, gap: 2 },
  name: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  hint: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 18, color: semantic.textMuted },
}));

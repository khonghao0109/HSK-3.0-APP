import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Text, View, type TextInputInstance } from 'react-native';
import { PressScale } from '../ui/press-scale';
import { makeStyles } from '../theme/theme';

import type { CurrentLegalDocument } from '../api/auth-contract';
import { fetchCurrentLegalDocuments } from '../api/legal';
import { AUTH_MESSAGES, isValidEmail, registerErrorMessage } from '../auth/auth-messages';
import { startOAuth } from '../auth/oauth-start';
import { resetTo } from '../auth/reset-stack';
import { useSession } from '../auth/session-context';
import { goAfterSignIn } from '../learn/onboarding-api';
import { getApiBaseUrl } from '../config';
import { fontSize, MIN_TOUCH, font } from '../theme/tokens';
import { ErrorAlert } from '../ui/alert';
import { AuthScreen, LegalLinks, useAuthStyles } from '../ui/auth-chrome';
import { Button } from '../ui/button';
import { TextField } from '../ui/text-field';

const NEW_PASSWORD_MIN_LENGTH = 8; // Q360, docs/api/api.md A.2

/** docs/ui_reference/mobile/sign-up.html; consent checkbox as on the web (Q188). */
export default function SignUpScreen() {
  const styles = useStyles();
  const authStyles = useAuthStyles();
  const session = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [legalDocuments, setLegalDocuments] = useState<CurrentLegalDocument[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<'email' | 'password' | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const passwordRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    let active = true;
    // On failure the list stays empty; if a version is required the backend answers
    // LEGAL_CONSENT_REQUIRED and the screen asks the learner to reopen it.
    fetchCurrentLegalDocuments(getApiBaseUrl())
      .then((documents) => active && setLegalDocuments(documents))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const consentRequired = legalDocuments.length > 0;

  async function submit() {
    if (submitting.current) return;
    setError(null);
    setInvalid(null);
    if (!isValidEmail(email)) {
      setInvalid('email');
      setError(AUTH_MESSAGES.invalidEmail);
      return;
    }
    if (password.length < NEW_PASSWORD_MIN_LENGTH) {
      setInvalid('password');
      setError(AUTH_MESSAGES.shortNewPassword);
      return;
    }
    if (consentRequired && !agreed) {
      setError(AUTH_MESSAGES.acceptLegal);
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      await session.register({
        email,
        password,
        acceptedDocuments: legalDocuments.map(({ type, version, sha256 }) => ({ type, version, sha256 })),
      });
      await goAfterSignIn(session, resetTo);
    } catch (caught) {
      setError(registerErrorMessage(caught));
      if (caught instanceof Error && 'status' in caught && caught.status === 409) setInvalid('email');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  const toggleAgreed = () => setAgreed((value) => !value);
  // The sentence is no PressScale, so TalkBack hears the flip here, as the checkbox says it.
  const agreeBySentence = () => {
    setAgreed(!agreed);
    if (Platform.OS === 'android') AccessibilityInfo.announceForAccessibility(agreed ? 'Đã bỏ chọn' : 'Đã chọn');
  };
  const consent = consentRequired ? (
    // The links stay outside the checkbox: a screen reader cannot reach inside one element (MB-02).
    <View style={styles.consent}>
      <PressScale
        accessibilityRole="checkbox"
        accessibilityState={{ checked: agreed, disabled: pending }}
        accessibilityLabel="Tôi đã đọc và đồng ý với Điều khoản sử dụng và Chính sách bảo mật"
        disabled={pending}
        onPress={toggleAgreed}
        hitSlop={{ top: 11, bottom: 11, left: 11, right: 11 }}
        style={[styles.box, agreed && styles.boxChecked]}
      >
        {agreed ? <Text style={styles.tick}>✓</Text> : null}
      </PressScale>
      <Text style={styles.consentText}>
        <Text onPress={pending ? undefined : agreeBySentence}>Tôi đã đọc và đồng ý với </Text>
        <LegalLinks />
      </Text>
    </View>
  ) : undefined;

  return (
    <AuthScreen
      subtitle="Tạo tài khoản để bắt đầu học"
      terms={consent}
      onSocial={(provider) =>
        startOAuth(session, provider, {
          intent: 'signup',
          consented: !consentRequired || agreed,
          acceptedDocuments: legalDocuments.map(({ type, version, sha256 }) => ({ type, version, sha256 })),
        })
      }
    >
      <View style={authStyles.form}>
        <TextField
          label="Email"
          icon="mail"
          value={email}
          onChangeText={setEmail}
          placeholder="Nhập email của bạn"
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          invalid={invalid === 'email'}
          editable={!pending}
        />
        <View style={authStyles.gap}>
          <TextField
            ref={passwordRef}
            label="Mật khẩu"
            icon="lock"
            value={password}
            onChangeText={setPassword}
            placeholder="Nhập mật khẩu"
            secure
            autoComplete="new-password"
            textContentType="newPassword"
            invalid={invalid === 'password'}
            editable={!pending}
          />
        </View>
        <ErrorAlert message={error} />
        <View style={authStyles.submit}>
          <Button
            label={pending ? 'Đang tạo tài khoản…' : 'Tạo tài khoản'}
            busy={pending}
            disabled={consentRequired && !agreed}
            onPress={() => void submit()}
          />
        </View>
      </View>
    </AuthScreen>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  consent: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 34, minHeight: MIN_TOUCH },
  box: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: semantic.borderControl,
    backgroundColor: semantic.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: { backgroundColor: semantic.actionPrimary, borderColor: semantic.actionPrimary },
  tick: { color: semantic.onAction, fontSize: 14, fontFamily: font.sansBold },
  consentText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 20, color: semantic.textMuted },
}));

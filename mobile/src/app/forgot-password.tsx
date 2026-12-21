import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Text, View } from 'react-native';

import { requestPasswordReset } from '../api/password-reset';
import { AUTH_MESSAGES, isValidEmail, requestErrorMessage } from '../auth/auth-messages';
import { normalizeEmail } from '../auth/session';
import { getApiBaseUrl } from '../config';
import { makeStyles, useTheme } from '../theme/theme';
import { font } from '../theme/tokens';
import { ErrorAlert } from '../ui/alert';
import { AuthFrame, useAuthStyles } from '../ui/auth-chrome';
import { Button } from '../ui/button';
import { Icon } from '../ui/icon';
import { focusForScreenReader } from '../ui/screen-reader-focus';
import { Rise } from '../ui/rise';
import { TextField } from '../ui/text-field';

/** docs/ui_reference/mobile/forgot-password.html; the link in the email opens the web's /reset-password (Q530). */
export default function ForgotPasswordScreen() {
  const styles = useStyles();
  const authStyles = useAuthStyles();
  const { semantic } = useTheme();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const sentTitle = useRef<ComponentRef<typeof Text>>(null);
  // The pressed button is gone: the screen reader goes to the new heading, as on the web.
  useEffect(() => (sentTo === null ? undefined : focusForScreenReader(sentTitle.current)), [sentTo]);

  async function submit(address = email) {
    if (submitting.current) return;
    setError(null);
    setInvalid(false);
    if (!isValidEmail(address)) {
      setInvalid(true);
      setError(AUTH_MESSAGES.invalidEmail);
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      await requestPasswordReset(getApiBaseUrl(), address);
      setSentTo(normalizeEmail(address));
    } catch (caught) {
      setError(requestErrorMessage(caught));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  if (sentTo !== null) {
    return (
      <AuthFrame fallback="/sign-in">
        <Rise key="sent">
          <View style={styles.icon}>
            <Icon name="mail" size={32} strokeWidth={1.8} color={semantic.textBrand} />
          </View>
          <Text ref={sentTitle} accessibilityRole="header" style={authStyles.title}>
            Kiểm tra email của bạn
          </Text>
          <Text style={authStyles.subtitle}>
            Nếu <Text style={styles.strong}>{sentTo}</Text> có tài khoản Hán Lộ, chúng tôi đã gửi liên kết đặt lại mật khẩu. Liên kết có hiệu lực trong 30 phút.
          </Text>
          <Text style={authStyles.subtitle}>Mở liên kết trong email để đặt mật khẩu mới.</Text>
          <View style={styles.actions}>
            <Button label="Về đăng nhập" onPress={() => router.dismissTo('/sign-in')} />
          </View>
        </Rise>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame fallback="/sign-in">
      <Rise>
        <Text accessibilityRole="header" style={authStyles.title}>
          Quên mật khẩu
        </Text>
        <Text style={authStyles.subtitle}>Nhập email đã đăng ký. Chúng tôi sẽ gửi liên kết để bạn đặt mật khẩu mới.</Text>
      </Rise>
      <Rise index={1}>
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
            returnKeyType="send"
            // Return can arrive before the last keystroke has rendered: send what the field holds.
            onSubmitEditing={(event) => void submit(event.nativeEvent.text)}
            invalid={invalid}
            editable={!pending}
          />
          <ErrorAlert message={error} />
          <View style={authStyles.submit}>
            <Button label="Gửi liên kết" busy={pending} onPress={() => void submit()} />
          </View>
        </View>
      </Rise>
    </AuthFrame>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  // `.auth-result__icon`, `.auth__actions` of m01.css.
  icon: { width: 64, height: 64, marginTop: 24, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: semantic.surfaceFaint },
  strong: { fontFamily: font.sansSemiBold, color: semantic.textStrong },
  actions: { marginTop: 32 },
}));

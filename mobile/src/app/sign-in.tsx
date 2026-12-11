import { useRef, useState } from 'react';
import { Pressable, Text, View, type TextInputInstance } from 'react-native';

import { AUTH_MESSAGES, isValidEmail, loginErrorMessage } from '../auth/auth-messages';
import { startOAuth } from '../auth/oauth-start';
import { resetTo } from '../auth/reset-stack';
import { useSession } from '../auth/session-context';
import { goAfterSignIn } from '../learn/onboarding-api';
import { ErrorAlert } from '../ui/alert';
import { AuthScreen, authStyles } from '../ui/auth-chrome';
import { Button } from '../ui/button';
import { TextField } from '../ui/text-field';

/** docs/ui_reference/mobile/sign-in.html */
export default function SignInScreen() {
  const session = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<'email' | 'password' | null>(null);
  const [pending, setPending] = useState(false);
  const [forgotNote, setForgotNote] = useState(false);
  const submitting = useRef(false);
  const passwordRef = useRef<TextInputInstance>(null);

  async function submit(secret = password) {
    if (submitting.current) return;
    setError(null);
    setInvalid(null);
    if (!isValidEmail(email)) {
      setInvalid('email');
      setError(AUTH_MESSAGES.invalidEmail);
      return;
    }
    if (secret.length < 6) {
      setInvalid('password');
      setError(AUTH_MESSAGES.shortPassword);
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      await session.login({ email, password: secret });
      await goAfterSignIn(session, resetTo);
    } catch (caught) {
      setError(loginErrorMessage(caught));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <AuthScreen
      subtitle="Đăng nhập để tiếp tục học"
      onSocial={(provider) => startOAuth(session, provider, { intent: 'signin' })}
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
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            // Return can arrive before the last keystroke has rendered: send what the field holds.
            onSubmitEditing={(event) => void submit(event.nativeEvent.text)}
            invalid={invalid === 'password'}
            editable={!pending}
          />
        </View>
        {/* shortcut: forgot-password screens come with M7.7b; the link only says so for now. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quên mật khẩu?"
          onPress={() => setForgotNote(true)}
          style={authStyles.forgot}
        >
          <Text style={authStyles.forgotText}>Quên mật khẩu?</Text>
        </Pressable>
        {forgotNote ? (
          <Text accessibilityLiveRegion="polite">Tính năng sắp ra mắt.</Text>
        ) : null}
        <ErrorAlert message={error} />
        <View style={{ marginTop: 14 }}>
          <Button
            label={pending ? 'Đang đăng nhập…' : 'Đăng nhập'}
            disabled={pending}
            onPress={() => void submit()}
          />
        </View>
      </View>
    </AuthScreen>
  );
}

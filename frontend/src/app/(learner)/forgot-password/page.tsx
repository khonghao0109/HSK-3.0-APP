import type { Metadata } from 'next';

import { ForgotPasswordForm } from '@/features/learner-account-recovery/forgot-password-form';
import {
  LearnerAuthFrame,
  serverAuthTheme,
} from '@/features/learner-auth/learner-auth-frame';
import { LearnerAuthBackLink } from '@/features/learner-auth/learner-web-auth-chrome';

export const metadata: Metadata = {
  title: 'Quên mật khẩu',
};

export default async function ForgotPasswordPage() {
  return (
    <LearnerAuthFrame theme={await serverAuthTheme()} art="safe">
      <LearnerAuthBackLink />
      <ForgotPasswordForm />
    </LearnerAuthFrame>
  );
}

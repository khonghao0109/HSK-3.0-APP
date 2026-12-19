import type { Metadata } from 'next';

import { ResetPasswordFlow } from '@/features/learner-account-recovery/reset-password-flow';
import {
  LearnerAuthFrame,
  serverAuthTheme,
} from '@/features/learner-auth/learner-auth-frame';
import { LearnerAuthBackLink } from '@/features/learner-auth/learner-web-auth-chrome';

export const metadata: Metadata = {
  title: 'Đặt lại mật khẩu',
};

export default async function ResetPasswordPage() {
  return (
    <LearnerAuthFrame theme={await serverAuthTheme()} art="safe">
      <LearnerAuthBackLink />
      <ResetPasswordFlow />
    </LearnerAuthFrame>
  );
}

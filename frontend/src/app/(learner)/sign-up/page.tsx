import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { LearnerRegisterForm } from '@/features/learner-auth/learner-register-form';
import {
  LearnerAuthArtTall,
  LearnerAuthNav,
  LearnerAuthSwitch,
} from '@/features/learner-auth/learner-web-auth-chrome';
import { getServerLearnerSession } from '@/features/learner-auth/server-learner-session';
import type { CurrentLegalDocument } from '@/features/legal/legal-documents';
import { getCurrentLegalDocuments } from '@/features/legal/legal-documents-service';

export const metadata: Metadata = {
  title: 'Tạo tài khoản',
};

export default async function LearnerSignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ oauth?: string | string[] }>;
}) {
  const { oauth } = await searchParams;
  const session = await getServerLearnerSession();
  if (session.state === 'learner') {
    redirect('/learn');
  }

  // M1.7b2 (Q188): the versions the checkbox accepts. If the read fails the
  // checkbox still shows; the backend then answers LEGAL_CONSENT_REQUIRED
  // and the form asks to reload. B2a: the failure is logged (status only).
  let legalDocuments: CurrentLegalDocument[] = [];
  let legalReadFailed = false;
  try {
    legalDocuments = await getCurrentLegalDocuments();
  } catch (error: unknown) {
    legalReadFailed = true;
    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? (error as { status?: unknown }).status
        : undefined;
    console.error('[sign-up] current legal versions read failed', {
      status: typeof status === 'number' ? status : 'network',
    });
  }

  return (
    // Public web frame (M2.10c, Q81); no box below 1024px.
    <div className="w-public">
      <LearnerAuthNav />
      <main className="app auth">
        {/* Left column of the sample's `.w-auth__form`; `display: contents`
            below 1024px, so the mobile flow keeps its own flex items. */}
        <div className="w-public w-auth__form">
          <Link
            className="icon-btn auth__back m-only"
            href="/"
            aria-label="Quay lại"
          >
            <svg className="icon" aria-hidden="true">
              <use href="#i-arrow-left" />
            </svg>
          </Link>
          <h1 className="auth__title">
            Chào mừng đến với <span>Hán Lộ</span>
          </h1>
          <p className="auth__subtitle">Tạo tài khoản để bắt đầu học</p>

          <LearnerRegisterForm
            legalDocuments={legalDocuments}
            legalReadFailed={legalReadFailed}
            oauthError={typeof oauth === 'string' ? oauth : undefined}
            switchLink={<LearnerAuthSwitch target="sign-in" />}
          />
        </div>
        <LearnerAuthArtTall />
      </main>
    </div>
  );
}

import type { Metadata } from 'next';

import { LegalPage } from '@/features/legal/legal-page';

export const metadata: Metadata = {
  title: 'Điều khoản sử dụng',
};

export default function TermsPage() {
  return <LegalPage type="terms" />;
}

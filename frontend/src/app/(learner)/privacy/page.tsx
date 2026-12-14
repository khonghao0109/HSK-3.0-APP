import type { Metadata } from 'next';

import { LegalPage } from '@/features/legal/legal-page';

export const metadata: Metadata = {
  title: 'Chính sách bảo mật',
};

/** Public and static: the AI section is shown to everyone (Q444), no `/ai/status`. */
export default function PrivacyPage() {
  return <LegalPage type="privacy" />;
}

import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import './styles.css';

export const metadata: Metadata = {
  title: {
    default: 'Hán Lộ',
    template: '%s',
  },
  description: 'Con đường chinh phục tiếng Trung',
};

export default async function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  // Per-request CSP nonces require request-time rendering so Next.js can
  // propagate the nonce to framework and page scripts.
  await connection();

  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}

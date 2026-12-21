import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import { serverEnv } from '@/lib/config/server-env';

import './styles.css';

export const metadata: Metadata = {
  title: {
    default: 'Hán Lộ',
    template: '%s',
  },
  description: 'Con đường chinh phục tiếng Trung',
  // Q552: absolute URLs for the share images.
  metadataBase: new URL(serverEnv.APP_ORIGIN),
};

// Q552: the browser bar takes the page background, light or dark.
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7fcfa' },
    { media: '(prefers-color-scheme: dark)', color: '#0a1a1c' },
  ],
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

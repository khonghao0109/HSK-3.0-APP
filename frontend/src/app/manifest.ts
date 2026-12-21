import type { MetadataRoute } from 'next';

/** Q552: install name, colours and icon of the web app, in the mint tones. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Hán Lộ — Con đường chinh phục tiếng Trung',
    short_name: 'Hán Lộ',
    description: 'Con đường chinh phục tiếng Trung',
    lang: 'vi',
    start_url: '/learn',
    display: 'standalone',
    background_color: '#f7fcfa',
    theme_color: '#067a60',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}

import { ImageResponse } from 'next/og';

import { HAN_LO_STROKES } from './han-lo-strokes';

/** Size of the OG and Twitter cards (Q552). */
export const shareImageSize = { width: 1200, height: 630 };
export const shareImageAlt = 'Hán Lộ — Con đường chinh phục tiếng Trung';

/**
 * The share card of every page: mint background, the name, the line under it
 * and 汉路 drawn from stroke paths (the bundled image font has no Chinese).
 */
export function shareImage() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '0 96px',
        position: 'relative',
        background:
          'linear-gradient(135deg, #f7fcfa 0%, #e3f2ec 60%, #cfe5dc 100%)',
        color: '#0b1c46',
      }}
    >
      <div
        style={{
          width: 120,
          height: 12,
          marginBottom: 40,
          borderRadius: 6,
          background: '#067a60',
        }}
      />
      <div style={{ fontSize: 112, fontWeight: 600, lineHeight: 1.1 }}>
        Hán Lộ
      </div>
      <div style={{ marginTop: 24, fontSize: 48, color: '#2a2f45' }}>
        Con đường chinh phục tiếng Trung
      </div>
      <div style={{ marginTop: 48, fontSize: 32, color: '#067a60' }}>
        HSK 2.0 · HSK 3.0 · Thi thử · Ôn tập
      </div>
      <svg
        width="400"
        height="200"
        viewBox="0 0 2048 1024"
        style={{ position: 'absolute', right: 72, bottom: 96 }}
      >
        <g transform="scale(1 -1) translate(0 -900)" fill="#067a60">
          {HAN_LO_STROKES['汉'].map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g
          transform="translate(1024 0) scale(1 -1) translate(0 -900)"
          fill="#0c9379"
        >
          {HAN_LO_STROKES['路'].map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </svg>
    </div>,
    shareImageSize,
  );
}

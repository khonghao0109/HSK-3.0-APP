import { useId } from 'react';

/** Where the paper falls: centre, turn and colour, measured on the mockup. */
const PAPER = [
  [111, 8, 48, 'fast'],
  [92, 30.5, 48, 'ink'],
  [70, 48, 40, 'gold'],
  [91, 70, -40, 'gold'],
  [224, 23, -42, 'accent'],
  [254.5, 35, -42, 'fast'],
  [242, 56.5, 40, 'gold'],
  [221, 76.5, 40, 'fast'],
] as const;

/**
 * The art of the mockup (placement-hero.png) drawn again: the picture had a
 * cream background and "HSK 3" in the shield, so it fitted neither the dark
 * theme (Q548) nor another level. The colours are in
 * learner-placement-result.css; SVG attributes only, as the CSP allows no
 * inline style. Decorative, the heading says the level.
 */
export function PlacementHeroBadge({ rung }: { rung: number | null }) {
  const mist = useId();
  return (
    <svg
      className="prx-hero__art"
      viewBox="0 0 316 136"
      width={316}
      height={136}
      aria-hidden="true"
    >
      <linearGradient id={mist} x2="0" y2="1">
        <stop className="prx-art__mist" />
        <stop className="prx-art__mist" offset="1" stopOpacity="0" />
      </linearGradient>
      <g fill={`url(#${mist})`}>
        <path d="M0 110 24 97 50 79Q58 75 66 80L86 98 110 118L130 136H0Z" />
        <path d="M196 136 240 88 262 67Q273 57 284 66L316 88V136Z" />
        <path d="M62 126 84 114Q92 110 100 115L130 136H50Z" />
        <path d="M214 136 284 100Q300 90 316 95V136Z" />
      </g>
      {PAPER.map(([x, y, turn, colour]) => (
        <rect
          key={x}
          className={`prx-art__${colour}`}
          x={x - 3.5}
          y={y - 1.75}
          width={7}
          height={3.5}
          rx={1}
          transform={`rotate(${String(turn)} ${String(x)} ${String(y)})`}
        />
      ))}
      <path
        className="prx-art__gold"
        d="M100 101 118 92 131 106 107 118 109.5 107ZM211 101 193 92 180 106 204 118 201.5 107Z"
      />
      <path
        className="prx-art__fold"
        d="M112 93 119 90 131 106 122 109ZM199 93 192 90 180 106 189 109Z"
      />
      <path
        className="prx-art__gold"
        d="M151 19.6Q155.6 17.6 160.2 19.6L194 35Q198.6 37.4 198.6 43V77C198.6 97 182 108.5 155.6 118.6 129.2 108.5 112.6 97 112.6 77V43Q112.6 37.4 117.2 35Z"
      />
      <path
        className="prx-art__face"
        d="M155.6 25.8 192.4 44.2V78C191.5 93 178 101.5 155.6 111.3 133.5 101.5 119.8 93 119 78V44.2Z"
      />
      <g className="prx-art__text" textAnchor="middle">
        <text x="155.6" y="56" fontSize="16">
          HSK
        </text>
        <text x="155.6" y="97" fontSize="45">
          {rung}
        </text>
      </g>
    </svg>
  );
}

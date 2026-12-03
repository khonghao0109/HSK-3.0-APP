/**
 * The mockup art (placement-hero.png) has "HSK 3" drawn into the shield, so a
 * result for any other level would contradict its own heading. The shield
 * face is repainted and the recommended level written on it. SVG attributes
 * only: the CSP needs no inline style. Decorative, the heading says the level.
 */
export function PlacementHeroBadge({ rung }: { rung: number | null }) {
  return (
    <svg
      className="prx-hero__art"
      viewBox="0 0 316 136"
      width={316}
      height={136}
      aria-hidden="true"
    >
      <image
        href="/images/learner/placement-hero.png"
        width={316}
        height={136}
      />
      {/* Face of the shield, measured on the PNG. */}
      <path
        fill="#10a487"
        d="M155.6 25.8 192.4 44.2V78C191.5 93 178 101.5 155.6 111.3 133.5 101.5 119.8 93 119 78V44.2Z"
      />
      <g fill="#fff" fontWeight="700" textAnchor="middle">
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

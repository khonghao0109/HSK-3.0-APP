import { useId } from 'react';

import { PLACEMENT_SKILL_LABELS } from './placement-model';
import {
  skillPercent,
  skillSummary,
  type PlacementResult,
} from './placement-result-model';

const TITLE = 'Tỉ lệ đúng theo kỹ năng';
const CENTER_X = 160;
const CENTER_Y = 150;
const RADIUS = 96;
const LABEL_RADIUS = RADIUS + 28;
const RINGS = [0.25, 0.5, 0.75, 1];

/**
 * Q372: one axis per asked skill, no fixed five (mẫu
 * mobile/placement-result.html .radar). Geometry lives in SVG attributes, so
 * the CSP needs no inline style. With fewer than three axes a polygon grid
 * would collapse to a line, so the rings are circles.
 */
export function PlacementRadar({
  skills,
}: {
  skills: PlacementResult['skills'];
}) {
  const titleId = useId();
  const descId = useId();
  const point = (index: number, radius: number) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / skills.length;
    return {
      x: Number((CENTER_X + radius * Math.cos(angle)).toFixed(1)),
      y: Number((CENTER_Y + radius * Math.sin(angle)).toFixed(1)),
    };
  };
  const points = (list: Array<{ x: number; y: number }>) =>
    list.map(({ x, y }) => `${String(x)},${String(y)}`).join(' ');
  const data = skills.map((skill, index) =>
    point(index, (RADIUS * skillPercent(skill)) / 100),
  );

  return (
    <svg
      className="prx-radar"
      viewBox="0 6 320 292"
      role="img"
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <title id={titleId}>{TITLE}</title>
      <desc id={descId}>{skillSummary(skills)}</desc>
      <g className="prx-radar__grid">
        {RINGS.map((ring) =>
          skills.length >= 3 ? (
            <polygon
              key={ring}
              points={points(skills.map((_, i) => point(i, RADIUS * ring)))}
            />
          ) : (
            <circle key={ring} cx={CENTER_X} cy={CENTER_Y} r={RADIUS * ring} />
          ),
        )}
        {skills.map((skill, index) => {
          const end = point(index, RADIUS);
          return (
            <line
              key={skill.skill}
              x1={CENTER_X}
              y1={CENTER_Y}
              x2={end.x}
              y2={end.y}
            />
          );
        })}
      </g>
      <polygon className="prx-radar__area" points={points(data)} />
      {skills.map((skill, index) => {
        const dot = data[index]!;
        const label = point(index, LABEL_RADIUS);
        return (
          <g key={skill.skill}>
            <circle className="prx-radar__dot" cx={dot.x} cy={dot.y} r={4} />
            <text x={label.x} y={label.y - 4}>
              {PLACEMENT_SKILL_LABELS[skill.skill]}
            </text>
            <text className="prx-radar__value" x={label.x} y={label.y + 14}>
              {`${String(skill.correct)}/${String(skill.answered)}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

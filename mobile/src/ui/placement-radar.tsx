/**
 * Q372: one axis per skill asked (mockup mobile/placement-result.html `.radar`, web placement-radar).
 * With fewer than three axes a polygon grid would collapse to a line, so the rings are circles.
 */
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, G, Line, Polygon, Text as SvgText } from 'react-native-svg';

import type { PlacementResult } from '../api/placement-result-contract';
import { SKILL_LABELS } from '../placement/placement-model';
import { radarPoint, RADAR_CENTRE, skillLine, skillPercent, skillSummary } from '../placement/placement-result-model';
import { color, font } from '../theme/tokens';

const RADIUS = 96;
const LABEL_RADIUS = RADIUS + 28;
const RINGS = [0.25, 0.5, 0.75, 1];
const GRID = '#d9dee6';
// SVG text does not follow Dynamic Type: past this font scale the scores are written under the drawing.
const LARGE_TEXT = 1.2;
const [CX, CY] = RADAR_CENTRE;

export function PlacementRadar({ skills }: { skills: PlacementResult['skills'] }) {
  const count = skills.length;
  const large = useWindowDimensions().fontScale > LARGE_TEXT;
  const points = (distance: (index: number) => number) => skills.map((_, i) => radarPoint(i, count, distance(i)).join(',')).join(' ');
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`Tỉ lệ đúng theo kỹ năng. ${skillSummary(skills)}`} style={styles.chart}>
      {/* The label above says it all; the drawing is not read piece by piece. */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.box}>
        <Svg viewBox="0 6 320 292" width="100%" height="100%">
          <G fill="none" stroke={GRID} strokeWidth={1}>
            {RINGS.map((ring) =>
              count >= 3 ? (
                <Polygon key={ring} points={points(() => RADIUS * ring)} />
              ) : (
                <Circle key={ring} cx={CX} cy={CY} r={RADIUS * ring} />
              ),
            )}
            {skills.map((skill, index) => {
              const [x, y] = radarPoint(index, count, RADIUS);
              return <Line key={skill.skill} x1={CX} y1={CY} x2={x} y2={y} />;
            })}
          </G>
          <Polygon
            points={points((i) => (RADIUS * skillPercent(skills[i]!)) / 100)}
            fill="rgba(14, 162, 134, 0.18)"
            stroke={color.jade600}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {skills.map((skill, index) => {
            const [dotX, dotY] = radarPoint(index, count, (RADIUS * skillPercent(skill)) / 100);
            const [x, y] = radarPoint(index, count, LABEL_RADIUS);
            return (
              <G key={skill.skill}>
                <Circle cx={dotX} cy={dotY} r={4} fill={color.jade600} />
                {large ? null : (
                  <>
                    <SvgText x={x} y={y - 4} textAnchor="middle" fontFamily={font.sans} fontSize={11.5} fill={color.navy900}>
                      {SKILL_LABELS[skill.skill]}
                    </SvgText>
                    <SvgText x={x} y={y + 14} textAnchor="middle" fontFamily={font.sansBold} fontSize={12.5} fill={color.navy900}>
                      {`${skill.correct}/${skill.answered}`}
                    </SvgText>
                  </>
                )}
              </G>
            );
          })}
        </Svg>
      </View>
      {large
        ? skills.map((skill) => (
            <Text key={skill.skill} style={styles.score}>{skillLine(skill)}</Text>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // `.radar`.
  chart: { width: '92%', maxWidth: 400, alignSelf: 'center' },
  box: { aspectRatio: 320 / 292 },
  score: { fontFamily: font.sansMedium, fontSize: 14, color: color.navy900, textAlign: 'center' },
});

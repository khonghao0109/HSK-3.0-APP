import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import type { LessonState } from '../api/learning-contract';
import { spotOf, trailNode, type Spot } from '../learn/trail';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize } from '../theme/tokens';
import { Icon } from './icon';

export type TrailLesson = { id: number; state: LessonState; position: number; title: string; completionPercent: number };

const DISC = 56;
const DISC_CURRENT = 64;
const GAP = 24;
const COLUMN: Record<Spot, number> = { l: 0, c: 1, r: 2 };
const DOWN_RIGHT = 'M0 0C100 0 100 0 100 100';
const DOWN_LEFT = 'M100 0C0 0 0 0 0 100';

/** Round lesson nodes zigzagging on one curved line (PO 30/11/2026), as on the web trail. */
export function LessonTrail({
  lessons,
  onOpen,
  onLocked,
  availableLabel,
}: {
  lessons: TrailLesson[];
  onOpen: (lesson: TrailLesson) => void;
  onLocked: (lesson: TrailLesson) => void;
  availableLabel?: string;
}) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const [heights, setHeights] = useState<Record<number, number>>({});
  const [width, setWidth] = useState(0);
  return (
    <View style={styles.trail} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {lessons.map((lesson, index) => {
        const node = trailNode(lesson, availableLabel);
        const next = lessons[index + 1];
        const disc = lesson.state === 'current' ? DISC_CURRENT : DISC;
        const height = heights[lesson.id];
        let connector = null;
        if (next && height && width) {
          const to = spotOf(next.position);
          const half = node.spot === 'l' || to === 'l' ? 'l' : 'r';
          const nextDisc = next.state === 'current' ? DISC_CURRENT : DISC;
          connector = (
            <Svg
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: disc / 2,
                left: half === 'l' ? width / 6 : width / 2,
                width: width / 3,
                height: height - disc / 2 + GAP + nextDisc / 2,
              }}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
            >
              <Path
                d={COLUMN[to] > COLUMN[node.spot] ? DOWN_RIGHT : DOWN_LEFT}
                fill="none"
                stroke={semantic.borderStrong}
                strokeWidth={4}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </Svg>
          );
        }
        const locked = lesson.state === 'locked';
        return (
          <View
            key={lesson.id}
            style={styles.step}
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              setHeights((prev) => (prev[lesson.id] === h ? prev : { ...prev, [lesson.id]: h }));
            }}
          >
            {connector}
            <View style={[styles.cell, { marginLeft: `${(COLUMN[node.spot] * 100) / 3}%` }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={node.accessibilityLabel}
                accessibilityState={{ selected: lesson.state === 'current' }}
                onPress={() => (locked ? onLocked(lesson) : onOpen(lesson))}
                style={styles.node}
                testID={`trail-node-${lesson.id}`}
              >
                <View
                  style={[
                    styles.disc,
                    { width: disc, height: disc, borderRadius: disc / 2 },
                    lesson.state === 'done' && styles.discDone,
                    lesson.state === 'current' && styles.discCurrent,
                    locked && styles.discLocked,
                    node.ring && styles.discRing,
                  ]}
                >
                  {node.ring ? (
                    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 36 36">
                      <Circle cx={18} cy={18} r={16} fill="none" stroke={semantic.borderDefault} strokeWidth={3} />
                      {node.percent > 0 ? (
                        <Circle
                          cx={18}
                          cy={18}
                          r={16}
                          fill="none"
                          stroke={color.jade700}
                          strokeWidth={3}
                          strokeLinecap="round"
                          strokeDasharray={`${(node.percent / 100) * 100.53} 100.53`}
                          transform="rotate(-90 18 18)"
                        />
                      ) : null}
                    </Svg>
                  ) : null}
                  <Text
                    style={[
                      styles.no,
                      lesson.state === 'done' && styles.noDone,
                      lesson.state === 'current' && styles.noCurrent,
                      locked && styles.noLocked,
                    ]}
                  >
                    {lesson.position}
                  </Text>
                  {node.badge ? (
                    <View style={[styles.badge, { borderColor: node.badge === 'check' ? semantic.textBrand : semantic.textMuted }]}>
                      <Icon
                        name={node.badge === 'check' ? 'check' : 'lock'}
                        size={12}
                        strokeWidth={2.4}
                        color={node.badge === 'check' ? semantic.textBrand : semantic.textMuted}
                      />
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.name, locked && styles.nameLocked]}>{lesson.title}</Text>
                <Text
                  style={[
                    styles.label,
                    (lesson.state === 'done' || lesson.state === 'current') && styles.labelOn,
                    lesson.state === 'current' && styles.labelCurrent,
                  ]}
                >
                  {node.label}
                </Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  trail: { marginTop: 16, paddingBottom: 8, gap: GAP },
  step: { position: 'relative' },
  cell: { width: '33.333%' },
  node: { alignItems: 'center', gap: 4, paddingHorizontal: 4, paddingBottom: 4, minHeight: 44 },
  disc: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: color.jade700,
    backgroundColor: semantic.surfaceCard,
  },
  discDone: { borderColor: semantic.actionPrimary, backgroundColor: semantic.actionPrimary },
  discCurrent: { backgroundColor: color.jade50, boxShadow: `0 0 0 4px ${color.jade100}` },
  discLocked: { borderStyle: 'dashed', borderColor: color.stone500, backgroundColor: semantic.surfaceBand },
  discRing: { borderColor: 'transparent' },
  no: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  noDone: { color: semantic.onAction },
  noCurrent: { fontSize: fontSize.lg, color: semantic.textBrand },
  noLocked: { color: color.stone700 },
  badge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    backgroundColor: semantic.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, lineHeight: 17, textAlign: 'center', color: semantic.textStrong },
  nameLocked: { color: color.stone700 },
  label: { fontFamily: font.sans, fontSize: fontSize.xs, lineHeight: 16, textAlign: 'center', color: semantic.textMuted },
  labelOn: { color: semantic.textBrand },
  labelCurrent: { fontFamily: font.sansBold },
}));

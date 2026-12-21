import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { UNIT_BADGES, type LessonUnit } from '../learn/lesson-units';
import { TOAST_LOCKED } from '../learn/format';
import { openQuiz } from '../learn/navigation';
import { makeStyles, useTheme, type Theme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, radius, space, hanText } from '../theme/tokens';
import { Icon } from './icon';

const badgeTone = ({ color, semantic }: Theme) => ({
  vocabulary: { bg: color.jade50, fg: color.jade800 },
  grammar: { bg: color.violet100, fg: color.violet700 },
  key_text: { bg: color.amber100, fg: semantic.textStrong },
  quiz: { bg: semantic.surfaceBand, fg: color.slate700 },
}) as const;

/** Where a unit row leads: its unit screen, or Kiểm tra. */
export function openUnit(lessonId: number, unit: LessonUnit) {
  if (unit.kind === 'quiz') openQuiz(lessonId);
  else if (unit.topicId !== null) router.navigate({ pathname: '/unit/[topicId]', params: { topicId: String(unit.topicId), lessonId: String(lessonId) } });
}

/** The unit "Tiếp tục học" opens: the first open unit not done yet, else the first one. */
export const continueUnit = (units: readonly LessonUnit[]) =>
  units.find((unit) => !unit.locked && !unit.done) ?? units.find((unit) => !unit.locked) ?? null;

/** lesson-units.html `.lu-rows`. */
export function LessonUnitsList({ lessonId, units, onLocked }: { lessonId: number; units: LessonUnit[]; onLocked: (text: string) => void }) {
  const styles = useStyles();
  const theme = useTheme();
  const { color, semantic } = theme;
  const BADGE_TONE = badgeTone(theme);
  return (
    <View style={styles.rows}>
      {units.map((unit) => {
        const tone = unit.locked ? BADGE_TONE.quiz : BADGE_TONE[unit.kind];
        const state = unit.locked ? 'Đang khoá' : unit.done ? 'đã học' : `${unit.percent}%`;
        return (
          <Pressable
            key={unit.key}
            accessibilityRole="button"
            accessibilityLabel={`${unit.title}, ${unit.meta}, ${state}`}
            accessibilityState={{ disabled: unit.locked }}
            onPress={() => (unit.locked ? onLocked(unit.kind === 'quiz' ? unit.meta : TOAST_LOCKED) : openUnit(lessonId, unit))}
            style={({ pressed }) => [styles.row, unit.locked && styles.rowLocked, pressed && styles.pressed]}
          >
            <View style={[styles.badge, { backgroundColor: tone.bg }]}>
              <Text style={[styles.badgeText, { color: tone.fg }]}>{UNIT_BADGES[unit.kind]}</Text>
            </View>
            <View style={styles.body}>
              <Text style={[styles.title, unit.locked && styles.muted]}>{unit.title}</Text>
              <Text style={[styles.meta, unit.metaIsChinese && styles.metaCn]} numberOfLines={1}>
                {unit.meta}
              </Text>
            </View>
            {unit.locked ? (
              <Icon name="lock" size={22} color={semantic.textMuted} />
            ) : unit.done ? (
              <View style={styles.end}>
                <Icon name="check-circle" size={22} color={color.jade600} />
                <Text style={[styles.endText, styles.doneText]}>Xong</Text>
              </View>
            ) : (
              <Text style={styles.endText}>{unit.percent}%</Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  rows: { gap: space[3] },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[4],
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    borderRadius: radius.lg,
    backgroundColor: semantic.surfaceCard,
  },
  rowLocked: { backgroundColor: color.cream100 },
  pressed: { backgroundColor: color.jade100 },
  badge: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...hanText, fontSize: fontSize.lg },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  muted: { color: semantic.textMuted },
  meta: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  metaCn: { ...hanText },
  end: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  endText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textMuted },
  doneText: { color: color.jade800 },
}));

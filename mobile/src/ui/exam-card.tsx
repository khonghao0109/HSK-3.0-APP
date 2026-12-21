/** One test of the exam list (web `.exl-item`) and the white panel the exam screens share. */
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { PressScale } from './press-scale';

import type { ExamTestListItem } from '../api/exam-contract';
import { cardLabel, EXAM_LIST, EXAM_SKILL_ICONS, EXAM_STATUS_HINTS, EXAM_STATUS_ICONS, EXAM_STATUS_LABELS, skillsLabel } from '../exam/exam-list-model';
import { makeStyles, useTheme } from '../theme/theme';
import type { Theme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, radius, space } from '../theme/tokens';
import { Icon } from './icon';

/** A white card with an optional heading. */
export function ExamPanel({ title, children }: { title?: string; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.panel}>
      {title ? (
        <Text accessibilityRole="header" style={styles.panelTitle}>
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

const statusColor = ({ semantic, color }: Theme) => ({ not_started: semantic.textMuted, in_progress: color.amberText, done: semantic.textBrand });

/** The whole card is one button; its label says everything on it. */
export function ExamCard({ item, large, onPress }: { item: ExamTestListItem; large: boolean; onPress: () => void }) {
  const styles = useStyles();
  const theme = useTheme();
  const { semantic } = theme;
  const latest = item.latestAttempt;
  const score = latest?.resultAvailable ? latest.score : null;
  const tint = statusColor(theme)[item.status];
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={cardLabel(item)} onPress={onPress} style={[styles.card, large && styles.cardLarge]}>
      {large ? null : (
        <View style={styles.icon}>
          <Icon name={item.skills[0] ? EXAM_SKILL_ICONS[item.skills[0]] : 'layers'} size={20} color={semantic.textBrand} />
        </View>
      )}
      <View style={styles.main}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.meta}>{`${skillsLabel(item)} · ${item.questionCount} câu · ${item.duration} phút`}</Text>
      </View>
      <View style={[styles.end, large && styles.endLarge]}>
        {/* The status is a word beside its icon, not a colour alone. */}
        <View style={styles.badge}>
          <Icon name={EXAM_STATUS_ICONS[item.status]} size={14} color={tint} />
          <Text style={[styles.badgeText, { color: tint }]}>{EXAM_STATUS_LABELS[item.status]}</Text>
        </View>
        {score !== null ? (
          <Text style={styles.score}>
            <Text>{score}</Text>
            {latest?.maxScore != null ? <Text style={styles.scoreMax}>{`/${latest.maxScore}`}</Text> : null}
          </Text>
        ) : (
          <Text style={styles.hint}>{EXAM_STATUS_HINTS[item.status] ?? EXAM_LIST.noScore}</Text>
        )}
      </View>
      {large ? null : <Icon name="chevron-right" size={18} color={semantic.textSubtle} />}
    </PressScale>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  panel: { gap: space[3], padding: space[4], borderRadius: radius.lg, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  panelTitle: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    minHeight: MIN_TOUCH,
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  cardLarge: { flexDirection: 'column', alignItems: 'stretch' },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: color.jade50 },
  main: { flex: 1, gap: 2 },
  title: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  meta: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  end: { alignItems: 'flex-end', gap: 2 },
  endLarge: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badgeText: { fontFamily: font.sansSemiBold, fontSize: fontSize.xs },
  score: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong, fontVariant: ['tabular-nums'] },
  scoreMax: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  hint: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textMuted },
}));

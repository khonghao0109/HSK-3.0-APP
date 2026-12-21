import { Text, View } from 'react-native';

import type { CourseSummary } from '../api/learning-contract';
import { COURSE_KIND_ICON, COURSE_KIND_LABEL, curriculumLabel } from '../learn/course-model';
import { percentOf } from '../learn/format';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize } from '../theme/tokens';
import { Icon } from './icon';
import { ProgressBar } from './progress';

/** Kind, curriculum version and status (text + icon, never colour alone). */
export function CourseMeta({ course, withStatus = true }: { course: CourseSummary; withStatus?: boolean }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const version = curriculumLabel(course.curriculumVersion);
  return (
    <View style={styles.meta}>
      <View testID="course-kind" style={[styles.pill, styles.kind]}>
        <Icon name={COURSE_KIND_ICON[course.kind]} size={14} color={semantic.textStrong} />
        <Text style={styles.kindText}>{COURSE_KIND_LABEL[course.kind]}</Text>
      </View>
      {version ? (
        <View testID="course-ver" style={[styles.pill, styles.ver]}>
          <Text style={styles.verText}>{version}</Text>
        </View>
      ) : null}
      {withStatus ? (
        course.isCurrent ? (
          <View testID="status-current" style={[styles.status, styles.current]}>
            <Icon name="check" size={14} color={semantic.onAction} />
            <Text style={[styles.statusText, { color: semantic.onAction }]}>Đang học</Text>
          </View>
        ) : course.enrolled ? (
          <View testID="status-following" style={[styles.status, styles.following]}>
            <Icon name="bookmark" size={14} color={semantic.textBrand} />
            <Text style={[styles.statusText, { color: semantic.textBrand }]}>Đang theo</Text>
          </View>
        ) : (
          <Text style={[styles.statusText, styles.none]}>Chưa theo</Text>
        )
      ) : null}
    </View>
  );
}

export function CourseProgress({ label, progress }: { label: string; progress: CourseSummary['progress'] }) {
  const styles = useStyles();
  const percent = percentOf(progress.completedLessons, progress.totalLessons);
  return (
    <View style={styles.prog}>
      <View style={styles.progMeta}>
        <Text style={styles.progText}>
          <Text style={styles.progStrong}>{progress.completedLessons}</Text>/{progress.totalLessons} bài đã xong
        </Text>
        <Text style={styles.progText}>{percent}%</Text>
      </View>
      <ProgressBar label={label} value={percent} />
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  // course.css `.mc-meta`, `.mc-kind`, `.mc-ver`, `.mc-status`.
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 24, paddingHorizontal: 8, borderRadius: 999 },
  kind: { backgroundColor: semantic.surfaceFaint },
  kindText: { fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: semantic.textStrong },
  ver: { borderWidth: 1, borderColor: color.sand400 },
  verText: { fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: color.stone700 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto', paddingHorizontal: 8, borderRadius: 999 },
  statusText: { fontFamily: font.sansBold, fontSize: fontSize.xs },
  current: { paddingVertical: 3, backgroundColor: semantic.actionPrimary },
  following: { paddingVertical: 2, borderWidth: 1, borderColor: color.jade700, backgroundColor: color.jade50 },
  none: { marginLeft: 'auto', fontFamily: font.sansSemiBold, color: semantic.textMuted },
  prog: { gap: 6 },
  progMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  progText: { fontFamily: font.sans, fontSize: 13, color: color.stone700 },
  progStrong: { fontFamily: font.sansBold, color: semantic.textStrong },
}));

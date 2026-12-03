import { StyleSheet, Text, View } from 'react-native';

import type { CourseSummary } from '../api/learning-contract';
import { COURSE_KIND_ICON, COURSE_KIND_LABEL, curriculumLabel } from '../learn/course-model';
import { percentOf } from '../learn/format';
import { color, font, fontSize, semantic } from '../theme/tokens';
import { Icon } from './icon';
import { ProgressBar } from './progress';

/** Kind, curriculum version and status (text + icon, never colour alone). */
export function CourseMeta({ course, withStatus = true }: { course: CourseSummary; withStatus?: boolean }) {
  const version = curriculumLabel(course.curriculumVersion);
  return (
    <View style={styles.meta}>
      <View style={styles.chip}>
        <Icon name={COURSE_KIND_ICON[course.kind]} size={16} color={color.stone700} />
        <Text style={styles.chipText}>{COURSE_KIND_LABEL[course.kind]}</Text>
      </View>
      {version ? <Text style={styles.ver}>{version}</Text> : null}
      {withStatus ? (
        course.isCurrent ? (
          <View style={[styles.chip, styles.current]}>
            <Icon name="check" size={16} color={color.jade800} />
            <Text style={[styles.chipText, styles.currentText]}>Đang học</Text>
          </View>
        ) : course.enrolled ? (
          <View style={styles.chip}>
            <Icon name="bookmark" size={16} color={color.navy900} />
            <Text style={styles.chipText}>Đang theo</Text>
          </View>
        ) : (
          <Text style={styles.none}>Chưa theo</Text>
        )
      ) : null}
    </View>
  );
}

export function CourseProgress({ label, progress }: { label: string; progress: CourseSummary['progress'] }) {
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

const styles = StyleSheet.create({
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  chipText: { fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: color.stone700 },
  ver: { fontFamily: font.sansMedium, fontSize: fontSize.xs, color: semantic.textMuted },
  current: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: color.jade50 },
  currentText: { color: color.jade800 },
  none: { fontFamily: font.sansMedium, fontSize: fontSize.xs, color: semantic.textMuted },
  prog: { gap: 6 },
  progMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  progText: { fontFamily: font.sans, fontSize: 13, color: semantic.textMuted },
  progStrong: { fontFamily: font.sansBold, color: color.navy900 },
});

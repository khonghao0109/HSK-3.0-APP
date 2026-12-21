import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PressScale } from '../../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestJson } from '../../api/client';
import { parseCourseDetail, type CourseDetail } from '../../api/learning-contract';
import { useSession } from '../../auth/session-context';
import { setCurrentCourse } from '../../learn/course-actions';
import {
  COURSE_ACTION_FAILED,
  COURSE_RULE,
  courseCurrentToast,
  nextCourseLesson,
  unitState,
  VOLUME_LABEL,
} from '../../learn/course-model';
import { openLesson } from '../../learn/navigation';
import { useResource } from '../../learn/use-resource';
import { makeStyles, useTheme } from '../../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, hanText } from '../../theme/tokens';
import { AppBar } from '../../ui/app-bar';
import { Button } from '../../ui/button';
import { CourseMeta, CourseProgress } from '../../ui/course-parts';
import { Icon } from '../../ui/icon';
import { LessonTrail } from '../../ui/lesson-trail';
import { NextLessonBar } from '../../ui/next-lesson-bar';
import { ScreenState, StaleBanner } from '../../ui/screen-state';
import { TabBar } from '../../ui/tab-bar';
import { useToast } from '../../ui/toast';

const unitMeta = (unit: CourseDetail['units'][number]) =>
  `${unit.title}${unit.volume ? ` · ${VOLUME_LABEL[unit.volume][1]}` : ''}`;

/** course-detail.html: course progress, next lesson, unlock rule and units on the lesson trail. */
export default function CourseDetailScreen() {
  const styles = useStyles();
  const { code } = useLocalSearchParams<{ code: string }>();
  const session = useSession();
  const { show, toast } = useToast();
  const { data, status, retry, setData } = useResource((s) =>
    requestJson(s, `/learning/courses/${encodeURIComponent(code)}`, parseCourseDetail),
  );
  const [busy, setBusy] = useState(false);

  const makeCurrent = async (course: CourseDetail) => {
    setBusy(true);
    try {
      await setCurrentCourse(session, course.code);
      setData((current) => (current ? { ...current, isCurrent: true, enrolled: true } : current));
      show(courseCurrentToast(course.title));
    } catch {
      show(COURSE_ACTION_FAILED);
    }
    setBusy(false);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <AppBar title="Lộ trình khoá" backLabel="Quay lại" fallback="/courses" />
      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        {data ? (
          <CourseBody
            course={data}
            busy={busy}
            onMakeCurrent={() => void makeCurrent(data)}
          />
        ) : (
          <ScreenState status={status} onRetry={retry} />
        )}
        {data ? <StaleBanner status={status} onRetry={retry} /> : null}
      </ScrollView>
      {data ? <CourseNextBar course={data} /> : null}
      {toast}
      <TabBar current="learn" />
    </SafeAreaView>
  );
}

/** `.path-next` of course-detail.html: only for the current course (others start it in the summary). */
function CourseNextBar({ course }: { course: CourseDetail }) {
  const next = nextCourseLesson(course);
  if (!course.isCurrent || !next) return null;
  return (
    <NextLessonBar
      title={`${next.unit.title} · ${next.lesson.title}`}
      action="Học tiếp"
      actionLabel={`Học tiếp bài ${next.lesson.title}`}
      onPress={() => openLesson(next.lesson, `${unitMeta(next.unit)} · Bài ${next.lesson.position}`)}
    />
  );
}

function CourseBody({
  course,
  busy,
  onMakeCurrent,
}: {
  course: CourseDetail;
  busy: boolean;
  onMakeCurrent: () => void;
}) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const next = nextCourseLesson(course);
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set(next ? [next.unitIndex] : []));
  const toggle = (index: number) =>
    setOpen((current) => {
      const copy = new Set(current);
      if (copy.has(index)) copy.delete(index);
      else copy.add(index);
      return copy;
    });

  return (
    <>
      <View testID="course-summary" style={styles.summary}>
        <CourseMeta course={course} />
        <Text accessibilityRole="header" style={styles.h1}>
          {course.title}
        </Text>
        <CourseProgress label="Tiến độ khoá" progress={course.progress} />
        <Text testID="course-rule" style={styles.rule}>
          {course.kind === 'topic' ? COURSE_RULE.perUnit : COURSE_RULE.sequential}
        </Text>
        {!course.isCurrent ? <Button size="md" label="Học khoá này" disabled={busy} onPress={onMakeCurrent} /> : null}
      </View>

      <Text accessibilityRole="header" style={styles.h2}>
        Các cấp và bài học
      </Text>
      {course.units.map((unit, index) => {
        const expanded = open.has(index);
        const done = unit.lessons.filter((l) => l.state === 'done').length;
        const state = unitState(unit);
        const volume = unit.volume ? VOLUME_LABEL[unit.volume] : null;
        return (
          <View key={`${unit.orderIndex}-${index}`} style={styles.unit}>
            <PressScale
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              accessibilityLabel={`${unit.title}${volume ? ` ${volume[1]}` : ''}, ${unit.lessons.length} bài, ${done} đã xong, ${state.label}`}
              onPress={() => toggle(index)}
              style={styles.unitHead}
            >
              <View style={styles.grow}>
                <Text style={styles.unitName}>
                  {unit.title}
                  {volume ? (
                    <Text style={styles.vol}>
                      {'  '}
                      <Text style={styles.cn}>{volume[0]}</Text> {volume[1]}
                    </Text>
                  ) : null}
                </Text>
                <Text style={styles.unitSub}>{`${unit.lessons.length} bài · ${done} đã xong`}</Text>
              </View>
              <View style={styles.unitState}>
                {state.icon ? <Icon name={state.icon} size={16} color={color.stone700} /> : null}
                <Text style={[styles.unitStateText, state.label === 'Đang học' && styles.unitCurrent]}>{state.label}</Text>
              </View>
              <View style={expanded && styles.chevOpen}>
                <Icon name="chevron-down" size={20} color={semantic.textMuted} />
              </View>
            </PressScale>
            {expanded ? (
              <LessonTrail
                availableLabel="Đã mở"
                lessons={unit.lessons}
                onOpen={(lesson) => openLesson(lesson, `${unitMeta(unit)} · Bài ${lesson.position}`)}
                onLocked={(lesson) => openLesson(lesson, `${unitMeta(unit)} · Bài ${lesson.position}`, true)}
              />
            ) : null}
          </View>
        );
      })}
    </>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  // Bottom room for the fixed "Bài tiếp theo" bar (52) and its 10pt gap.
  content: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingTop: 18, paddingHorizontal: 16, paddingBottom: 76, gap: 14 },
  // course.css `.mc-summary`, `.mc-h1`, `.mc-rule`.
  summary: { gap: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  h1: { fontFamily: font.serifBold, fontSize: 22, lineHeight: 28.6, color: semantic.textStrong },
  h2: { marginTop: 4, fontFamily: font.sansBold, fontSize: 15, color: semantic.textStrong },
  rule: { fontFamily: font.sans, fontSize: 13, lineHeight: 19, color: color.stone700 },
  grow: { flex: 1, gap: 2 },
  unit: { borderRadius: 14, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard, overflow: 'hidden' },
  // `.mc-unit__head`: 60pt row; the chevron turns 180° when open.
  unitHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 60, paddingVertical: 10, paddingHorizontal: 14 },
  chevOpen: { transform: [{ rotate: '180deg' }] },
  // A line height on the root: Android would pad the nested Han volume label to its font box.
  unitName: { fontFamily: font.sansBold, fontSize: fontSize.base, lineHeight: 24, color: semantic.textStrong },
  vol: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textMuted },
  cn: { ...hanText },
  unitSub: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted },
  unitState: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  unitStateText: { fontFamily: font.sansSemiBold, fontSize: 12, color: semantic.textMuted },
  unitCurrent: { color: semantic.textBrand },
}));

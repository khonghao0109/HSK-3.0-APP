import { useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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
import { color, font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, semantic } from '../../theme/tokens';
import { AppBar } from '../../ui/app-bar';
import { Button } from '../../ui/button';
import { CourseMeta, CourseProgress } from '../../ui/course-parts';
import { Icon } from '../../ui/icon';
import { LessonTrail } from '../../ui/lesson-trail';
import { ScreenState, StaleBanner } from '../../ui/screen-state';
import { TabBar } from '../../ui/tab-bar';
import { useToast } from '../../ui/toast';

const unitMeta = (unit: CourseDetail['units'][number]) =>
  `${unit.title}${unit.volume ? ` · ${VOLUME_LABEL[unit.volume][1]}` : ''}`;

/** course-detail.html: course progress, next lesson, unlock rule and units on the lesson trail. */
export default function CourseDetailScreen() {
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
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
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
      {toast}
      <TabBar current="learn" />
    </SafeAreaView>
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
      <CourseMeta course={course} />
      <Text accessibilityRole="header" style={styles.h1}>
        {course.title}
      </Text>
      {course.description ? <Text style={styles.desc}>{course.description}</Text> : null}
      <CourseProgress label="Tiến độ khoá" progress={course.progress} />

      {next ? (
        <View style={styles.next}>
          <Text style={styles.nextLabel}>Bài tiếp theo</Text>
          <View style={styles.nextRow}>
            <View style={styles.no}>
              <Text style={styles.noText}>{next.lesson.position}</Text>
            </View>
            <View style={styles.grow}>
              <Text style={styles.nextMeta}>
                {`${unitMeta(next.unit)} · Bài ${next.lesson.position}${next.lesson.completionPercent > 0 ? ` · đã học ${Math.round(next.lesson.completionPercent)}%` : ''}`}
              </Text>
              <Text style={styles.nextTitle}>{next.lesson.title}</Text>
            </View>
          </View>
          {course.isCurrent ? (
            <Button
              label="Học tiếp"
              accessibilityLabel={`Học tiếp bài ${next.lesson.title}`}
              trailing="arrow-right"
              onPress={() => openLesson(next.lesson, `${unitMeta(next.unit)} · Bài ${next.lesson.position}`)}
            />
          ) : (
            <Button label="Học khoá này" disabled={busy} onPress={onMakeCurrent} />
          )}
        </View>
      ) : !course.isCurrent ? (
        <Button label="Học khoá này" disabled={busy} onPress={onMakeCurrent} />
      ) : null}

      <View style={styles.rule}>
        <Icon name="info" size={18} color={semantic.textMuted} />
        <View style={styles.grow}>
          <Text style={styles.ruleTitle}>Cách mở bài</Text>
          <Text style={styles.desc}>{course.kind === 'topic' ? COURSE_RULE.perUnit : COURSE_RULE.sequential}</Text>
        </View>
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
            <Pressable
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
              <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={18} color={color.navy900} />
            </Pressable>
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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', padding: 16, gap: 14 },
  h1: { fontFamily: font.serifBold, fontSize: 22, color: color.navy900 },
  h2: { marginTop: 4, fontFamily: font.sansBold, fontSize: 15, color: color.navy900 },
  desc: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  next: { gap: 10, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  nextLabel: { fontFamily: font.sansBold, fontSize: 15, color: color.navy900 },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, backgroundColor: '#f8f1e4' },
  no: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: color.jade800 },
  noText: { fontFamily: font.sansBold, fontSize: 13, color: '#ffffff' },
  grow: { flex: 1, gap: 2 },
  nextMeta: { fontFamily: font.sans, fontSize: 12, color: color.stone600 },
  nextTitle: { fontFamily: font.sansBold, fontSize: 15, color: color.navy900 },
  rule: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  ruleTitle: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.navy900 },
  unit: { borderRadius: 14, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard, overflow: 'hidden' },
  unitHead: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: MIN_TOUCH, paddingVertical: 12, paddingHorizontal: 14 },
  unitName: { fontFamily: font.sansBold, fontSize: fontSize.base, color: color.navy900 },
  vol: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textMuted },
  cn: { fontFamily: font.cnSerif },
  unitSub: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted },
  unitState: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  unitStateText: { fontFamily: font.sansSemiBold, fontSize: 12, color: color.stone700 },
  unitCurrent: { color: color.jade800 },
});

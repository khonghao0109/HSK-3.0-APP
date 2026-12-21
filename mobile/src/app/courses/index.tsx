import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PressScale } from '../../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestJson } from '../../api/client';
import { parseCourseList, type CourseSummary } from '../../api/learning-contract';
import { useSession } from '../../auth/session-context';
import { followCourse, leaveCourse, setCurrentCourse } from '../../learn/course-actions';
import {
  COURSE_ACTION_FAILED,
  COURSE_LEAVE_TOAST,
  courseCurrentToast,
  courseFollowToast,
  courseLeaveText,
  courseLeaveTitle,
} from '../../learn/course-model';
import { useResource } from '../../learn/use-resource';
import { makeStyles, useTheme } from '../../theme/theme';
import { color as light, CONTROL_HEIGHT, font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, radius } from '../../theme/tokens';
import { AppBar } from '../../ui/app-bar';
import { Button } from '../../ui/button';
import { CourseMeta, CourseProgress } from '../../ui/course-parts';
import { FadeModal } from '../../ui/fade-modal';
import { Icon } from '../../ui/icon';
import { Rise } from '../../ui/rise';
import { ScreenState, StaleBanner, StateBlock } from '../../ui/screen-state';
import { TabBar } from '../../ui/tab-bar';
import { useToast } from '../../ui/toast';

/** courses.html: follow several courses, learn one ("Đang học"). */
export default function CoursesScreen() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const session = useSession();
  const { show, toast } = useToast();
  const { data, status, retry, setData } = useResource((s) => requestJson(s, '/learning/courses', parseCourseList));
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<CourseSummary | null>(null);

  const act = async (run: () => Promise<unknown>, update: (list: CourseSummary[]) => CourseSummary[], message: string) => {
    setBusy(true);
    try {
      await run();
      setData((list) => (list ? update(list) : list));
      show(message);
    } catch {
      show(COURSE_ACTION_FAILED);
    }
    setBusy(false);
  };
  const makeCurrent = (course: CourseSummary) =>
    act(
      () => setCurrentCourse(session, course.code),
      (list) => list.map((c) => ({ ...c, isCurrent: c.code === course.code, enrolled: c.enrolled || c.code === course.code })),
      courseCurrentToast(course.title),
    );
  const follow = (course: CourseSummary) =>
    act(() => followCourse(session, course.code), (list) => list.map((c) => (c.code === course.code ? { ...c, enrolled: true } : c)), courseFollowToast(course.title));
  const leave = (course: CourseSummary) =>
    act(() => leaveCourse(session, course.code), (list) => list.map((c) => (c.code === course.code ? { ...c, enrolled: false } : c)), COURSE_LEAVE_TOAST);

  const view = (course: CourseSummary) => router.push(`/courses/${encodeURIComponent(course.code)}`);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <AppBar title="Khoá học" backLabel="Quay lại Trang chủ" fallback="/home" />
      <ScrollView style={styles.body} contentContainerStyle={styles.content}>
        {!data ? (
          <ScreenState status={status} onRetry={retry} />
        ) : data.length === 0 ? (
          <StateBlock
            icon="book"
            title="Chưa có khoá học nào"
            text="Khoá học sẽ hiện ở đây khi được mở. Bạn vẫn học được bài theo lộ trình hiện có."
          >
            <Button label="Về Trang chủ" onPress={() => router.replace('/home')} />
          </StateBlock>
        ) : (
          <>
            <Text accessibilityRole="header" style={styles.h1}>
              Chọn khoá để học
            </Text>
            <Text style={styles.lead}>Theo nhiều khoá, học tiếp một khoá.</Text>
            <View testID="courses-note" style={styles.note}>
              <Icon name="info" size={17.6} color={semantic.textBrand} />
              <Text style={styles.noteText}>
                <Text style={styles.bold}>Đang học</Text>: khoá Trang chủ dùng cho “Học tiếp”.{' '}
                <Text style={styles.bold}>Đang theo</Text>: khoá bạn đã thêm. Đổi khoá hay bỏ theo dõi đều giữ tiến độ.
              </Text>
            </View>
            <StaleBanner status={status} onRetry={retry} />
            {data.map((course) => (
              <View key={course.code} testID="course-card" style={[styles.card, course.isCurrent && styles.cardCurrent]}>
                <CourseMeta course={course} />
                <Text accessibilityRole="header" style={styles.title}>
                  {course.title}
                </Text>
                {course.description ? <Text style={styles.desc}>{course.description}</Text> : null}
                <CourseProgress label={`Tiến độ ${course.title}`} progress={course.progress} />
                <View testID="course-actions" style={styles.actions}>
                  {course.isCurrent ? (
                    <Button size="md" label="Học tiếp" trailing="arrow-right" onPress={() => view(course)} />
                  ) : (
                    <>
                      <Button size="md" label="Học khoá này" disabled={busy} onPress={() => void makeCurrent(course)} />
                      {!course.enrolled ? (
                        <Button
                          size="md"
                          variant="outline"
                          label="Theo dõi"
                          leading={<Icon name="plus" size={18} color={semantic.textStrong} />}
                          disabled={busy}
                          onPress={() => void follow(course)}
                        />
                      ) : null}
                    </>
                  )}
                  <PressScale
                    accessibilityRole="link"
                    accessibilityLabel={`Xem khoá ${course.title}`}
                    onPress={() => view(course)}
                    style={styles.link}
                  >
                    <Text style={styles.linkText}>Xem</Text>
                    <Icon name="chevron-right" size={18} color={semantic.textBrand} />
                  </PressScale>
                  {!course.isCurrent && course.enrolled ? (
                    <PressScale
                      accessibilityRole="button"
                      accessibilityLabel={`Bỏ theo dõi ${course.title}`}
                      disabled={busy}
                      onPress={() => setLeaving(course)}
                      style={[styles.link, styles.ghost]}
                    >
                      <Text style={styles.ghostText}>Bỏ theo dõi</Text>
                    </PressScale>
                  ) : null}
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>
      <FadeModal visible={leaving !== null} onRequestClose={() => setLeaving(null)}>
        <View style={styles.scrim}>
          <Rise style={styles.dialog} accessibilityViewIsModal>
            <Text accessibilityRole="header" style={styles.title}>
              {leaving ? courseLeaveTitle(leaving.title) : ''}
            </Text>
            <Text style={styles.desc}>
              {leaving ? courseLeaveText(leaving.progress.completedLessons, leaving.progress.totalLessons) : ''}
            </Text>
            <Button variant="outline-navy" label="Giữ lại" onPress={() => setLeaving(null)} />
            <PressScale
              accessibilityRole="button"
              onPress={() => {
                const course = leaving;
                setLeaving(null);
                if (course) void leave(course);
              }}
              style={styles.danger}
            >
              <Text style={styles.dangerText}>Bỏ theo dõi</Text>
            </PressScale>
          </Rise>
        </View>
      </FadeModal>
      {toast}
      <TabBar current="learn" />
    </SafeAreaView>
  );
}

// The danger button keeps its dark red in both themes: its white words need it.
const useStyles = makeStyles(({ semantic, color }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  // course.css `.mc-body`, `.mc-h1`, `.mc-lead`, `.mc-note`, `.mc-card`, `.mc-actions`.
  content: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingTop: 18, paddingHorizontal: 16, paddingBottom: 24, gap: 14 },
  h1: { fontFamily: font.serifBold, fontSize: 22, lineHeight: 28.6, color: semantic.textStrong },
  lead: { marginTop: -12, fontFamily: font.sans, fontSize: 14, color: color.stone700 },
  note: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceBand,
  },
  noteText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: color.stone700 },
  bold: { fontFamily: font.sansBold, color: semantic.textStrong },
  card: { gap: 8, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  cardCurrent: { borderColor: color.jade700, borderWidth: 2 },
  title: { fontFamily: font.sansBold, fontSize: 17, color: semantic.textStrong },
  desc: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: color.stone700 },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: semantic.borderDefault,
  },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: MIN_TOUCH, paddingHorizontal: 4 },
  linkText: { fontFamily: font.sansSemiBold, fontSize: 15, color: semantic.textBrand },
  ghost: { marginLeft: 'auto' },
  ghostText: { fontFamily: font.sansSemiBold, fontSize: 14, color: color.stone700 },
  scrim: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: color.scrim },
  dialog: { gap: 12, padding: 20, borderRadius: 16, backgroundColor: semantic.surfaceCard },
  danger: { minHeight: CONTROL_HEIGHT, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: light.red800 },
  dangerText: { fontFamily: font.sansSemiBold, fontSize: fontSize.lg, color: color.paper },
}));

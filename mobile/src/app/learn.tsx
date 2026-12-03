import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { requestJson } from '../api/client';
import { parseCourseList, parseLearningPath, type LearningPath } from '../api/learning-contract';
import { useSession } from '../auth/session-context';
import { levelLabel } from '../learn/format';
import { onboardingRoute } from '../learn/onboarding-api';
import { routeForOnboarding } from '../learn/onboarding-routing';
import { openLesson } from '../learn/navigation';
import { useResource } from '../learn/use-resource';
import { color, font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, semantic } from '../theme/tokens';
import { Icon } from '../ui/icon';
import { LessonTrail } from '../ui/lesson-trail';
import { ScreenState, StaleBanner } from '../ui/screen-state';
import { TabBar } from '../ui/tab-bar';

/** path.html as a lesson trail (PO 30/11/2026), data from GET /learning/path. */
export default function LearnPathScreen() {
  const session = useSession();
  const { data, status, retry } = useResource(async (s) => {
    const [path, courses] = await Promise.all([
      requestJson(s, '/learning/path', parseLearningPath),
      requestJson(s, '/learning/courses', parseCourseList),
    ]);
    return { path, courseCode: courses.find((c) => c.isCurrent)?.code ?? null };
  });

  useEffect(() => {
    if (!data || data.path.nextStep === 'ready') return;
    const step = data.path.nextStep;
    let live = true;
    onboardingRoute(session, data.path.nextStep)
      .then((route) => {
        if (live && route) router.replace(route);
      })
      .catch(() => {
        // Saved goal unreadable: fall back to the goal-free route for this step.
        const route = routeForOnboarding(step, null);
        if (live && route) router.replace(route);
      });
    return () => {
      live = false;
    };
  }, [data, session]);

  const next = data?.path.nextLesson ?? null;
  // The tab bar adds the home-indicator inset below its 56pt row; the card sits 10pt above it.
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
      <View style={styles.head}>
        <Text style={styles.logo}>Hán Lộ</Text>
      </View>
      <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent}>
        {data ? (
          <>
            {data.courseCode ? (
              <Pressable
                accessibilityRole="link"
                onPress={() => router.push(`/courses/${encodeURIComponent(data.courseCode ?? '')}`)}
                style={styles.courseLink}
              >
                <Text style={styles.courseLinkText}>Xem theo khoá</Text>
                <Icon name="chevron-right" size={18} color={color.jade800} />
              </Pressable>
            ) : null}
            <PathLevels path={data.path} />
            <StaleBanner status={status} onRetry={retry} />
          </>
        ) : (
          <ScreenState status={status} onRetry={retry} />
        )}
      </ScrollView>
      {next ? (
        <View style={[styles.next, { bottom: 66 + insets.bottom }]} accessibilityLabel="Bài tiếp theo">
          <Icon name="book-open" size={22} color={color.jade700} />
          <View style={styles.grow}>
            <Text style={styles.nextLabel}>Bài tiếp theo</Text>
            <Text style={styles.nextTitle} numberOfLines={2}>
              {next.title}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Bắt đầu bài ${next.title}`}
            onPress={() =>
              openLesson(
                { id: next.lessonId, title: next.title },
                `${levelLabel(next.levelCode)} • Bài ${next.position}`,
              )
            }
            style={styles.nextBtn}
          >
            <Text style={styles.nextBtnText}>Bắt đầu</Text>
            <Icon name="arrow-right" size={15} strokeWidth={2.2} color="#ffffff" />
          </Pressable>
        </View>
      ) : null}
      <TabBar current="learn" />
    </SafeAreaView>
  );
}

function PathLevels({ path }: { path: LearningPath }) {
  const initial = path.goal?.targetLevelCode ?? 'HSK1';
  const [code, setCode] = useState(path.levels.some((l) => l.code === initial) ? initial : path.levels[0]?.code);
  const level = path.levels.find((l) => l.code === code);
  const label = levelLabel(code ?? '');
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabs}
        accessibilityRole="tablist"
        accessibilityLabel="Cấp độ HSK"
      >
        {path.levels.map((l) => {
          const on = l.code === code;
          return (
            <Pressable
              key={l.code}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setCode(l.code)}
              style={styles.tab}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{levelLabel(l.code)}</Text>
              {on ? <View style={styles.tabLine} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={styles.panel}>
        <Text accessibilityRole="header" style={styles.title}>
          Lộ trình {label}
        </Text>
        {level && level.lessons.length > 0 ? (
          <>
            <Text style={styles.sub}>{`Hoàn thành ${level.lessonCount} bài để nắm vững ${label}`}</Text>
            <LessonTrail
              lessons={level.lessons}
              onOpen={(lesson) => openLesson(lesson, `${label} • Bài ${lesson.position}`)}
              onLocked={(lesson) => openLesson(lesson, `${label} • Bài ${lesson.position}`, true)}
            />
          </>
        ) : (
          <Text style={styles.sub}>{`${label} chưa mở.`}</Text>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  head: { height: 59, justifyContent: 'center', paddingHorizontal: 16, paddingBottom: 12 },
  logo: { fontFamily: font.serifBold, fontSize: 24, color: '#ffffff' },
  sheet: { flex: 1, marginTop: -12, borderTopLeftRadius: 12, borderTopRightRadius: 12, backgroundColor: semantic.surfaceCanvas },
  sheetContent: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingBottom: 72 },
  courseLink: { flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', minHeight: MIN_TOUCH, paddingHorizontal: 16 },
  courseLinkText: { fontFamily: font.sansSemiBold, fontSize: 15, color: color.jade800 },
  tabs: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: semantic.borderDefault, paddingLeft: 11, paddingRight: 6 },
  tab: { minWidth: MIN_TOUCH, height: MIN_TOUCH, justifyContent: 'flex-end', paddingHorizontal: 11, paddingBottom: 10 },
  tabText: { fontFamily: font.sansMedium, fontSize: 12, color: '#3c4757' },
  tabTextOn: { fontFamily: font.sansBold, fontSize: 12.5, color: color.jade700 },
  tabLine: { position: 'absolute', left: 11, right: 11, bottom: -1, height: 3, borderRadius: 3, backgroundColor: color.jade600 },
  panel: { paddingHorizontal: 16, paddingTop: 14 },
  title: { fontFamily: font.sansBold, fontSize: 15.5, lineHeight: 20, color: semantic.textStrong },
  sub: { marginTop: 2, fontFamily: font.sans, fontSize: 12, lineHeight: 16, color: semantic.textMuted },
  next: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    minHeight: 52,
    paddingLeft: 11,
    paddingRight: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: color.paper,
  },
  grow: { flex: 1, minWidth: 0 },
  nextLabel: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textStrong },
  nextTitle: { fontFamily: font.sansSemiBold, fontSize: 14, color: semantic.textStrong },
  nextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minWidth: 105,
    minHeight: MIN_TOUCH,
    borderRadius: 8,
    backgroundColor: color.jade800,
  },
  nextBtnText: { fontFamily: font.sansBold, fontSize: fontSize.xs, color: '#ffffff' },
});

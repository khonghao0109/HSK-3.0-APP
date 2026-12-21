import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { PressScale } from '../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestJson } from '../api/client';
import { parseCourseList, parseLearningPath, type LearningPath } from '../api/learning-contract';
import { useSession } from '../auth/session-context';
import { levelLabel } from '../learn/format';
import { onboardingRoute } from '../learn/onboarding-api';
import { routeForOnboarding } from '../learn/onboarding-routing';
import { openLesson } from '../learn/navigation';
import { useResource } from '../learn/use-resource';
import { color, font, LEARNER_MAX_WIDTH, MIN_TOUCH, semantic } from '../theme/tokens';
import { Icon } from '../ui/icon';
import { LessonTrail } from '../ui/lesson-trail';
import { NextLessonBar } from '../ui/next-lesson-bar';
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
              <PressScale
                accessibilityRole="link"
                onPress={() => router.push(`/courses/${encodeURIComponent(data.courseCode ?? '')}`)}
                style={styles.courseLink}
              >
                <Text style={styles.courseLinkText}>Xem theo khoá</Text>
                <Icon name="chevron-right" size={18} color={semantic.textBrand} />
              </PressScale>
            ) : null}
            <PathLevels path={data.path} />
            <StaleBanner status={status} onRetry={retry} />
          </>
        ) : (
          <ScreenState status={status} onRetry={retry} />
        )}
      </ScrollView>
      {next ? (
        <NextLessonBar
          title={next.title}
          action="Bắt đầu"
          actionLabel={`Bắt đầu bài ${next.title}`}
          onPress={() => openLesson({ id: next.lessonId, title: next.title }, `${levelLabel(next.levelCode)} • Bài ${next.position}`)}
        />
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
            <PressScale
              key={l.code}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setCode(l.code)}
              style={[styles.tab, on && styles.tabOn]}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{levelLabel(l.code)}</Text>
              {on ? <View style={styles.tabLine} /> : null}
            </PressScale>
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

// m02.css `--m02-hairline`.
const HAIRLINE = semantic.borderDefault;

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.textStrong },
  head: { height: 59, justifyContent: 'center', paddingHorizontal: 16, paddingBottom: 12 },
  logo: { fontFamily: font.serifBold, fontSize: 24, color: color.paper },
  sheet: { flex: 1, marginTop: -12, borderTopLeftRadius: 12, borderTopRightRadius: 12, backgroundColor: semantic.surfaceCanvas },
  sheetContent: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingBottom: 72 },
  courseLink: { flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', minHeight: MIN_TOUCH, paddingHorizontal: 16 },
  courseLinkText: { fontFamily: font.sansSemiBold, fontSize: 15, color: semantic.textBrand },
  // `.path-tabs`/`.path-tab` of m02.css: 11px labels, the picked one 12.5px bold and wider.
  tabs: { flexGrow: 0, height: 45, borderBottomWidth: 1, borderBottomColor: HAIRLINE, paddingLeft: 11, paddingRight: 6 },
  tab: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, justifyContent: 'flex-end', paddingHorizontal: 6, paddingBottom: 10 },
  tabOn: { paddingHorizontal: 11 },
  tabText: { fontFamily: font.sansMedium, fontSize: 11, color: color.slate700 },
  tabTextOn: { fontFamily: font.sansBold, fontSize: 12.5, color: semantic.textBrand },
  tabLine: { position: 'absolute', left: 11, right: 11, bottom: -1, height: 3, borderRadius: 3, backgroundColor: color.jade600 },
  panel: { paddingHorizontal: 16, paddingTop: 14 },
  title: { fontFamily: font.sansBold, fontSize: 15.5, lineHeight: 20, color: semantic.textStrong },
  sub: { marginTop: 2, fontFamily: font.sans, fontSize: 12, lineHeight: 16, color: semantic.textMuted },
});

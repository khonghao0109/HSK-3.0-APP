import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestJson } from '../api/client';
import { parseLearningHome, type LearningHome } from '../api/learning-contract';
import { useSession } from '../auth/session-context';
import { homeDateLabel, levelLabel, percentOf, TOAST_COMING_SOON, TOAST_NOTIFICATIONS } from '../learn/format';
import { onboardingRoute } from '../learn/onboarding-api';
import { routeForOnboarding } from '../learn/onboarding-routing';
import { openLesson } from '../learn/navigation';
import { useResource } from '../learn/use-resource';
import { color, font, LEARNER_MAX_WIDTH, MIN_TOUCH, semantic } from '../theme/tokens';
import { Button } from '../ui/button';
import { Icon, type IconName } from '../ui/icon';
import { ProgressBar } from '../ui/progress';
import { ScreenState, StaleBanner } from '../ui/screen-state';
import { TabBar } from '../ui/tab-bar';
import { useToast } from '../ui/toast';

const EXPLORE: { label: string; icon: IconName; bg: string; fg: string }[] = [
  { label: 'Thi thử', icon: 'trophy', bg: '#fff4d6', fg: '#9a5b00' },
  { label: 'Phát âm', icon: 'mic', bg: color.red100, fg: '#b3261e' },
  { label: 'Đọc hiểu', icon: 'book-open', bg: color.jade50, fg: color.jade800 },
  { label: 'Tài liệu', icon: 'file-text', bg: '#e8f0fe', fg: '#1d4ed8' },
  { label: 'Trợ lý AI', icon: 'sparkles', bg: '#f1ebfd', fg: '#6d28d9' },
  { label: 'Hội thoại', icon: 'message-circle', bg: color.jade50, fg: color.jade800 },
  { label: 'Nhận diện chữ', icon: 'file-stack', bg: '#e8f0fe', fg: '#1d4ed8' },
  { label: 'Hỗ trợ', icon: 'help-circle', bg: '#fff4d6', fg: '#9a5b00' },
];


/** home.html / home-course.html, with the web's approved copy ("Hôm nay", no XP card). */
export default function HomeScreen() {
  const session = useSession();
  const { show, toast } = useToast();
  const { data, status, retry } = useResource((s) => requestJson(s, '/learning/home', parseLearningHome));
  // Coming back (e.g. after "Học khoá này") reloads; the old data stays visible meanwhile.
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) retry();
      focused.current = true;
    }, [retry]),
  );

  useEffect(() => {
    if (!data || data.nextStep === 'ready') return;
    const step = data.nextStep;
    let live = true;
    onboardingRoute(session, data.nextStep)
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

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <Image source={require('../../assets/home-header-art.png')} style={styles.heroArt} accessibilityIgnoresInvertColors />
          <View style={styles.heroTop}>
            <Text style={styles.logo}>Hán Lộ</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Thông báo"
              onPress={() => show(TOAST_NOTIFICATIONS)}
              style={styles.iconBtn}
            >
              <Icon name="bell" size={25.6} color="#ffffff" />
            </Pressable>
          </View>
          <View style={styles.greet}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hồ sơ"
              onPress={() => router.replace('/profile')}
              style={styles.avatar}
            >
              <Icon name="user" size={32} color={color.navy900} />
            </Pressable>
            <View>
              <Text accessibilityRole="header" style={styles.h1}>
                Hôm nay
              </Text>
              <Text style={styles.date}>{homeDateLabel(new Date())}</Text>
            </View>
          </View>
        </View>
        <View style={styles.body}>
          {data ? <HomeBody home={data} onToast={show} /> : <ScreenState status={status} onRetry={retry} />}
          {data ? <StaleBanner status={status} onRetry={retry} /> : null}
        </View>
      </ScrollView>
      {toast}
      <TabBar current="home" />
    </SafeAreaView>
  );
}

function HomeBody({ home, onToast }: { home: LearningHome; onToast: (text: string) => void }) {
  const goal = home.dailyGoal;
  const course = home.currentCourse ?? null;
  const lesson = home.continueLesson;
  return (
    <>
      <View style={styles.stats}>
        <View
          style={styles.stat}
          accessible
          accessibilityLabel={`Mục tiêu hôm nay: ${goal ? `${goal.minutesToday} trên ${goal.targetMinutes} phút` : 'Chưa có mục tiêu'}`}
        >
          <Text style={styles.statTitle}>Mục tiêu hôm nay</Text>
          <View style={[styles.gauge, goal && goal.minutesToday >= goal.targetMinutes && styles.gaugeDone]}>
            <Text style={styles.gaugeValue}>
              {goal ? goal.minutesToday : '—'}
              {goal ? <Text style={styles.gaugeSmall}>/{goal.targetMinutes}</Text> : null}
            </Text>
            <Text style={styles.gaugeUnit}>phút</Text>
          </View>
        </View>
        <View style={styles.stat} accessible accessibilityLabel={`Chuỗi ngày học: ${home.streakDays} ngày`}>
          <Text style={styles.statTitle}>Chuỗi ngày học</Text>
          <View style={styles.streak}>
            <Icon name="flame" size={38} color={color.cinnabar600} />
            <View>
              <Text style={styles.streakValue}>{home.streakDays}</Text>
              <Text style={styles.streakUnit}>ngày</Text>
            </View>
          </View>
        </View>
      </View>

      {course ? (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text accessibilityRole="header" style={styles.section}>
              Khoá đang học
            </Text>
            <Pressable accessibilityRole="link" onPress={() => router.push('/courses')} style={styles.link}>
              <Text style={styles.linkText}>Đổi khoá</Text>
              <Icon name="chevron-right" size={18} color={color.jade800} />
            </Pressable>
          </View>
          <Text style={styles.courseTitle}>{course.title}</Text>
          <View style={styles.progMeta}>
            <Text style={styles.progText}>
              <Text style={styles.progStrong}>{course.progress.completedLessons}</Text>/{course.progress.totalLessons} bài đã xong
            </Text>
            <Text style={styles.progText}>{percentOf(course.progress.completedLessons, course.progress.totalLessons)}%</Text>
          </View>
          <ProgressBar
            label="Tiến độ khoá"
            value={percentOf(course.progress.completedLessons, course.progress.totalLessons)}
          />
          {course.nextLesson ? (
            <>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`Bài ${course.nextLesson.position}: ${course.nextLesson.title}, xem lộ trình khoá`}
                onPress={() => router.push(`/courses/${encodeURIComponent(course.code)}`)}
                style={styles.next}
              >
                <View style={styles.no}>
                  <Text style={styles.noText}>{course.nextLesson.position}</Text>
                </View>
                <View style={styles.grow}>
                  <Text style={styles.nextMeta}>
                    Bài {course.nextLesson.position} · đã học {course.nextLesson.completionPercent}%
                  </Text>
                  <Text style={styles.nextTitle}>{course.nextLesson.title}</Text>
                </View>
                <Icon name="chevron-right" size={20} color={color.navy900} />
              </Pressable>
              <Button
                label="Học tiếp"
                accessibilityLabel={`Học tiếp bài ${course.nextLesson.title}`}
                trailing="arrow-right"
                onPress={() =>
                  course.nextLesson &&
                  openLesson({ id: course.nextLesson.lessonId, title: course.nextLesson.title }, `Bài ${course.nextLesson.position}`)
                }
              />
            </>
          ) : (
            <Button
              variant="outline-navy"
              label="Xem lộ trình khoá"
              onPress={() => router.push(`/courses/${encodeURIComponent(course.code)}`)}
            />
          )}
        </View>
      ) : lesson ? (
        <>
          <Text accessibilityRole="header" style={styles.section}>
            Tiếp tục học
          </Text>
          <Pressable accessibilityRole="link" onPress={() => openLesson({ id: lesson.lessonId, title: lesson.title }, `${levelLabel(lesson.levelCode)} • Bài ${lesson.position}`)} style={[styles.card, styles.lessonRow]}>
            <View style={styles.lessonArt}>
              <Icon name="book-open" size={24} color={color.jade800} />
            </View>
            <View style={styles.grow}>
              <Text style={styles.nextTitle}>{lesson.title}</Text>
              <Text style={styles.nextMeta}>{`${levelLabel(lesson.levelCode)} • Bài ${lesson.position}`}</Text>
              <ProgressBar label={`Tiến độ bài ${lesson.title}`} value={lesson.completionPercent} />
            </View>
            <Icon name="chevron-right" size={20} color={color.navy900} />
          </Pressable>
        </>
      ) : null}

      <Text accessibilityRole="header" style={styles.section}>
        Khám phá
      </Text>
      <View style={styles.explore}>
        {EXPLORE.map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            onPress={() => onToast(TOAST_COMING_SOON)}
            style={styles.exploreItem}
          >
            <View style={[styles.exploreIcon, { backgroundColor: item.bg }]}>
              <Icon name={item.icon} size={22} color={item.fg} />
            </View>
            <Text style={styles.exploreLabel}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  scroll: { flexGrow: 1, backgroundColor: semantic.surfaceCanvas },
  hero: { backgroundColor: color.navy900, paddingTop: 4, paddingHorizontal: 18, paddingBottom: 58, overflow: 'hidden' },
  heroArt: { position: 'absolute', top: 13, right: 7, width: 128, height: 107 },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logo: { minHeight: MIN_TOUCH, textAlignVertical: 'center', paddingTop: 8, fontFamily: font.serifBold, fontSize: 24, color: '#ffffff' },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  greet: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 2 },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.85)',
    backgroundColor: color.cream50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  h1: { fontFamily: font.sansSemiBold, fontSize: 20, lineHeight: 25, color: '#ffffff' },
  date: { marginTop: 2, fontFamily: font.sans, fontSize: 13, color: '#e7ebf5' },
  body: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', marginTop: -49, paddingHorizontal: 15, paddingBottom: 20, gap: 8 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: {
    flex: 1,
    minHeight: 106,
    alignItems: 'center',
    paddingTop: 9,
    paddingHorizontal: 8,
    paddingBottom: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  statTitle: { fontFamily: font.sansMedium, fontSize: 12, color: color.navy900 },
  gauge: {
    marginTop: 6,
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 7,
    borderColor: color.jade600,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gaugeDone: { borderColor: color.jade800 },
  gaugeValue: { fontFamily: font.sansBold, fontSize: 20, color: color.navy900 },
  gaugeSmall: { fontFamily: font.sansMedium, fontSize: 13 },
  gaugeUnit: { fontFamily: font.sans, fontSize: 12, color: color.navy900 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 12 },
  streakValue: { fontFamily: font.sansSemiBold, fontSize: 32, lineHeight: 34, color: color.navy900 },
  streakUnit: { fontFamily: font.sansSemiBold, fontSize: 15, color: color.navy900 },
  section: { marginTop: 6, fontFamily: font.sansBold, fontSize: 15, color: color.navy900 },
  card: {
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: MIN_TOUCH, paddingHorizontal: 4 },
  linkText: { fontFamily: font.sansSemiBold, fontSize: 15, color: color.jade800 },
  courseTitle: { fontFamily: font.sansBold, fontSize: 16, color: color.navy900 },
  progMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  progText: { fontFamily: font.sans, fontSize: 13, color: semantic.textMuted },
  progStrong: { fontFamily: font.sansBold, color: color.navy900 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: MIN_TOUCH, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#f8f1e4' },
  no: { width: 30, height: 30, borderRadius: 15, backgroundColor: color.jade800, alignItems: 'center', justifyContent: 'center' },
  noText: { fontFamily: font.sansBold, fontSize: 13, color: '#ffffff' },
  grow: { flex: 1, gap: 2 },
  nextMeta: { fontFamily: font.sans, fontSize: 12, color: color.stone600 },
  nextTitle: { fontFamily: font.sansBold, fontSize: 15, color: color.navy900 },
  lessonRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lessonArt: { width: 44, height: 44, borderRadius: 12, backgroundColor: color.jade50, alignItems: 'center', justifyContent: 'center' },
  explore: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  exploreItem: { width: '25%', alignItems: 'center', gap: 6, minHeight: MIN_TOUCH, paddingVertical: 4 },
  exploreIcon: { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  exploreLabel: { fontFamily: font.sansMedium, fontSize: 12, color: color.navy900, textAlign: 'center' },
});

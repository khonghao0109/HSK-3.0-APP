import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { PressScale } from '../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { requestJson } from '../api/client';
import { parseLearningHome, type LearningHome } from '../api/learning-contract';
import { parseReviewDue } from '../api/review-contract';
import { useSession } from '../auth/session-context';
import { homeDateLabel, levelLabel, percentOf, TOAST_COMING_SOON, TOAST_NOTIFICATIONS } from '../learn/format';
import { onboardingRoute } from '../learn/onboarding-api';
import { routeForOnboarding } from '../learn/onboarding-routing';
import { openAssistant, openCourses, openExams, openLesson, openOcr, openPronunciation, openSupport, openVideos } from '../learn/navigation';
import { useResource } from '../learn/use-resource';
import { useAiStatus } from '../ai/use-ai-status';
import { makeStyles, type Theme, useTheme } from '../theme/theme';
import { font, LEARNER_MAX_WIDTH, MIN_TOUCH } from '../theme/tokens';
import { Button } from '../ui/button';
import { Icon, type IconName } from '../ui/icon';
import { ProgressBar } from '../ui/progress';
import { ScreenState, StaleBanner } from '../ui/screen-state';
import { TabBar } from '../ui/tab-bar';
import { useToast } from '../ui/toast';

// `.home-explore__icon--*` of docs/ui_reference/mobile/css/m02.css.
/**
 * Without `open` the tile says the feature is coming (Q16: only "Đọc hiểu" and "Tài liệu" are left, Q530).
 * For an account without the chat (chat-spec §1.3), `ai: 'hidden'` is left out and `ai: 'soon'` says so too.
 */
const explore = ({ color, exploreTile }: Theme): { label: string; icon: IconName; bg: string; fg: string; open?: () => void; ai?: 'hidden' | 'soon' }[] => {
  const AMBER = exploreTile.amber;
  const RED = exploreTile.red;
  const JADE = { bg: color.jade50, fg: color.jade700 };
  const BLUE = exploreTile.blue;
  const VIOLET = { bg: color.violet100, fg: color.violet700 };
  return [
    { label: 'Thi thử', icon: 'trophy', ...AMBER, open: openExams },
    { label: 'Video', icon: 'play', ...VIOLET, open: openVideos },
    { label: 'Phát âm', icon: 'mic', ...RED, open: openPronunciation },
    { label: 'Đọc hiểu', icon: 'book-open', ...JADE },
    { label: 'Tài liệu', icon: 'file-text', ...BLUE },
    { label: 'Trợ lý AI', icon: 'sparkles', ...VIOLET, open: openAssistant, ai: 'hidden' },
    { label: 'Hội thoại', icon: 'message-circle', ...JADE, open: openAssistant, ai: 'soon' },
    { label: 'Nhận diện chữ', icon: 'file-stack', ...BLUE, open: openOcr },
    { label: 'Hỗ trợ', icon: 'help-circle', ...AMBER, open: openSupport },
  ];
};


/** home.html / home-course.html, with the web's approved copy ("Hôm nay", no XP card). */
export default function HomeScreen() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const session = useSession();
  const { show, toast } = useToast();
  const { data, status, retry } = useResource((s) => requestJson(s, '/learning/home', parseLearningHome));
  // The review card is optional: without the overview it is left out, home still works.
  const review = useResource((s) => requestJson(s, '/review/overview', parseReviewDue));
  const reviewRetry = review.retry;
  // The "Trợ lý AI" tile exists only while this says the account has the chat (chat-spec §1.3).
  const { ai, reload: aiReload } = useAiStatus();
  // Coming back (e.g. after "Học khoá này") reloads; the old data stays visible meanwhile.
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) {
        retry();
        reviewRetry();
        aiReload();
      }
      focused.current = true;
    }, [retry, reviewRetry, aiReload]),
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
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <Text style={styles.logo}>Hán Lộ</Text>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel="Thông báo"
              onPress={() => show(TOAST_NOTIFICATIONS)}
              style={styles.iconBtn}
            >
              <Icon name="bell" size={25.6} color={semantic.textStrong} />
            </PressScale>
          </View>
          <View style={styles.greet}>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel="Hồ sơ"
              onPress={() => router.replace('/profile')}
              style={styles.avatar}
            >
              <Icon name="user" size={32} color={semantic.textStrong} />
            </PressScale>
            <View>
              <Text accessibilityRole="header" style={styles.h1}>
                Hôm nay
              </Text>
              <Text style={styles.date}>{homeDateLabel(new Date())}</Text>
            </View>
          </View>
        </View>
        <View style={styles.body}>
          {data ? <HomeBody home={data} due={review.data?.dueToday ?? null} assistant={ai?.available === true} onToast={show} /> : <ScreenState status={status} onRetry={retry} />}
          {data ? <StaleBanner status={status} onRetry={retry} /> : null}
        </View>
      </ScrollView>
      {toast}
      <TabBar current="home" />
    </SafeAreaView>
  );
}

/** `.home-gauge`: the web's arc of minutesToday/target from 225° (0/15 is an empty ring). */
function GoalGauge({ minutes, target, size }: { minutes: number; target: number; size: number }) {
  const { color } = useTheme();
  const r = (GAUGE - GAUGE_STROKE) / 2;
  const length = 2 * Math.PI * r;
  const on = target > 0 ? length * Math.min(1, minutes / target) : 0;
  const c = GAUGE / 2;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${GAUGE} ${GAUGE}`} style={StyleSheet.absoluteFill}>
      <Circle cx={c} cy={c} r={r} stroke={color.slate200} strokeWidth={GAUGE_STROKE} fill="none" />
      <Circle
        testID="gauge-arc"
        cx={c}
        cy={c}
        r={r}
        stroke={color.jade700}
        strokeWidth={GAUGE_STROKE}
        fill="none"
        strokeDasharray={[on, length - on]}
        // SVG starts at 3 o'clock; CSS conic `from 225deg` starts 135° further clockwise.
        rotation={135}
        origin={`${c}, ${c}`}
      />
    </Svg>
  );
}
const GAUGE = 72;
const GAUGE_STROKE = 7;
// The ring grows with the text inside it; more would not fit half of a 320-point phone.
const GAUGE_MAX_SCALE = 1.6;

function HomeBody({ home, due, assistant, onToast }: { home: LearningHome; due: number | null; assistant: boolean; onToast: (text: string) => void }) {
  const styles = useStyles();
  const theme = useTheme();
  const { color, semantic } = theme;
  const goal = home.dailyGoal;
  const gauge = GAUGE * Math.max(1, Math.min(GAUGE_MAX_SCALE, useWindowDimensions().fontScale));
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
          <View testID="goal-gauge" style={[styles.gauge, { width: gauge, height: gauge }]}>
            <GoalGauge size={gauge} minutes={goal?.minutesToday ?? 0} target={goal?.targetMinutes ?? 0} />
            <Text maxFontSizeMultiplier={GAUGE_MAX_SCALE} style={styles.gaugeValue}>
              {goal ? goal.minutesToday : '—'}
              {goal ? <Text maxFontSizeMultiplier={GAUGE_MAX_SCALE} style={styles.gaugeSmall}>/{goal.targetMinutes}</Text> : null}
            </Text>
            <Text maxFontSizeMultiplier={GAUGE_MAX_SCALE} style={styles.gaugeUnit}>phút</Text>
          </View>
        </View>
        <View style={styles.stat} accessible accessibilityLabel={`Chuỗi ngày học: ${home.streakDays} ngày`}>
          <Text style={styles.statTitle}>Chuỗi ngày học</Text>
          <View style={styles.streak}>
            <Image source={require('../../assets/fire.png')} style={styles.fire} accessibilityIgnoresInvertColors />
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
            <Text accessibilityRole="header" style={[styles.section, styles.cardTitle]}>
              Khoá đang học
            </Text>
            <PressScale accessibilityRole="link" onPress={() => openCourses()} style={styles.link}>
              <Text style={styles.linkText}>Đổi khoá</Text>
              <Icon name="chevron-right" size={18} color={semantic.textBrand} />
            </PressScale>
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
              <PressScale
                accessibilityRole="link"
                accessibilityLabel={`Bài ${course.nextLesson.position}: ${course.nextLesson.title}, xem lộ trình khoá`}
                onPress={() => openCourses(course.code)}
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
                <Icon name="chevron-right" size={20} color={semantic.textStrong} />
              </PressScale>
              <Button
                size="md"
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
              size="md"
              variant="outline-navy"
              label="Xem lộ trình khoá"
              onPress={() => openCourses(course.code)}
            />
          )}
        </View>
      ) : lesson ? (
        <>
          <Text accessibilityRole="header" style={styles.section}>
            Tiếp tục học
          </Text>
          <PressScale accessibilityRole="link" onPress={() => openLesson({ id: lesson.lessonId, title: lesson.title }, `${levelLabel(lesson.levelCode)} • Bài ${lesson.position}`)} style={[styles.card, styles.lessonRow]}>
            <View style={styles.lessonArt}>
              <Icon name="book-open" size={24} color={semantic.textBrand} />
            </View>
            <View style={styles.grow}>
              <Text style={styles.nextTitle}>{lesson.title}</Text>
              <Text style={styles.nextMeta}>{`${levelLabel(lesson.levelCode)} • Bài ${lesson.position}`}</Text>
              <ProgressBar label={`Tiến độ bài ${lesson.title}`} value={lesson.completionPercent} />
            </View>
            <Icon name="chevron-right" size={20} color={semantic.textStrong} />
          </PressScale>
        </>
      ) : null}

      {due !== null ? (
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={`Ôn tập: ${due > 0 ? `${due} thẻ đến hạn ôn` : 'Không có thẻ đến hạn'}`}
          onPress={() => router.replace('/review')}
          style={styles.review}
        >
          <Image source={require('../../assets/review-icon.png')} style={styles.reviewIcon} accessibilityIgnoresInvertColors />
          <View style={styles.grow}>
            <Text style={styles.reviewTitle}>Ôn tập</Text>
            {/* The overview has one total, not words/grammar apart like the mockup; web copy when 0. */}
            <Text style={styles.reviewText}>{due > 0 ? `${due} thẻ đến hạn ôn` : 'Không có thẻ đến hạn'}</Text>
          </View>
          {/* Not the mockup's review-calendar.png: it has a red "15" drawn in, which would be a wrong count (Q440). */}
          <View style={styles.reviewArt}>
            <Icon name="calendar" size={40} color={color.amber500} />
          </View>
        </PressScale>
      ) : null}

      <Text accessibilityRole="header" style={styles.section}>
        Khám phá
      </Text>
      <View testID="home-explore" style={styles.explore}>
        {explore(theme).filter((item) => assistant || item.ai !== 'hidden').map((item) => (
          <PressScale
            key={item.label}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            onPress={(assistant || !item.ai ? item.open : undefined) ?? (() => onToast(TOAST_COMING_SOON))}
            style={styles.exploreItem}
          >
            <View style={[styles.exploreIcon, { backgroundColor: item.bg }]}>
              <Icon name={item.icon} size={20} strokeWidth={2} color={item.fg} />
            </View>
            <Text style={styles.exploreLabel}>{item.label}</Text>
          </PressScale>
        ))}
      </View>
    </>
  );
}

const useStyles = makeStyles(({ semantic, color }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceHeader },
  scroll: { flexGrow: 1, backgroundColor: semantic.surfaceCanvas },
  hero: { backgroundColor: semantic.surfaceHeader, paddingTop: 4, paddingHorizontal: 18, paddingBottom: 58, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logo: { minHeight: MIN_TOUCH, textAlignVertical: 'center', paddingTop: 8, fontFamily: font.serifBold, fontSize: 24, color: semantic.textStrong },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', marginRight: -8 },
  greet: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 2 },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 3,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  h1: { fontFamily: font.sansSemiBold, fontSize: 20, lineHeight: 25, color: semantic.textStrong },
  date: { marginTop: 2, fontFamily: font.sans, fontSize: 13, color: semantic.textMuted },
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
  statTitle: { fontFamily: font.sansMedium, fontSize: 12, color: semantic.textStrong },
  gauge: { marginTop: 5, alignItems: 'center', justifyContent: 'center' },
  fire: { width: 36, height: 38 },
  gaugeValue: { fontFamily: font.sansBold, fontSize: 20, color: semantic.textStrong },
  gaugeSmall: { fontFamily: font.sansMedium, fontSize: 13 },
  gaugeUnit: { fontFamily: font.sans, fontSize: 12, color: semantic.textStrong },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 12 },
  streakValue: { fontFamily: font.sansSemiBold, fontSize: 32, lineHeight: 34, color: semantic.textStrong },
  streakUnit: { fontFamily: font.sansSemiBold, fontSize: 15, color: semantic.textStrong },
  section: { marginTop: 6, fontFamily: font.sansBold, fontSize: 15, color: semantic.textStrong },
  card: {
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  // With large text "Đổi khoá" drops under the heading instead of running off the card.
  cardHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8 },
  cardTitle: { flexShrink: 1 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: MIN_TOUCH, paddingHorizontal: 4 },
  linkText: { fontFamily: font.sansSemiBold, fontSize: 15, color: semantic.textBrand },
  courseTitle: { fontFamily: font.sansBold, fontSize: 16, color: semantic.textStrong },
  progMeta: { flexDirection: 'row', justifyContent: 'space-between' },
  progText: { fontFamily: font.sans, fontSize: 13, color: semantic.textMuted },
  progStrong: { fontFamily: font.sansBold, color: semantic.textStrong },
  next: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: MIN_TOUCH, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: semantic.surfaceBand },
  no: { width: 30, height: 30, borderRadius: 15, backgroundColor: semantic.actionPrimary, alignItems: 'center', justifyContent: 'center' },
  noText: { fontFamily: font.sansBold, fontSize: 13, color: semantic.onAction },
  grow: { flex: 1, gap: 2 },
  nextMeta: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted },
  nextTitle: { fontFamily: font.sansBold, fontSize: 15, color: semantic.textStrong },
  lessonRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lessonArt: { width: 44, height: 44, borderRadius: 12, backgroundColor: color.jade50, alignItems: 'center', justifyContent: 'center' },
  review: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
    paddingLeft: 12,
    paddingRight: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  reviewIcon: { width: 29, height: 29 },
  reviewTitle: { fontFamily: font.sansBold, fontSize: 16, color: semantic.textStrong },
  reviewText: { fontFamily: font.sans, fontSize: 13, color: semantic.textStrong },
  reviewArt: { width: 56, height: 48, alignItems: 'center', justifyContent: 'center' },
  // `.home-explore`: the shortcuts sit in one card, 4 per row.
  explore: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 4,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  exploreItem: { width: '25%', alignItems: 'center', gap: 6, minHeight: 76, paddingVertical: 6, paddingHorizontal: 2, borderRadius: 10 },
  exploreIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  exploreLabel: { fontFamily: font.sansSemiBold, fontSize: 12, lineHeight: 15, color: semantic.textStrong, textAlign: 'center' },
}));

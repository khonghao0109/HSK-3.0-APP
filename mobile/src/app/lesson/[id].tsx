import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useRef, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { requestJson } from "../../api/client";
import {
  parseLessonSummary,
  type LessonSummary,
} from "../../api/lesson-contract";
import {
  levelLabel,
  TOAST_COMING_SOON,
  TOAST_LOCKED,
} from "../../learn/format";
import { loadLesson } from "../../learn/lesson-progress";
import { lessonUnits } from "../../learn/lesson-units";
import { openQuiz } from "../../learn/navigation";
import { useResource } from "../../learn/use-resource";
import { continueUnit, LessonUnitsList, openUnit } from "../../ui/lesson-units-list";
import { ScreenState, StaleBanner } from "../../ui/screen-state";
import { color, font, fontSize, MIN_TOUCH, semantic, elevation } from "../../theme/tokens";
import { Icon } from "../../ui/icon";
import { ReportButton } from "../../ui/report-dialog";
import { ProgressBar } from "../../ui/progress";
import { TabBar } from "../../ui/tab-bar";
import { useToast } from "../../ui/toast";
import { useAnnounce } from "../../ui/use-announce";

// Row numbers come from the lesson activity; without it the rows show titles only (no made-up counts).
const ROWS: {
  title: string;
  art: number;
  count: (s: LessonSummary["sections"]) => string;
}[] = [
  {
    title: "Từ vựng",
    art: require("../../../assets/lesson-row-vocab.png"),
    count: (s) => `${s.vocabulary.wordCount} từ mới`,
  },
  {
    title: "Ngữ pháp",
    art: require("../../../assets/lesson-row-grammar.png"),
    count: (s) => `${s.grammar.topicCount} điểm ngữ pháp`,
  },
  {
    title: "Luyện tập",
    art: require("../../../assets/lesson-row-practice.png"),
    count: (s) => `${s.practice.exerciseCount} bài luyện tập`,
  },
];

/** Lesson route. Locked → lesson-locked.html; open → lesson-units.html (M7.7b Pha 2a). */
export default function LessonScreen() {
  const params = useLocalSearchParams<{
    id: string;
    title?: string;
    meta?: string;
    locked?: string;
  }>();
  const { show, toast } = useToast();
  // iOS does not read the toast by itself; only what a report answers needs saying, the lock toasts are on their rows.
  const [said, setSaid] = useState<string | null>(null);
  const announce = useCallback(
    (text: string) => {
      setSaid(text);
      show(text);
    },
    [show],
  );
  useAnnounce(toast ? said : null);
  const locked = params.locked === "1";
  const lessonId = Number(params.id);
  const open = useResource((session) => (locked ? Promise.resolve(null) : loadLesson(session, lessonId)));
  // Coming back from a unit reads the progress again; the old list stays visible meanwhile.
  const focused = useRef(false);
  const reload = open.retry;
  useFocusEffect(
    useCallback(() => {
      if (focused.current) reload();
      focused.current = true;
    }, [reload]),
  );
  const { data } = useResource((session) =>
    locked
      ? requestJson(
          session,
          `/learning/lessons/${encodeURIComponent(params.id)}/activity`,
          parseLessonSummary,
        )
      : Promise.resolve(null),
  );
  const title = data?.lesson.title ?? open.data?.activity.lesson.title ?? params.title ?? "Bài học";
  const badge = data
    ? `${data.level ? `${levelLabel(data.level.code)} • ` : ""}Bài ${data.position}`
    : params.meta;
  const description = data?.lesson.description?.trim() || null;
  const percent = Math.round(data?.progress.completionPercent ?? 0);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại lộ trình"
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/learn")
          }
          style={styles.iconBtn}
        >
          <Icon name="arrow-left" size={22} strokeWidth={2} color={color.paper} />
        </Pressable>
        <Text style={styles.barTitle} numberOfLines={1}>
          {title}
        </Text>
        {/* lesson-units.html has no heart: a 44pt spacer keeps the title centred. */}
        {locked ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Yêu thích bài học"
          onPress={() => show(TOAST_COMING_SOON)}
          style={styles.iconBtn}
        >
          <Icon name="heart" size={22} color={color.paper} />
        </Pressable>
        ) : (
          <View style={styles.iconBtn} />
        )}
      </View>
      {locked ? (
        <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent}>
          <View style={styles.hero}>
            <View style={styles.heroArt}>
              <Icon name="book-open" size={44} color={color.jade700} />
            </View>
            <View style={styles.heroInfo}>
              <Text accessibilityRole="header" style={styles.heroTitle}>
                {title}
              </Text>
              {badge ? (
                <View testID="lesson-badge" style={styles.badge}>
                  <Text style={styles.badgeText}>{badge}</Text>
                </View>
              ) : null}
              {description ? (
                <Text style={styles.desc}>{description}</Text>
              ) : null}
              <View style={styles.heroBar}>
                <ProgressBar label="Tiến độ bài học" value={percent} />
              </View>
              <Text style={styles.pct}>
                <Text style={styles.pctStrong}>{percent}%</Text> hoàn thành
              </Text>
            </View>
          </View>
          <Text accessibilityRole="header" style={styles.section}>
            Nội dung bài học
          </Text>
          {ROWS.map((row) => {
            const count = data ? row.count(data.sections) : null;
            return (
              <Pressable
                key={row.title}
                accessibilityRole="button"
                accessibilityLabel={`${row.title}${count ? `, ${count}` : ""}, đã khoá`}
                accessibilityState={{ disabled: true }}
                onPress={() => show(TOAST_LOCKED)}
                style={styles.row}
              >
                <Image source={row.art} style={styles.rowArt} />
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle}>{row.title}</Text>
                  {count ? <Text style={styles.rowMeta}>{count}</Text> : null}
                </View>
                <Icon
                  name="lock-fill"
                  size={12}
                  strokeWidth={2.4}
                  color={color.stone500}
                />
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tiếp tục học"
            accessibilityState={{ disabled: true }}
            onPress={() => show(TOAST_LOCKED)}
            style={styles.cta}
          >
            <Text style={styles.ctaText}>Tiếp tục học</Text>
            <View style={styles.ctaIcon}>
              <Icon
                name="arrow-right"
                size={18}
                strokeWidth={2}
                color={SLATE_700}
              />
            </View>
          </Pressable>
        </ScrollView>
      ) : (
        <OpenLesson lessonId={lessonId} state={open} onLocked={show} onReported={announce} />
      )}
      {toast}
      <TabBar current="learn" />
    </SafeAreaView>
  );
}

const SLATE_700 = color.slate700;

function OpenLesson({
  lessonId,
  state,
  onLocked,
  onReported,
}: {
  lessonId: number;
  state: ReturnType<typeof useResource<Awaited<ReturnType<typeof loadLesson>>>>;
  onLocked: (text: string) => void;
  onReported: (text: string) => void;
}) {
  const { data, status, retry } = state;
  if (status !== "ready" && !data) {
    return (
      <View style={styles.placeholder}>
        <ScreenState status={status} onRetry={retry} />
      </View>
    );
  }
  if (!data) {
    // lesson-not-found.html (Q41).
    return (
      <View style={styles.placeholder}>
        <View style={styles.nf}>
          <View style={styles.nfArt}>
            <Icon name="book-open" size={34} color={semantic.textMuted} />
          </View>
          <Text accessibilityRole="header" style={styles.nfTitle}>Không tìm thấy bài học</Text>
          <Text style={styles.nfText}>Bài học này không tồn tại hoặc chưa mở.</Text>
          <Pressable accessibilityRole="button" onPress={() => router.replace("/learn")} style={[styles.cta, styles.ctaOpen, styles.nfCta]}>
            <Text style={[styles.ctaText, styles.ctaTextOpen]}>Về lộ trình</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  const { activity, words } = data;
  const units = lessonUnits({ ...activity, words }, activity.state === "locked");
  const next = continueUnit(units);
  // Every unit done but the lesson not: the practice screen completes it (web "Tiếp tục học"), at once
  // when every question has an attempt, by its button when the lesson has none.
  const toFinish = activity.state !== "locked" && activity.progress.status !== "done" && units.every((unit) => unit.done);
  const enabled = toFinish || next !== null;
  const percent = Math.round(activity.progress.completionPercent);
  const badge = `${activity.level ? `${levelLabel(activity.level.code)} • ` : ""}Bài ${activity.position}`;
  return (
    <ScrollView testID="lesson-body" keyboardShouldPersistTaps="handled" style={styles.sheet} contentContainerStyle={styles.sheetContent}>
      <View style={styles.hero}>
        <View style={[styles.heroArt, styles.heroArtSquare]}>
          <Icon name="book-open" size={44} color={color.jade700} />
        </View>
        <View style={styles.heroInfo}>
          <Text accessibilityRole="header" style={styles.heroTitle}>{activity.lesson.title}</Text>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
          {activity.lesson.description?.trim() ? <Text style={styles.desc}>{activity.lesson.description.trim()}</Text> : null}
          <View style={styles.heroBar}>
            <ProgressBar label="Tiến độ bài học" value={percent} />
          </View>
          <Text style={styles.pct}>
            <Text style={styles.pctStrong}>{percent}%</Text> hoàn thành
          </Text>
        </View>
      </View>
      <Text accessibilityRole="header" style={styles.section}>Đơn vị học</Text>
      <LessonUnitsList lessonId={lessonId} units={units} onLocked={onLocked} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Tiếp tục học"
        accessibilityState={{ disabled: !enabled }}
        onPress={() => (toFinish ? openQuiz(lessonId) : next ? openUnit(lessonId, next) : onLocked(TOAST_LOCKED))}
        style={[styles.cta, enabled && styles.ctaOpen, styles.ctaGap]}
      >
        <Text style={[styles.ctaText, enabled && styles.ctaTextOpen]}>Tiếp tục học</Text>
        <View style={styles.ctaIcon}>
          <Icon name="arrow-right" size={18} strokeWidth={2} color={enabled ? color.paper : SLATE_700} />
        </View>
      </Pressable>
      <ReportButton target={{ targetType: "lesson", targetId: lessonId }} label={activity.lesson.title} onDone={onReported} />
      <StaleBanner status={status} onRetry={retry} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.textStrong },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingHorizontal: 6,
  },
  iconBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: "center",
    justifyContent: "center",
  },
  barTitle: {
    flex: 1,
    textAlign: "center",
    fontFamily: font.sansSemiBold,
    fontSize: fontSize.lg,
    color: color.paper,
  },
  // m02.css `.m02-sheet` + `.lesson`.
  // The rounded sheet is the ScrollView itself, so content is not clipped under the bar.
  sheet: {
    flex: 1,
    marginTop: -12,
    backgroundColor: semantic.surfaceCanvas,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  sheetContent: { paddingTop: 18, paddingLeft: 20, paddingRight: 17, paddingBottom: 24 },
  // `.lesson-hero`: 139×116 art, then title, badge, description, progress.
  hero: { flexDirection: "row", gap: 18, alignItems: "flex-start" },
  heroArt: {
    width: 139,
    height: 116,
    borderRadius: 12,
    backgroundColor: color.jade50,
    alignItems: "center",
    justifyContent: "center",
  },
  heroInfo: { flex: 1, minWidth: 0, paddingTop: 2 },
  heroTitle: {
    fontFamily: font.sansBold,
    fontSize: 18,
    lineHeight: 21.6,
    color: semantic.textStrong,
  },
  badge: {
    alignSelf: "flex-start",
    marginTop: 2,
    height: 20,
    paddingHorizontal: 6,
    justifyContent: "center",
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    borderRadius: 6,
    backgroundColor: color.paper,
  },
  badgeText: { fontFamily: font.sansMedium, fontSize: 11.5, color: color.blue800 },
  desc: {
    marginTop: 14,
    fontFamily: font.sans,
    fontSize: 12,
    lineHeight: 14.5,
    color: color.stone700,
  },
  heroBar: { marginTop: 12 },
  pct: {
    marginTop: 5,
    fontFamily: font.sans,
    fontSize: 13,
    color: color.stone700,
  },
  pctStrong: { fontFamily: font.sansSemiBold, color: semantic.textBrand },
  section: {
    marginTop: 16,
    marginBottom: 5,
    fontFamily: font.sansBold,
    fontSize: 15.5,
    lineHeight: 20,
    color: semantic.textStrong,
  },
  // `.lrow`: 49pt row, 36pt art, title over its count, lock at the end.
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: 49,
    marginBottom: 4.8,
    paddingLeft: 13,
    paddingRight: 16.5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: color.paper,
    ...elevation.e1,
  },
  rowArt: { width: 36, height: 32, resizeMode: "contain" },
  rowBody: { flex: 1, gap: 1.5, paddingTop: 3 },
  rowTitle: {
    fontFamily: font.sansMedium,
    fontSize: 11.5,
    lineHeight: 14,
    color: semantic.textStrong,
  },
  rowMeta: {
    fontFamily: font.sans,
    fontSize: 11.5,
    lineHeight: 14,
    color: semantic.textMuted,
  },
  // `.lesson-cta[aria-disabled]`: slate until the lesson opens.
  cta: {
    marginTop: 8,
    marginHorizontal: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingRight: 26,
    borderRadius: 10,
    backgroundColor: color.slate200,
  },
  ctaText: { fontFamily: font.sansSemiBold, fontSize: 14, color: SLATE_700 },
  ctaIcon: { position: "absolute", right: 18 },
  heroArtSquare: { width: 116, height: 116 },
  ctaOpen: { backgroundColor: semantic.actionPrimary },
  ctaTextOpen: { color: color.paper },
  ctaGap: { marginTop: 16 },
  nf: { alignItems: "center", gap: 10, maxWidth: 340, alignSelf: "center", width: "100%" },
  nfArt: { width: 72, height: 72, borderRadius: 18, backgroundColor: semantic.surfaceBand, alignItems: "center", justifyContent: "center" },
  nfTitle: { fontFamily: font.sansBold, fontSize: 20, color: semantic.textStrong },
  nfText: { fontFamily: font.sans, fontSize: 14, color: color.stone700, textAlign: "center" },
  nfCta: { alignSelf: "stretch", marginTop: 10 },
  placeholder: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
    backgroundColor: semantic.surfaceCanvas,
  },
});

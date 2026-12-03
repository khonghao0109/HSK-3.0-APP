import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TOAST_COMING_SOON, TOAST_LOCKED } from '../../learn/format';
import { color, font, fontSize, MIN_TOUCH, semantic } from '../../theme/tokens';
import { Icon } from '../../ui/icon';
import { ProgressBar } from '../../ui/progress';
import { StateBlock } from '../../ui/screen-state';
import { TabBar } from '../../ui/tab-bar';
import { useToast } from '../../ui/toast';

// shortcut: row counts ("3 từ mới"…) need the lesson-detail contract of M7.7b Pha 2; rows show titles only.
const ROWS = [
  { title: 'Từ vựng', art: require('../../../assets/lesson-row-vocab.png') },
  { title: 'Ngữ pháp', art: require('../../../assets/lesson-row-grammar.png') },
  { title: 'Luyện tập', art: require('../../../assets/lesson-row-practice.png') },
];

/**
 * Lesson route. Locked → lesson-locked.html; open lessons are the lesson player of M7.7b Pha 2.
 * shortcut: the open state is a temporary "Bài học" screen until Pha 2 ships the player.
 */
export default function LessonScreen() {
  const params = useLocalSearchParams<{ id: string; title?: string; meta?: string; locked?: string }>();
  const { show, toast } = useToast();
  const locked = params.locked === '1';
  const title = params.title ?? 'Bài học';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Light icons on the navy app bar (the root layout's default is dark). */}
      <StatusBar style="light" />
      <View style={styles.bar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quay lại lộ trình"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/learn'))}
          style={styles.iconBtn}
        >
          <Icon name="arrow-left" size={22} strokeWidth={2} color="#ffffff" />
        </Pressable>
        <Text style={styles.barTitle} numberOfLines={1}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Yêu thích bài học"
          onPress={() => show(TOAST_COMING_SOON)}
          style={styles.iconBtn}
        >
          <Icon name="heart" size={22} color="#ffffff" />
        </Pressable>
      </View>
      {locked ? (
        <ScrollView contentContainerStyle={styles.sheet}>
          <View style={styles.hero}>
            <Text accessibilityRole="header" style={styles.heroTitle}>
              {title}
            </Text>
            {params.meta ? <Text style={styles.badge}>{params.meta}</Text> : null}
            <ProgressBar label="Tiến độ bài học" value={0} />
            <Text style={styles.pct}>
              <Text style={styles.pctStrong}>0%</Text> hoàn thành
            </Text>
          </View>
          <Text accessibilityRole="header" style={styles.section}>
            Nội dung bài học
          </Text>
          {ROWS.map((row) => (
            <Pressable
              key={row.title}
              accessibilityRole="button"
              accessibilityLabel={`${row.title}, đã khoá`}
              accessibilityState={{ disabled: true }}
              onPress={() => show(TOAST_LOCKED)}
              style={styles.row}
            >
              <Image source={row.art} style={styles.rowArt} />
              <Text style={styles.rowTitle}>{row.title}</Text>
              <Icon name="lock-fill" size={20} color={color.stone500} />
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tiếp tục học"
            accessibilityState={{ disabled: true }}
            onPress={() => show(TOAST_LOCKED)}
            style={styles.cta}
          >
            <Text style={styles.ctaText}>Tiếp tục học</Text>
            <Icon name="arrow-right" size={20} color={color.stone600} />
          </Pressable>
        </ScrollView>
      ) : (
        <View style={styles.placeholder}>
          <StateBlock icon="book-open" title="Bài học" text="Màn học bài sẽ có trong bản cập nhật tới." />
        </View>
      )}
      {toast}
      <TabBar current="learn" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 6 },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  barTitle: { flex: 1, textAlign: 'center', fontFamily: font.sansSemiBold, fontSize: fontSize.lg, color: '#ffffff' },
  sheet: {
    flexGrow: 1,
    gap: 10,
    padding: 16,
    backgroundColor: semantic.surfaceCanvas,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  hero: { gap: 6, padding: 16, borderRadius: 14, backgroundColor: semantic.surfaceCard, borderWidth: 1, borderColor: semantic.borderDefault },
  heroTitle: { fontFamily: font.serifBold, fontSize: 22, color: color.navy900 },
  badge: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.jade800 },
  pct: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  pctStrong: { fontFamily: font.sansBold, color: color.navy900 },
  section: { marginTop: 6, fontFamily: font.sansBold, fontSize: 15, color: color.navy900 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
    opacity: 0.85,
  },
  rowArt: { width: 36, height: 32, resizeMode: 'contain' },
  rowTitle: { flex: 1, fontFamily: font.sansBold, fontSize: fontSize.base, color: color.navy900 },
  cta: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: color.sand300,
  },
  ctaText: { fontFamily: font.sansSemiBold, fontSize: fontSize.lg, color: color.stone600 },
  placeholder: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: semantic.surfaceCanvas },
});

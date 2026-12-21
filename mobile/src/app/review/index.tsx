/** Tab "Ôn tập" (review-calendar.html; content of web review-overview.tsx, Q268–Q282), M7.7c Pha D. */
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PressScale } from '../../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { ReviewOverview } from '../../api/review-contract';
import { openReviewSession } from '../../learn/navigation';
import { useRefocus } from '../../learn/use-refocus';
import { useResource } from '../../learn/use-resource';
import { loadOverview } from '../../review/review-api';
import { makeStyles, useTheme } from '../../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { BarButton, DictionaryBar, useLargeText } from '../../ui/dictionary-bar';
import { Icon } from '../../ui/icon';
import { ReviewCalendar, ReviewHistory } from '../../ui/review-calendar';
import { ReviewSettings } from '../../ui/review-settings';
import { ScreenState, StaleBanner } from '../../ui/screen-state';
import { TabBar } from '../../ui/tab-bar';

function Stats({ overview, large }: { overview: ReviewOverview; large: boolean }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const due = overview.dueToday;
  const retention = overview.retention7d;
  const dueText = (
    <>
      <Text style={styles.statName}>Đến hạn hôm nay</Text>
      <Text style={styles.statValue}>
        {due}
        <Text style={styles.statUnit}> thẻ</Text>
      </Text>
    </>
  );
  return (
    <>
      <View style={[styles.stats, large && styles.statsLarge]}>
        {due > 0 ? (
          <PressScale accessibilityRole="button" accessibilityLabel={`Đến hạn hôm nay: ${due} thẻ. Bắt đầu ôn`} onPress={openReviewSession} style={[styles.stat, !large && styles.half]}>
            {dueText}
            <Text style={styles.statNote}>{`Thêm ${overview.upcoming.days3} thẻ trong 3 ngày tới`}</Text>
            <View style={styles.go}>
              <Text style={styles.goText}>Ôn ngay</Text>
              <Icon name="chevron-right" size={16} color={semantic.textBrand} />
            </View>
          </PressScale>
        ) : (
          <View accessible accessibilityLabel="Đến hạn hôm nay: 0 thẻ" style={[styles.stat, !large && styles.half]}>
            {dueText}
          </View>
        )}
        <View
          accessible
          accessibilityLabel={retention === null ? 'Tỷ lệ ghi nhớ: chưa có dữ liệu' : `Tỷ lệ ghi nhớ ${retention} phần trăm`}
          style={[styles.stat, !large && styles.half]}
        >
          <Text style={styles.statName}>Tỷ lệ ghi nhớ</Text>
          {/* A lone dash read as an empty progress bar (MB-37); the note says there is no data. */}
          {retention === null ? null : <Text style={[styles.statValue, styles.rate]}>{`${retention}%`}</Text>}
          <Text style={styles.statNote}>{retention === null ? 'Chưa có lượt ôn trong 7 ngày qua' : 'Lượt nhớ đúng trong 7 ngày qua'}</Text>
        </View>
      </View>
      <View style={styles.stat}>
        <Text accessibilityRole="header" style={styles.statName}>
          Sắp đến hạn
        </Text>
        {(
          [
            ['3 ngày tới', overview.upcoming.days3],
            ['7 ngày tới', overview.upcoming.days7],
            ['14 ngày tới', overview.upcoming.days14],
          ] as const
        ).map(([name, value]) => (
          <View key={name} accessible accessibilityLabel={`${name}: ${value} thẻ`} style={styles.soon}>
            <Text style={styles.soonName}>{name}</Text>
            <Text style={styles.soonValue}>{`${value} thẻ`}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

export default function ReviewScreen() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const { data, status, retry } = useResource(loadOverview);
  const [settings, setSettings] = useState(false);
  const large = useLargeText();
  // A session on top of this screen changes every number on it.
  useRefocus(retry);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <DictionaryBar
        title="Ôn tập"
        backIcon="arrow-left"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        // The mockup's reminder bell has no feature (Q7); the slot holds the settings.
        end={<BarButton icon="settings" label="Cài đặt ôn tập" onPress={() => setSettings(true)} />}
      />
      <ScrollView style={styles.body} contentContainerStyle={[styles.main, large && styles.mainLarge]}>
        <View style={styles.column}>
          {data ? (
            <>
              <StaleBanner status={status} onRetry={retry} />
              {data.limitReached ? (
                <View style={styles.notice}>
                  <Text accessibilityRole="header" style={styles.noticeTitle}>
                    Bạn đã ôn đủ số thẻ hôm nay
                  </Text>
                  <Text style={styles.noticeText}>Thẻ còn lại sẽ chờ đến ngày mai. Đổi số thẻ mỗi ngày trong Cài đặt ôn tập.</Text>
                </View>
              ) : null}
              <Stats overview={data.overview} large={large} />
              <PressScale accessibilityRole="button" accessibilityLabel="Sổ lỗi" onPress={() => router.navigate('/review/mistakes')} style={[styles.stat, styles.link]}>
                <Icon name="bookmark" size={18} color={semantic.textBrand} />
                <Text style={styles.linkText}>Sổ lỗi</Text>
                <Icon name="chevron-right" size={16} color={semantic.textBrand} />
              </PressScale>
              {data.overview.dueToday === 0 ? (
                <View style={styles.notice}>
                  <Text accessibilityRole="header" style={styles.noticeTitle}>
                    Không có thẻ đến hạn
                  </Text>
                  <Text style={styles.noticeText}>Lưu thêm từ khi học hoặc tra từ, thẻ sẽ đến hạn để ôn.</Text>
                  <Button label="Tra từ" size="md" onPress={() => router.replace('/dictionary')} />
                </View>
              ) : null}
              <ReviewCalendar overview={data.overview} />
              <ReviewHistory overview={data.overview} />
            </>
          ) : (
            <ScreenState status={status} onRetry={retry} />
          )}
        </View>
      </ScrollView>
      <TabBar current="review" />
      {settings ? <ReviewSettings onClose={() => setSettings(false)} onSaved={retry} /> : null}
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ semantic, elevation, m03 }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingTop: 10, paddingHorizontal: 17, paddingBottom: space[6] },
  mainLarge: { paddingHorizontal: space[3] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  stats: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  statsLarge: { flexDirection: 'column' },
  stat: { gap: 2, paddingVertical: space[2], paddingHorizontal: 11, borderWidth: 1, borderColor: m03.lineSoft, borderRadius: 9, backgroundColor: semantic.surfaceCard, ...elevation.e1 },
  half: { flex: 1 },
  link: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 44 },
  linkText: { flex: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: m03.ink },
  statName: { fontFamily: font.sansMedium, fontSize: 12, color: semantic.textBody },
  statValue: { fontFamily: font.sansSemiBold, fontSize: 20, color: m03.ink },
  statUnit: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted },
  rate: { color: m03.jade },
  statNote: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted },
  go: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 2 },
  goText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand },
  soon: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space[2], minHeight: 28, alignItems: 'center' },
  soonName: { fontFamily: font.sans, fontSize: 13, color: semantic.textMuted },
  soonValue: { fontFamily: font.sansSemiBold, fontSize: 13, color: m03.ink },
  notice: { alignItems: 'center', gap: space[2], padding: space[4], borderWidth: 1, borderColor: m03.lineSoft, borderRadius: 10, backgroundColor: semantic.surfaceCard },
  noticeTitle: { fontFamily: font.sansBold, fontSize: fontSize.base, color: m03.ink, textAlign: 'center' },
  noticeText: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted, textAlign: 'center' },
}));

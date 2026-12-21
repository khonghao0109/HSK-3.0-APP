/** "Video học tiếng Trung" (mockup mobile/videos.html, M3.8b C4): chips for every public level (Q473), no search, no view count. */
import { router } from 'expo-router';
import { useRef } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PressScale } from '../../ui/press-scale';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { requestJson } from '../../api/client';
import { parseLevels } from '../../api/onboarding-contract';
import { parseVideoPage, type LearnerVideo } from '../../api/video-contract';
import { levelLabel } from '../../learn/format';
import { openVideo } from '../../learn/navigation';
import { useResource } from '../../learn/use-resource';
import { makeStyles } from '../../theme/theme';
import { font, fontSize, LEARNER_MAX_WIDTH, radius, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { DictionaryBar } from '../../ui/dictionary-bar';
import { ExamChip } from '../../ui/exam-chip';
import { useAnnounceChange } from '../../ui/use-announce';
import { ScreenState, StaleBanner, StateBlock } from '../../ui/screen-state';
import { durationLabel, tileText, VideoTile } from '../../ui/video-tile';

// shortcut: the first 100 videos of the filter (the API's page ceiling); add paging once a level has more.
const PAGE = '/learning/videos?page=1&limit=100';

export default function VideoListScreen() {
  const styles = useStyles();
  const wanted = useRef<number | null>(null);
  const levels = useRef<{ id: number; code: string }[] | null>(null);
  const { data, status, retry } = useResource(async (session) => {
    levels.current ??= await requestJson(session, '/learning/levels', parseLevels);
    const levelId = wanted.current;
    const page = await requestJson(session, levelId === null ? PAGE : `${PAGE}&levelId=${levelId}`, parseVideoPage);
    return { levels: levels.current, levelId, ...page };
  });
  const insets = useSafeAreaInsets();
  // The count changes with the level chosen: said each time it does.
  useAnnounceChange(data ? `${data.total} video` : null);
  const choose = (levelId: number | null) => {
    wanted.current = levelId;
    retry();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <DictionaryBar title="Video học tiếng Trung" backLabel="Quay lại Trang chủ" onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      <ScrollView style={styles.body} contentContainerStyle={[styles.main, { paddingBottom: space[6] + insets.bottom }]}>
        <View style={styles.column}>
          {!data ? (
            <ScreenState status={status} onRetry={retry} />
          ) : (
            <>
              <StaleBanner status={status} onRetry={retry} />
              <View accessibilityRole="radiogroup" accessibilityLabel="Lọc video theo cấp HSK" style={styles.chips}>
                <ExamChip label="Tất cả" checked={data.levelId === null} onPress={() => choose(null)} />
                {data.levels.map((level) => (
                  <ExamChip key={level.id} label={levelLabel(level.code)} checked={level.id === data.levelId} onPress={() => choose(level.id)} />
                ))}
              </View>
              <View style={styles.head}>
                <Text accessibilityRole="header" style={styles.count}>{`${data.total} video`}</Text>
                <Text style={styles.note}>Có phụ đề Hán · Pinyin · Việt</Text>
              </View>
              {data.items.length === 0 ? (
                <StateBlock icon="play" title="Chưa có video ở cấp này" text="Chọn cấp HSK khác hoặc quay lại sau khi Hán Lộ bổ sung video mới.">
                  <Button label="Xem tất cả video" size="md" onPress={() => choose(null)} />
                </StateBlock>
              ) : (
                <View style={styles.grid}>
                  {data.items.map((video) => (
                    <VideoCard key={video.id} video={video} />
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function VideoCard({ video }: { video: LearnerVideo }) {
  const styles = useStyles();
  const level = levelLabel(video.level.code);
  const label = [video.title, level, video.subtitleDurationMs !== null ? `thời lượng ${durationLabel(video.subtitleDurationMs)}` : null, video.channel]
    .filter(Boolean)
    .join(', ');
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={label} onPress={() => openVideo(video.id)} style={styles.card}>
      <VideoTile id={video.id} text={tileText(video.title)} durationMs={video.subtitleDurationMs} />
      <Text numberOfLines={2} style={styles.title}>
        {video.title}
      </Text>
      <View style={styles.meta}>
        <Text style={styles.badge}>{level}</Text>
        {video.channel ? <Text style={styles.channel}>{video.channel}</Text> : null}
      </View>
    </PressScale>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[4] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: space[2] },
  count: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  note: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  // Two per row (`.uxa-vgrid`).
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space[3] },
  card: { width: '48%', gap: 4 },
  title: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, lineHeight: 18, color: semantic.textStrong },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.pill,
    backgroundColor: semantic.surfaceFaint,
    fontFamily: font.sansSemiBold,
    fontSize: 11,
    color: semantic.textBrand,
  },
  channel: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
}));

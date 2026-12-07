/**
 * "Lịch sử thi" (web learn/exam/history below 1024px; Q213, Q214, Q224), M7.7c Pha F. Chips, count,
 * rows and pages are all drawn from one reply: when a later read fails, that reply stays on screen
 * under the banner that says so, and nothing of the failed request is shown as if it had arrived.
 */
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { requestJson } from '../../api/client';
import { parseLevels } from '../../api/onboarding-contract';
import { listAttempts } from '../../exam/exam-api';
import { EXAM_HISTORY, examHistoryPassNote, historyRowLabel, toExamHistoryRow, type ExamHistoryRow, type ExamHistoryTone } from '../../exam/exam-history-model';
import { levelLabel } from '../../learn/format';
import { openExamResult } from '../../learn/navigation';
import { useRefocus } from '../../learn/use-refocus';
import { useResource } from '../../learn/use-resource';
import { color, font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, semantic, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { DictionaryBar, m03, useLargeText } from '../../ui/dictionary-bar';
import { ExamChip } from '../../ui/exam-chip';
import { ScreenState, StaleBanner, StateBlock } from '../../ui/screen-state';

const LIST = '/exam';
/** `levelCode` null: every level, the web default. */
type Wanted = { levelCode: string | null; page: number };

const TONE: Record<ExamHistoryTone, { backgroundColor: string; color: string }> = {
  success: { backgroundColor: color.jade100, color: color.jade800 },
  danger: { backgroundColor: color.red100, color: color.red700 },
  neutral: { backgroundColor: color.slate200, color: semantic.textBody },
  pending: { backgroundColor: color.amber100, color: color.amberText },
};

/** The whole card is one button to the result of that attempt (a row not graded yet is graded by that read). */
function Row({ row }: { row: ExamHistoryRow }) {
  const tone = TONE[row.tone];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={historyRowLabel(row)} onPress={() => openExamResult(row.attemptId, 'history')} style={styles.card}>
      <View style={styles.top}>
        <Text style={styles.title}>{row.title}</Text>
        <Text style={styles.date}>{row.date}</Text>
      </View>
      <View style={styles.tiles}>
        {([['listening', EXAM_HISTORY.listening], ['reading', EXAM_HISTORY.reading], ['writing', EXAM_HISTORY.writing]] as const).map(([skill, label]) => (
          <View key={skill} style={styles.tile}>
            <Text style={styles.tileNumber}>{row[skill]}</Text>
            <Text style={styles.tileLabel}>{label}</Text>
          </View>
        ))}
      </View>
      <View style={styles.end}>
        <Text style={styles.total}>{row.total}</Text>
        <Text style={[styles.badge, tone]}>{row.status}</Text>
      </View>
    </Pressable>
  );
}

export default function ExamHistoryScreen() {
  const wanted = useRef<Wanted>({ levelCode: null, page: 1 });
  const levels = useRef<string[] | null>(null);
  const { data, status, retry } = useResource(async (session) => {
    levels.current ??= (await requestJson(session, '/levels', parseLevels)).map((level) => level.code);
    // What this read was asked for: a newer choice made while it is on its way is not its to change.
    const want = wanted.current;
    const { levelCode } = want;
    let page = await listAttempts(session, want);
    // Past the end (the history shrank): page 1 of the same level, as the web redirects.
    if (page.items.length === 0 && want.page > 1) {
      const first = { levelCode, page: 1 };
      if (wanted.current === want) wanted.current = first;
      else return { codes: levels.current, levelCode, ...page };
      page = await listAttempts(session, first);
    }
    return { codes: levels.current, levelCode, ...page };
  });
  // Back from a result, whose read graded its row: the same level and page once more.
  useRefocus(retry);
  const large = useLargeText();
  const insets = useSafeAreaInsets();

  const read = (next: Wanted) => {
    wanted.current = next;
    retry();
  };

  const note = data ? examHistoryPassNote(data.items, data.pagination.total) : null;
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <DictionaryBar title={EXAM_HISTORY.title} backLabel={EXAM_HISTORY.back} onBack={() => router.dismissTo(LIST)} />
      <ScrollView style={styles.body} contentContainerStyle={[styles.main, large && styles.mainLarge, { paddingBottom: space[6] + insets.bottom }]}>
        <View style={styles.column}>
          {!data ? (
            status === 'loading' ? (
              <ScreenState status={status} onRetry={retry} />
            ) : (
              // The web has one block for every failed read, a lost connection included.
              <StateBlock icon={status === 'offline' ? 'wifi-off' : 'alert-triangle'} tone="warn" title={EXAM_HISTORY.errorTitle} text={EXAM_HISTORY.errorText}>
                <Button label={EXAM_HISTORY.retry} size="md" onPress={retry} />
              </StateBlock>
            )
          ) : (
            <>
              <StaleBanner status={status} onRetry={retry} />
              {/* Everything below comes from `data`, one reply; a level or page change starts from it, not from a request that failed. */}
              <View accessibilityRole="radiogroup" accessibilityLabel={EXAM_HISTORY.levels} style={styles.chips}>
                <ExamChip label={EXAM_HISTORY.allLevels} checked={data.levelCode === null} onPress={() => read({ levelCode: null, page: 1 })} />
                {data.codes.map((code) => (
                  <ExamChip key={code} label={levelLabel(code)} checked={code === data.levelCode} onPress={() => read({ levelCode: code, page: 1 })} />
                ))}
              </View>
              <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.count}>{`${data.pagination.total} lần thi`}</Text>

              {data.items.length === 0 ? (
                data.levelCode === null ? (
                  <StateBlock icon="history" title={EXAM_HISTORY.emptyTitle} text={EXAM_HISTORY.emptyText}>
                    <Button label={EXAM_HISTORY.emptyAction} size="md" onPress={() => router.dismissTo(LIST)} />
                  </StateBlock>
                ) : (
                  <StateBlock icon="history" title={EXAM_HISTORY.emptyLevelTitle} text={EXAM_HISTORY.emptyLevelText}>
                    <Button label={EXAM_HISTORY.emptyLevelAction} size="md" onPress={() => read({ levelCode: null, page: 1 })} />
                  </StateBlock>
                )
              ) : (
                <View style={styles.cards}>
                  {data.items.map((item) => (
                    <Row key={item.attemptId} row={toExamHistoryRow(item)} />
                  ))}
                </View>
              )}

              {data.pagination.totalPages > 1 ? (
                <View accessibilityLabel={EXAM_HISTORY.pager} style={styles.pager}>
                  {data.pagination.page > 1 ? (
                    <Button label={EXAM_HISTORY.previous} size="md" variant="outline" onPress={() => read({ levelCode: data.levelCode, page: data.pagination.page - 1 })} />
                  ) : (
                    <View />
                  )}
                  <Text style={styles.page}>{`Trang ${data.pagination.page}/${data.pagination.totalPages}`}</Text>
                  {data.pagination.page < data.pagination.totalPages ? (
                    <Button label={EXAM_HISTORY.next} size="md" variant="outline" onPress={() => read({ levelCode: data.levelCode, page: data.pagination.page + 1 })} />
                  ) : (
                    <View />
                  )}
                </View>
              ) : null}
              {note ? <Text style={styles.note}>{note}</Text> : null}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[4] },
  mainLarge: { paddingHorizontal: space[3] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  count: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  cards: { gap: space[2] },
  card: { gap: space[3], minHeight: MIN_TOUCH, padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: space[3], rowGap: 2 },
  title: { flexShrink: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  date: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
  tiles: { flexDirection: 'row', gap: space[2] },
  tile: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: space[2], borderRadius: radius.sm, backgroundColor: m03.sunken },
  tileNumber: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong, fontVariant: ['tabular-nums'] },
  tileLabel: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
  end: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  total: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong, fontVariant: ['tabular-nums'] },
  badge: { overflow: 'hidden', paddingVertical: 2, paddingHorizontal: space[2], borderRadius: radius.pill, fontFamily: font.sansSemiBold, fontSize: fontSize.xs },
  pager: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  page: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textMuted },
  note: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
});

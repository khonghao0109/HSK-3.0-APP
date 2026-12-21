/**
 * Sổ lỗi (mistakes.html; behaviour of web learner-mistakes/mistakes-view.tsx), M3.6 mobile Pha 5a:
 * counter, chips from the summary, the "Đã sửa" toggle (Q454: fixed rows hidden by default), the list
 * and "Xem thêm". Chips, counter and first page come from one read, like Lịch sử thi.
 */
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { PressScale } from '../../ui/press-scale';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { askConsentIfRequired } from '../../auth/app-session';
import { useSession } from '../../auth/session-context';
import { formatExamDate } from '../../exam/exam-result-model';
import { openExamReview } from '../../learn/navigation';
import { useRefocus } from '../../learn/use-refocus';
import { useResource } from '../../learn/use-resource';
import { loadMistakes, readMistakes, type MistakePage } from '../../mistakes/mistakes-api';
import {
  canReview,
  filterChips,
  filterKey,
  mistakeRowLabel,
  MISTAKES_TEXT as T,
  mistakeTarget,
  sessionPath,
  sourceLabel,
  type MistakeFilter,
  type MistakeItem,
  type MistakeStatus,
} from '../../mistakes/mistakes-model';
import { makeStyles, useTheme } from '../../theme/theme';
import { font, fontSize, hanText, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { DictionaryBar, useLargeText } from '../../ui/dictionary-bar';
import { ExamChip } from '../../ui/exam-chip';
import { Icon } from '../../ui/icon';
import { ScreenState, STATE_TEXT, StaleBanner, StateBlock } from '../../ui/screen-state';
import { useAnnounceChange } from '../../ui/use-announce';

type Wanted = { status: MistakeStatus; filter: MistakeFilter };
const HAN = /\p{Script=Han}/u;
const back = () => (router.canGoBack() ? router.back() : router.replace('/review'));

function Row({ item }: { item: MistakeItem }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const date = formatExamDate(item.lastWrongAt);
  const target = mistakeTarget(item);
  const body = (
    <>
      <Text style={[styles.q, HAN.test(item.preview) && styles.cn]}>{item.preview}</Text>
      <View style={styles.meta}>
        <Text style={styles.metaText}>{sourceLabel(item)}</Text>
        <Text style={styles.metaText}>{date}</Text>
      </View>
      <View style={styles.badges}>
        <Text style={[styles.badge, item.wrongCount > 1 ? styles.danger : styles.neutral]}>{T.wrongTimes(item.wrongCount)}</Text>
        {item.fixed ? <Text style={[styles.badge, styles.neutral]}>{T.fixed}</Text> : null}
      </View>
    </>
  );
  if (!target) {
    return (
      <View accessible accessibilityLabel={`${item.preview} ${sourceLabel(item)}, ngày ${date}, sai ${item.wrongCount} lần${item.fixed ? `, ${T.fixed}` : ''}`} style={styles.row}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={mistakeRowLabel(item, date)}
      onPress={() => (target.kind === 'exam' ? openExamReview(target.attemptId, target.questionKey) : router.navigate(sessionPath({ kind: 'all' }, target.start)))}
      style={({ pressed }) => [styles.row, styles.link, pressed && styles.pressed]}
    >
      <View style={styles.flex}>{body}</View>
      <Icon name="chevron-right" size={18} color={semantic.textMuted} />
    </Pressable>
  );
}

export default function MistakesScreen() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const session = useSession();
  const wanted = useRef<Wanted>({ status: 'open', filter: { kind: 'all' } });
  const { data, status, retry } = useResource(async (s) => {
    const want = wanted.current;
    return { ...want, ...(await loadMistakes(s, want.filter, want.status)) };
  });
  // Pages after the first, for the reply they continue; a new reply starts without them.
  const [more, setMore] = useState<{ base: typeof data; list: MistakePage } | null>(null);
  const [moreState, setMoreState] = useState<'idle' | 'busy' | 'failed'>('idle');
  // Back from a session, whose answers may have fixed rows.
  useRefocus(retry);
  const large = useLargeText();
  const insets = useSafeAreaInsets();

  const choose = (next: Wanted) => {
    wanted.current = next;
    setMoreState('idle');
    retry();
  };

  const list = data ? (more?.base === data ? more.list : data.list) : null;
  const count = data ? (data.status === 'open' ? T.count(data.summary.total) : T.fixedCount(data.summary.total)) : null;
  // A filter or the switch changes the count: say the new one.
  useAnnounceChange(count);
  const loadMore = async () => {
    if (!data || !list || moreState === 'busy') return;
    setMoreState('busy');
    try {
      const page = await readMistakes(session, data.filter, data.status, list.page + 1);
      setMore({ base: data, list: { ...page, items: [...list.items, ...page.items] } });
      setMoreState('idle');
    } catch (error) {
      askConsentIfRequired(error);
      setMoreState('failed');
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <DictionaryBar title={T.title} backLabel={T.back} onBack={back} />
      <ScrollView style={styles.body} contentContainerStyle={[styles.main, large && styles.mainLarge, { paddingBottom: space[6] + insets.bottom }]}>
        <View style={styles.column}>
          {!data || !list ? (
            <ScreenState status={status} onRetry={retry} />
          ) : (
            <>
              <StaleBanner status={status} onRetry={retry} />
              {data.status === 'open' && data.lessonOnly && canReview(data.lessonOnly, data.filter) ? (
                <Button label={T.start} size="md" leading={<Icon name="rotate-cw" size={18} color={semantic.onAction} />} onPress={() => router.navigate(sessionPath(data.filter))} />
              ) : null}
              <Text accessibilityRole="header" style={styles.count}>
                {count}
              </Text>
              <View style={styles.toolbar}>
                <View accessibilityRole="radiogroup" accessibilityLabel={T.chipsLabel} style={styles.chips}>
                  {filterChips(data.summary).map((chip) => (
                    <ExamChip key={chip.key} label={chip.label} checked={chip.key === filterKey(data.filter)} onPress={() => choose({ status: data.status, filter: chip.filter })} />
                  ))}
                </View>
                <PressScale
                  accessibilityRole="switch"
                  accessibilityLabel={T.fixed}
                  accessibilityState={{ checked: data.status === 'fixed' }}
                  onPress={() => choose({ status: data.status === 'open' ? 'fixed' : 'open', filter: { kind: 'all' } })}
                  style={[styles.toggle, data.status === 'fixed' && styles.toggleOn]}
                >
                  <Icon name="check-circle-line" size={16} color={data.status === 'fixed' ? semantic.onAction : semantic.textStrong} />
                  <Text style={[styles.toggleText, data.status === 'fixed' && styles.toggleTextOn]}>{T.fixed}</Text>
                </PressScale>
              </View>

              {list.items.length === 0 ? (
                data.summary.total === 0 && data.status === 'open' ? (
                  <StateBlock icon="check-circle" title={T.emptyTitle} text={T.emptyText}>
                    <Button label={T.emptyCta} size="md" onPress={back} />
                  </StateBlock>
                ) : (
                  <StateBlock icon="search" text={T.filteredEmpty}>
                    <Button label={T.filteredCta} size="md" onPress={() => choose({ status: 'open', filter: { kind: 'all' } })} />
                  </StateBlock>
                )
              ) : (
                <View style={styles.rows}>
                  {list.items.map((item) => (
                    <Row key={`${item.source}:${item.id}`} item={item} />
                  ))}
                </View>
              )}
              {moreState === 'failed' ? (
                <Text accessibilityRole="alert" style={styles.error}>
                  {STATE_TEXT.error}
                </Text>
              ) : null}
              {list.page < list.totalPages ? (
                <Button label={T.more} size="md" variant="outline" disabled={moreState === 'busy'} onPress={() => void loadMore()} />
              ) : null}
            </>
          )}
          <Text style={styles.note}>{T.note}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[4] },
  mainLarge: { paddingHorizontal: space[3] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  flex: { flex: 1, gap: space[1] },
  count: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  toolbar: { gap: space[2] },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  toggle: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[4],
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: semantic.borderStrong,
    backgroundColor: semantic.surfaceCard,
  },
  toggleOn: { borderColor: semantic.actionPrimary, backgroundColor: semantic.actionPrimary },
  toggleText: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
  toggleTextOn: { color: semantic.onAction },
  rows: { gap: space[2] },
  row: { gap: space[1], minHeight: MIN_TOUCH, padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  link: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  pressed: { opacity: 0.85 },
  q: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
  cn: { ...hanText, fontSize: fontSize.lg },
  meta: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: space[3] },
  metaText: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted, fontVariant: ['tabular-nums'] },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  badge: { overflow: 'hidden', paddingVertical: 2, paddingHorizontal: space[2], borderRadius: radius.pill, fontFamily: font.sansSemiBold, fontSize: fontSize.xs },
  danger: { backgroundColor: color.red100, color: color.red700 },
  neutral: { backgroundColor: color.slate200, color: semantic.textBody },
  error: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.alertErrorText, textAlign: 'center' },
  note: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
}));

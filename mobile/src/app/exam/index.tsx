/** "Thi thử": the list of mock exams (web learn/exam/page.tsx, Q209–Q214, Q226; no "Lịch sử thi" yet), M7.7c Pha E. */
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { requestJson } from '../../api/client';
import type { ExamSkill, ExamTestListItem } from '../../api/exam-contract';
import { parseCurrentGoal, parseLevels } from '../../api/onboarding-contract';
import type { AuthSession } from '../../auth/session';
import { listTests } from '../../exam/exam-api';
import {
  availableSkills,
  bestScoreToast,
  cardTarget,
  defaultLevelCode,
  EXAM_LIST,
  EXAM_SORT_LABELS,
  EXAM_SORTS,
  type ExamSort,
} from '../../exam/exam-list-model';
import { EXAM_SKILL_LABELS } from '../../exam/exam-model';
import { levelLabel } from '../../learn/format';
import { openExam, openExamResult, openExamRoom } from '../../learn/navigation';
import { useRefocus } from '../../learn/use-refocus';
import { useResource } from '../../learn/use-resource';
import { color, font, fontSize, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, semantic, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { BarButton, DictionaryBar, useLargeText } from '../../ui/dictionary-bar';
import { ExamCard } from '../../ui/exam-card';
import { Icon } from '../../ui/icon';
import { ScreenState, StaleBanner, StateBlock } from '../../ui/screen-state';
import { useToast } from '../../ui/toast';

/** `levelCode` null: the learner's own level (C16). */
type Filters = { levelCode: string | null; skill: ExamSkill | null; sort: ExamSort; page: number };
const NO_FILTERS: Filters = { levelCode: null, skill: null, sort: 'newest', page: 1 };

async function readLevels(session: AuthSession) {
  const [levels, goal] = await Promise.all([
    requestJson(session, '/levels', parseLevels),
    // Only the first chip depends on the goal: a learner without one, or a failed read, still gets the list (Q119).
    requestJson(session, '/onboarding/goals/current', parseCurrentGoal).catch(() => null),
  ]);
  const codes = levels.map((level) => level.code);
  return { codes, own: defaultLevelCode(codes, goal?.targetLevel.code ?? null) };
}

const open = (item: ExamTestListItem) => {
  const { screen, id } = cardTarget(item);
  if (screen === 'room') openExamRoom(id);
  else if (screen === 'result') openExamResult(id);
  else openExam(id);
};

function Chip({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked }} onPress={onPress} style={[styles.chip, checked && styles.chipOn]}>
      {checked ? <Icon name="check" size={14} strokeWidth={2.4} color="#ffffff" /> : null}
      <Text style={[styles.chipText, checked && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

export default function ExamListScreen() {
  const wanted = useRef(NO_FILTERS);
  const levels = useRef<Awaited<ReturnType<typeof readLevels>> | null>(null);
  const { data, status, retry } = useResource(async (session) => {
    levels.current ??= await readLevels(session);
    const { skill, sort, page } = wanted.current;
    const levelCode = wanted.current.levelCode ?? levels.current.own;
    // As the web: the skill chips and the cup read page 1 of the level at the ceiling of `limit`; the visible page is its own read.
    const [all, list] = await Promise.all([listTests(session, { levelCode, sort, limit: 100 }), listTests(session, { levelCode, skill, sort, page })]);
    return { codes: levels.current.codes, levelCode, skill, sort, page, level: all.items, list };
  });
  const [sorting, setSorting] = useState(false);
  const { show, toast } = useToast({ tabbed: false });
  const large = useLargeText();
  const insets = useSafeAreaInsets();
  // An attempt started or handed in on top of this screen changes its cards.
  useRefocus(retry);

  /** Any other filter starts again at page 1, as the links of the web do. */
  const change = (next: Partial<Filters>) => {
    wanted.current = { ...wanted.current, page: 1, ...next };
    setSorting(false);
    retry();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <DictionaryBar
        title={EXAM_LIST.title}
        backLabel={EXAM_LIST.back}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        end={<BarButton icon="trophy" label={EXAM_LIST.trophy} onPress={() => show(data ? bestScoreToast(data.level) : EXAM_LIST.noScoreHistory)} />}
      />
      <ScrollView style={styles.body} contentContainerStyle={[styles.main, large && styles.mainLarge, { paddingBottom: space[6] + insets.bottom }]}>
        <View style={styles.column}>
          {!data ? (
            status === 'loading' ? (
              <ScreenState status={status} onRetry={retry} />
            ) : (
              // The web has one block for every failed read, a lost connection included.
              <StateBlock icon={status === 'offline' ? 'wifi-off' : 'alert-triangle'} tone="warn" title={EXAM_LIST.errorTitle} text={EXAM_LIST.errorText}>
                <Button label={EXAM_LIST.retry} size="md" onPress={retry} />
              </StateBlock>
            )
          ) : (
            <>
              <StaleBanner status={status} onRetry={retry} />
              <View style={styles.head}>
                <Text accessibilityRole="header" style={styles.heading}>
                  {EXAM_LIST.heading}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Sắp xếp theo ${EXAM_SORT_LABELS[data.sort]}`}
                  accessibilityState={{ expanded: sorting }}
                  onPress={() => setSorting((value) => !value)}
                  style={styles.sort}
                >
                  <Text style={styles.sortLabel}>{EXAM_LIST.sort}</Text>
                  <Text style={styles.sortValue}>{EXAM_SORT_LABELS[data.sort]}</Text>
                  <Icon name="chevron-down" size={16} color={semantic.textStrong} />
                </Pressable>
              </View>
              {sorting ? (
                <View accessibilityRole="menu" style={styles.menu}>
                  {EXAM_SORTS.map((sort) => (
                    <Pressable
                      key={sort}
                      accessibilityRole="menuitem"
                      accessibilityLabel={EXAM_SORT_LABELS[sort]}
                      accessibilityState={{ selected: sort === data.sort }}
                      onPress={() => change({ sort })}
                      style={styles.option}
                    >
                      <Text style={styles.optionText}>{EXAM_SORT_LABELS[sort]}</Text>
                      {sort === data.sort ? <Icon name="check" size={16} color={color.jade800} /> : null}
                    </Pressable>
                  ))}
                </View>
              ) : null}

              <Text style={styles.label}>{EXAM_LIST.level}</Text>
              <View accessibilityRole="radiogroup" accessibilityLabel={EXAM_LIST.level} style={styles.chips}>
                {data.codes.map((code) => (
                  <Chip key={code} label={levelLabel(code)} checked={code === data.levelCode} onPress={() => change({ levelCode: code })} />
                ))}
              </View>
              <Text style={styles.label}>{EXAM_LIST.skill}</Text>
              <View accessibilityRole="radiogroup" accessibilityLabel={EXAM_LIST.skill} style={styles.chips}>
                <Chip label={EXAM_LIST.allSkills} checked={data.skill === null} onPress={() => change({ skill: null })} />
                {availableSkills(data.level).map((skill) => (
                  <Chip key={skill} label={EXAM_SKILL_LABELS[skill]} checked={skill === data.skill} onPress={() => change({ skill })} />
                ))}
              </View>
              <Text accessibilityLabel={`${data.list.pagination.total} đề phù hợp`} accessibilityLiveRegion="polite" style={styles.count}>
                <Text style={styles.countNumber}>{data.list.pagination.total}</Text> đề phù hợp
              </Text>

              {data.list.items.length === 0 ? (
                <StateBlock icon="trophy" title={EXAM_LIST.emptyTitle} text={EXAM_LIST.emptyText}>
                  <Button label={EXAM_LIST.emptyAction} size="md" onPress={() => change({ levelCode: null, skill: null })} />
                </StateBlock>
              ) : (
                <View style={styles.cards}>
                  {data.list.items.map((item) => (
                    <ExamCard key={item.testId} item={item} large={large} onPress={() => open(item)} />
                  ))}
                </View>
              )}

              {data.list.pagination.totalPages > 1 ? (
                <View accessibilityLabel={EXAM_LIST.pager} style={styles.pager}>
                  {data.page > 1 ? <Button label={EXAM_LIST.previous} size="md" variant="outline" onPress={() => change({ page: data.page - 1 })} /> : <View />}
                  <Text style={styles.page}>{`Trang ${data.page}/${data.list.pagination.totalPages}`}</Text>
                  {data.page < data.list.pagination.totalPages ? (
                    <Button label={EXAM_LIST.next} size="md" variant="outline" onPress={() => change({ page: data.page + 1 })} />
                  ) : (
                    <View />
                  )}
                </View>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      {toast}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { flexGrow: 1, paddingTop: space[4], paddingHorizontal: space[4] },
  mainLarge: { paddingHorizontal: space[3] },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[3] },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  heading: { flexShrink: 1, fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: MIN_TOUCH },
  sortLabel: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  sortValue: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  menu: { borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: MIN_TOUCH, paddingHorizontal: space[4] },
  optionText: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
  label: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: MIN_TOUCH,
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[4],
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: semantic.borderStrong,
    backgroundColor: semantic.surfaceCard,
  },
  chipOn: { borderColor: color.jade800, backgroundColor: color.jade800 },
  chipText: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textStrong },
  chipTextOn: { color: '#ffffff' },
  count: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  countNumber: { fontFamily: font.sansBold, color: semantic.textStrong },
  cards: { gap: space[2] },
  pager: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  page: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textMuted },
});

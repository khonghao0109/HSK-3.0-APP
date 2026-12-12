/** Sổ từ (Q481; mockup mobile/saved-words.html MB-07, without "Lọc nâng cao"): the learner's saved words, newest first. */
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { requestJson } from '../../api/client';
import { parseSavedWordsPage, savedWordsPath, type SavedWord, type SavedWordsLevel } from '../../api/saved-words-contract';
import { AudioButton, LessonAudioProvider } from '../../audio/lesson-audio';
import { NetworkError } from '../../auth/session';
import { useSession } from '../../auth/session-context';
import { NO_VIETNAMESE, normalizeSearchQuery, rowLabel, SEARCH_QUERY_MAX_LENGTH } from '../../dictionary/dictionary-model';
import { levelLabel } from '../../learn/format';
import { openWord } from '../../learn/navigation';
import { useRefocus } from '../../learn/use-refocus';
import { useResource, type ResourceStatus } from '../../learn/use-resource';
import { color, font, fontSize, hanText, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, semantic, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { DictionaryBar } from '../../ui/dictionary-bar';
import { ExamChip } from '../../ui/exam-chip';
import { Icon } from '../../ui/icon';
import { ScreenState, STATE_TEXT, StaleBanner, StateBlock } from '../../ui/screen-state';

const LEVELS: SavedWordsLevel[] = ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6', 'HSK7_9'];
type Filter = { levelCode: SavedWordsLevel | null; q: string | null };
const EVERYTHING: Filter = { levelCode: null, q: null };

export default function SavedWordsScreen() {
  return (
    <LessonAudioProvider>
      <SavedWords />
    </LessonAudioProvider>
  );
}

function SavedWords() {
  const session = useSession();
  const { bottom } = useSafeAreaInsets();
  const filter = useRef(EVERYTHING);
  /** Counts the reads of the first page: a next page asked for before the latest one is dropped. */
  const reads = useRef(0);
  const first = useResource(async (s) => {
    const read = reads.current;
    const wanted = filter.current;
    return { read, ...wanted, ...(await requestJson(s, savedWordsPath({ page: 1, ...wanted }), parseSavedWordsPage)) };
  });
  // The pages after the first; dropped when the first is read again.
  const [tail, setTail] = useState<{ items: SavedWord[]; page: number } | null>(null);
  const loadingMore = useRef(false);
  const [more, setMore] = useState(false);
  // How the last next page went: a failure is shown under the list with "Thử lại".
  const [moreStatus, setMoreStatus] = useState<ResourceStatus>('ready');
  const [text, setText] = useState('');
  // What was last asked for: the chips follow it at once, before its words arrive.
  const [asked, setAsked] = useState({ read: 0, ...EVERYTHING });

  const reload = (next: Filter = filter.current) => {
    filter.current = next;
    reads.current += 1;
    setAsked({ read: reads.current, ...next });
    setTail(null);
    setMoreStatus('ready');
    first.retry();
  };
  // Back from a word page: a word unsaved there is gone (Q481).
  useRefocus(reload);
  const choose = (levelCode: SavedWordsLevel | null) => reload({ ...filter.current, levelCode });
  const submit = (value: string) => reload({ ...filter.current, q: normalizeSearchQuery(value) });
  const clearSearch = () => {
    setText('');
    reload({ ...filter.current, q: null });
  };
  const showAll = () => {
    setText('');
    reload(EVERYTHING);
  };

  const data = first.data;
  // A word saved while paging moves the later pages by one: it is shown once.
  const items = useMemo(() => {
    const seen = new Set<number>();
    return [...(data?.items ?? []), ...(tail?.items ?? [])].filter((word) => !seen.has(word.wordId) && seen.add(word.wordId));
  }, [data, tail]);

  const loadMore = async () => {
    if (!data || loadingMore.current || data.read !== reads.current) return;
    const page = (tail?.page ?? 1) + 1;
    if (page > data.totalPages) return;
    loadingMore.current = true;
    setMore(true);
    setMoreStatus('ready');
    try {
      const next = await requestJson(session, savedWordsPath({ page, levelCode: data.levelCode, q: data.q }), parseSavedWordsPage);
      if (data.read === reads.current) setTail((now) => ({ items: [...(now?.items ?? []), ...next.items], page }));
    } catch (error) {
      if (data.read === reads.current) setMoreStatus(error instanceof NetworkError ? 'offline' : 'error');
    } finally {
      loadingMore.current = false;
      setMore(false);
    }
  };

  const filtered = data !== null && (data.levelCode !== null || data.q !== null);
  // A failed read is told by the banner instead.
  const waiting = data !== null && data.read !== asked.read && first.status === 'ready';
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <DictionaryBar title="Sổ từ" backLabel="Quay lại Hồ sơ" onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} />
      <FlatList
        testID="saved-list"
        style={styles.body}
        contentContainerStyle={[styles.content, { paddingBottom: space[6] + bottom }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        data={data ? items : []}
        keyExtractor={(word) => String(word.wordId)}
        renderItem={({ item }) => <Row word={item} />}
        // After a failure only "Thử lại" asks again: the footer it adds would reach the end at once.
        onEndReached={() => moreStatus === 'ready' && void loadMore()}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.search}>
              <View style={styles.lead} pointerEvents="none">
                <Icon name="search" size={19} color={semantic.textMuted} />
              </View>
              <TextInput
                accessibilityLabel="Tìm trong sổ từ"
                placeholder="Tìm chữ Hán, pinyin hoặc nghĩa"
                placeholderTextColor={color.stone600}
                value={text}
                onChangeText={setText}
                onSubmitEditing={(event) => submit(event.nativeEvent.text)}
                maxLength={SEARCH_QUERY_MAX_LENGTH}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                returnKeyType="search"
                style={styles.input}
              />
              {text !== '' || data?.q ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Xoá nội dung tìm kiếm" onPress={clearSearch} style={styles.clear}>
                  <Icon name="m03-clear" size={16} color={semantic.textMuted} />
                </Pressable>
              ) : null}
            </View>
            {data ? (
              <>
                <StaleBanner status={first.status} onRetry={first.retry} />
                <View style={styles.head}>
                  <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.count}>{`${data.total} từ`}</Text>
                  <Text style={styles.note}>Đã lưu gần đây</Text>
                </View>
                <View accessibilityRole="radiogroup" accessibilityLabel="Lọc sổ từ theo cấp HSK" style={styles.chips}>
                  <ExamChip label="Tất cả" checked={asked.levelCode === null} onPress={() => choose(null)} />
                  {LEVELS.map((code) => (
                    <ExamChip key={code} label={levelLabel(code)} checked={asked.levelCode === code} onPress={() => choose(code)} />
                  ))}
                </View>
                {waiting ? <ActivityIndicator accessibilityLabel={STATE_TEXT.loading} color={color.jade800} /> : null}
              </>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !data ? (
            <ScreenState status={first.status} onRetry={first.retry} />
          ) : filtered ? (
            // Not in the mockup: proposed to the PO (Q474's sentence of Sổ lỗi, for words).
            <StateBlock icon="search" text="Không có từ nào khớp bộ lọc này.">
              <Button label="Xem tất cả" size="md" onPress={showAll} />
            </StateBlock>
          ) : (
            <StateBlock icon="heart" title="Sổ từ đang trống" text="Lưu từ khi học hoặc tra từ để ôn lại sau.">
              <Button label="Tra từ" size="md" onPress={() => router.navigate('/dictionary')} />
            </StateBlock>
          )
        }
        ListFooterComponent={
          data ? (
            <View style={styles.footer}>
              {more ? <ActivityIndicator accessibilityLabel={STATE_TEXT.loading} color={color.jade800} /> : null}
              <StaleBanner status={moreStatus} onRetry={() => void loadMore()} />
              <Text style={styles.note}>Sổ từ lưu các từ bạn đã đánh dấu “Lưu để ôn”.</Text>
            </View>
          ) : undefined
        }
      />
    </SafeAreaView>
  );
}

/** `.uxa-wordrow`: the row opens the word; the speaker beside it is its own button. */
function Row({ word }: { word: SavedWord }) {
  const level = word.levelCode ? levelLabel(word.levelCode) : null;
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={rowLabel({ id: word.wordId, hanzi: word.hanzi, pinyin: word.pinyin, meaning: word.meaningVi, level })}
        onPress={() => openWord(word.wordId)}
        style={styles.rowMain}
      >
        <View style={styles.rowTop}>
          <Text style={styles.hanzi}>{word.hanzi}</Text>
          <Text style={styles.pinyin}>{word.pinyin}</Text>
        </View>
        <Text style={[styles.meaning, word.meaningVi === null && styles.meaningNone]}>{word.meaningVi ?? NO_VIETNAMESE}</Text>
      </Pressable>
      {/* The row's label already says the level: read once (mockup `aria-hidden`). */}
      {level ? (
        <Text style={styles.badge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {level}
        </Text>
      ) : null}
      {/* No sound to play: no speaker (as the word page), but its place is kept so the badges line up. */}
      {word.audio ? <AudioButton mediaId={word.audio.mediaId} label={`Nghe phát âm ${word.hanzi}`} /> : <View style={styles.noSay} />}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { flexGrow: 1, width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', paddingTop: space[4], paddingHorizontal: space[4], gap: space[2] },
  header: { gap: space[3], marginBottom: space[1] },
  search: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.md, backgroundColor: semantic.surfaceCard },
  lead: { position: 'absolute', left: space[3], zIndex: 1 },
  input: { flex: 1, minWidth: 0, minHeight: MIN_TOUCH, paddingLeft: 40, paddingRight: space[1], paddingVertical: 0, fontFamily: font.sans, fontSize: fontSize.base, color: semantic.textStrong },
  clear: { width: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: space[2] },
  count: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  note: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingRight: space[2],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  rowMain: { flex: 1, minHeight: 70, justifyContent: 'center', gap: 2, paddingVertical: space[3], paddingLeft: space[4] },
  rowTop: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', gap: space[2] },
  hanzi: { ...hanText, fontSize: fontSize.lg, color: semantic.textStrong },
  pinyin: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
  meaning: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.jade800 },
  meaningNone: { color: color.stone600 },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: color.jade800,
    fontFamily: font.sansSemiBold,
    fontSize: fontSize.xs,
    color: color.paper,
  },
  noSay: { width: 44, height: 44 },
  footer: { alignItems: 'center', gap: space[3], paddingTop: space[3] },
});

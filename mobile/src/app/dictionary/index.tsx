/** Tra từ — mockup dictionary.html; behaviour of the web (M7.7c Pha C). */
import { router, useLocalSearchParams } from 'expo-router';
import { useRef } from 'react';
import { ScrollView, Text, TextInput, useWindowDimensions, View, type TextInputInstance } from 'react-native';
import { PressScale } from '../../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';

import { NO_VIETNAMESE, rowLabel, SEARCH_QUERY_MAX_LENGTH, type WordRow } from '../../dictionary/dictionary-model';
import { MachineTranslationCard } from '../../dictionary/machine-translation-card';
import { useSearch } from '../../dictionary/use-search';
import { TOAST_COMING_SOON } from '../../learn/format';
import { openHandwriting, openOcr, openWord } from '../../learn/navigation';
import { makeStyles, useTheme } from '../../theme/theme';
import { font, fontSize, hanText, MIN_TOUCH, space } from '../../theme/tokens';
import { BarButton, DictionaryBar, useLargeText } from '../../ui/dictionary-bar';
import { Icon, type IconName } from '../../ui/icon';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { TabBar } from '../../ui/tab-bar';
import { useToast } from '../../ui/toast';
import { useAnnounce } from '../../ui/use-announce';

export const SLOW_DOWN = 'Bạn tra quá nhanh. Đợi một lát rồi thử lại.';

const TOOLS: { icon: IconName; label: string; open?: () => void }[] = [
  { icon: 'm03-pen', label: 'Tra bằng chữ viết tay', open: openHandwriting },
  { icon: 'camera', label: 'Tra bằng ảnh chụp', open: openOcr },
  { icon: 'm03-mic', label: 'Tra bằng giọng nói' },
];

export default function DictionaryScreen() {
  const styles = useStyles();
  const { color, semantic, m03 } = useTheme();
  const { show, toast } = useToast();
  // `from` (Q530): opened from "Phát âm" on Home. `q` (Q562): a word written by hand that is no entry of its own.
  const { from, q } = useLocalSearchParams<{ from?: string; q?: string }>();
  const search = useSearch(q);
  const input = useRef<TextInputInstance>(null);
  const large = useLargeText();
  const soon = () => show(TOAST_COMING_SOON);
  const { query, answered, problem } = search;

  const failed = problem === 'offline' || problem === 'error';
  const heading = query === null ? 'Nhập từ cần tra' : answered && !failed ? `Kết quả (${answered.rows.length})` : 'Kết quả';
  // Not while failed: ScreenState's StateBlock says the problem, and the heading would cut it off.
  useAnnounce(problem === 'slow' ? SLOW_DOWN : answered && query !== null && !failed ? heading : null);

  let body;
  if (query === null || (!answered && !problem)) {
    // Until the first answer the hint stays, as on the web.
    body = <StateBlock icon="search" text="Gõ chữ Hán, pinyin hoặc nghĩa tiếng Việt để tra từ." />;
  } else if (problem === 'offline' || problem === 'error') {
    body = <ScreenState compact status={problem} onRetry={search.retry} />;
  } else if (answered && answered.rows.length === 0) {
    body = (
      <>
        <StateBlock icon="file-question" title="Không tìm thấy kết quả" text="Thử nhập chữ Hán khác, pinyin không dấu hoặc nghĩa tiếng Việt." />
        {/* Q569: only when the dictionary has no entry for the query. */}
        <MachineTranslationCard query={answered.query} />
      </>
    );
  } else if (answered) {
    body = (
      <View style={styles.list}>
        {answered.rows.map((row, index) => (
          <ResultRow key={row.id} row={row} top={index === 0} />
        ))}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <DictionaryBar
        title="Từ điển"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        end={<BarButton icon="history" label="Lịch sử tra cứu" onPress={soon} />}
      />
      <ScrollView style={styles.body} contentContainerStyle={[styles.main, large && styles.mainLarge]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {from === 'phat-am' ? <Text style={styles.hint}>Mở một từ, bấm micro để chấm thanh điệu.</Text> : null}
        <View testID="search-box" style={[styles.box, large && styles.boxLarge]}>
          <View style={[styles.field, large && styles.fieldLarge]}>
            <View style={styles.lead} pointerEvents="none">
              <Icon name="search" size={19} strokeWidth={1.7} color={semantic.textSubtle} />
            </View>
            <TextInput
              ref={input}
              accessibilityLabel="Tra từ: chữ Hán, pinyin hoặc nghĩa tiếng Việt"
              placeholder="Nhập chữ Hán, pinyin, nghĩa"
              placeholderTextColor={semantic.textMuted}
              value={search.text}
              onChangeText={search.type}
              onSubmitEditing={(event) => {
                const first = search.firstFor(event.nativeEvent.text);
                if (first) openWord(first.id);
              }}
              maxLength={SEARCH_QUERY_MAX_LENGTH}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              returnKeyType="search"
              submitBehavior="submit"
              // The mockup's small placeholder; typed text is full size.
              style={[styles.input, search.text === '' && styles.inputEmpty]}
            />
            {search.text !== '' ? (
              <PressScale
                accessibilityRole="button"
                accessibilityLabel="Xoá nội dung tìm kiếm"
                onPress={() => {
                  search.type('');
                  input.current?.focus();
                }}
                style={styles.clear}
              >
                <Icon name="m03-clear" size={16} color={m03.grayButton} />
              </PressScale>
            ) : null}
          </View>
          <View testID="search-tools" style={[styles.tools, large && styles.toolsLarge]}>
            {TOOLS.map((tool) => (
              <PressScale key={tool.label} accessibilityRole="button" accessibilityLabel={tool.label} onPress={tool.open ?? soon} style={styles.tool}>
                <Icon name={tool.icon} size={21} strokeWidth={1.9} color={color.jade700} />
              </PressScale>
            ))}
          </View>
        </View>
        <Text accessibilityRole="header" style={styles.count}>
          {heading}
        </Text>
        {problem === 'slow' ? (
          <View style={styles.slow}>
            <Text style={styles.slowText}>
              {SLOW_DOWN}
            </Text>
            <PressScale accessibilityRole="button" accessibilityLabel="Thử lại" onPress={search.retry} style={styles.slowRetry}>
              <Text style={styles.slowRetryText}>Thử lại</Text>
            </PressScale>
          </View>
        ) : null}
        {body}
        <PressScale accessibilityRole="button" accessibilityLabel="Xem thêm trong Từ điển Hán Lộ" onPress={soon} style={styles.more}>
          <Icon name="m03-read" size={20} strokeWidth={1.6} color={m03.ink} />
          <Text style={styles.moreText}>Xem thêm trong Từ điển Hán Lộ</Text>
          <Icon name="chevron-right" size={15} color={semantic.textMuted} />
        </PressScale>
      </ScrollView>
      <TabBar current="dictionary" />
      {toast}
    </SafeAreaView>
  );
}

/** `.dict-item`; the first one is the large `.dict-item--top`. */
function ResultRow({ row, top }: { row: WordRow; top: boolean }) {
  const styles = useStyles();
  const narrow = useWindowDimensions().width <= 360;
  const large = useLargeText();
  const level = row.level ? <Text style={[styles.badge, top && styles.badgeTop]}>{row.level}</Text> : null;
  return (
    <PressScale
      testID={`result-${row.id}`}
      accessibilityRole="link"
      accessibilityLabel={rowLabel(row)}
      onPress={() => openWord(row.id)}
      style={[styles.row, top && styles.rowTop, large && styles.rowLarge]}
    >
      <Text
        style={[styles.hanzi, narrow && styles.hanziNarrow, top && styles.hanziTop, large && styles.hanziLarge]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {row.hanzi}
      </Text>
      <View style={[styles.rowBody, large && styles.rowBodyLarge]}>
        <Text style={[styles.pinyin, top && styles.pinyinTop]}>{row.pinyin}</Text>
        <Text style={[styles.meaning, top && styles.meaningTop, row.meaning === null && styles.meaningNone]}>{row.meaning ?? NO_VIETNAMESE}</Text>
        {top ? level : null}
      </View>
      {top ? null : level}
    </PressScale>
  );
}

const useStyles = makeStyles(({ color, semantic, m03 }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingTop: 14, paddingHorizontal: 18, paddingBottom: space[6] },
  mainLarge: { paddingHorizontal: 12 },
  hint: { marginBottom: space[3], fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  box: { flexDirection: 'row', alignItems: 'center', minHeight: 46, borderWidth: 1, borderColor: semantic.borderControl, borderRadius: 9, backgroundColor: semantic.surfaceCard },
  boxLarge: { flexDirection: 'column' },
  field: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  fieldLarge: { flex: 0, alignSelf: 'stretch' },
  lead: { position: 'absolute', left: 11, zIndex: 1 },
  input: { flex: 1, minWidth: 0, minHeight: MIN_TOUCH, paddingLeft: 40, paddingRight: 4, paddingVertical: 0, fontFamily: font.sans, fontSize: 16, color: m03.ink },
  inputEmpty: { fontSize: 13 },
  clear: { width: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  tools: { flexDirection: 'row', alignSelf: 'stretch', borderLeftWidth: 1, borderLeftColor: m03.line, paddingLeft: 4 },
  toolsLarge: { paddingLeft: 0, borderLeftWidth: 0, borderTopWidth: 1, borderTopColor: m03.line },
  tool: { width: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  count: { fontFamily: font.sansMedium, fontSize: 14, color: m03.ink, marginTop: 17, marginBottom: 7 },
  list: { gap: 9 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    paddingVertical: 4,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: m03.line,
    borderRadius: 9,
    backgroundColor: semantic.surfaceCard,
  },
  rowTop: { minHeight: 81, paddingVertical: 6, borderColor: m03.jadeLine },
  hanzi: { ...hanText, width: 129, paddingRight: 8, fontSize: 18.4, letterSpacing: 2.6, color: m03.ink },
  hanziNarrow: { width: 112, paddingRight: 10 },
  hanziTop: { fontSize: 39.2, letterSpacing: 0.8, color: m03.jade, marginBottom: 10 },
  rowBody: { flex: 1, gap: 1, alignItems: 'flex-start' },
  // One column when the text is large.
  rowLarge: { flexDirection: 'column', alignItems: 'flex-start', paddingVertical: 6, paddingHorizontal: 12, gap: 2 },
  hanziLarge: { width: 'auto', alignSelf: 'stretch', paddingRight: 0, marginBottom: 4 },
  rowBodyLarge: { flex: 0, alignSelf: 'stretch' },
  pinyin: { fontFamily: font.sansMedium, fontSize: 11, color: m03.ink },
  pinyinTop: { fontFamily: font.sansSemiBold, fontSize: 13 },
  meaning: { fontFamily: font.sansSemiBold, fontSize: 11, color: m03.jade },
  meaningTop: { fontFamily: font.sansMedium, fontSize: 13, marginTop: 3 },
  meaningNone: { fontFamily: font.sansMedium, color: semantic.textMuted },
  badge: {
    overflow: 'hidden',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 5,
    backgroundColor: m03.blueSoft,
    color: m03.blueInk,
    fontFamily: font.sansMedium,
    fontSize: 11,
  },
  badgeTop: { marginTop: 5, paddingVertical: 0, paddingHorizontal: 5, lineHeight: 14, fontFamily: font.sansBold, fontSize: 11, color: semantic.onAction, backgroundColor: semantic.actionPrimary },
  slow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space[2], marginBottom: 9, paddingHorizontal: space[3], borderRadius: 10, backgroundColor: color.amber100 },
  slowText: { flexGrow: 1, flexShrink: 1, paddingVertical: 10, fontFamily: font.sans, fontSize: fontSize.sm, color: color.amberText },
  slowRetry: { minHeight: MIN_TOUCH, justifyContent: 'center' },
  slowRetryText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.amberText },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: MIN_TOUCH,
    marginTop: 18,
    paddingLeft: 16,
    paddingRight: 10,
    borderWidth: 1,
    borderColor: m03.lineSoft,
    borderRadius: 9,
    backgroundColor: m03.sunken,
  },
  moreText: { flex: 1, fontFamily: font.sans, fontSize: 12, color: m03.ink },
}));

/** Chi tiết từ — mockups word.html and word-full.html, merged as the web page does (M7.7c Pha C). */
import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AudioButton, LessonAudioProvider, useLessonAudio } from '../../audio/lesson-audio';
import { askConsentIfRequired } from '../../auth/app-session';
import { useSession } from '../../auth/session-context';
import { loadWord } from '../../dictionary/dictionary-api';
import { NO_VIETNAMESE, parseWordId, wordView, type WordView } from '../../dictionary/dictionary-model';
import { useSaveWord } from '../../dictionary/use-save-word';
import { TOAST_COMING_SOON } from '../../learn/format';
import { readWordStrokes, type WordStrokes } from '../../learn/stroke-data';
import { useResource } from '../../learn/use-resource';
import { color, font, hanText, MIN_TOUCH, semantic, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { BarButton, DictionaryBar, m03, useLargeText } from '../../ui/dictionary-bar';
import { Icon } from '../../ui/icon';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { focusForScreenReader } from '../../ui/screen-reader-focus';
import { useToast } from '../../ui/toast';
import { useAnnounce } from '../../ui/use-announce';
import { WordMenu } from '../../ui/word-menu';
import { WordSections } from '../../ui/word-sections';
import { WritingBoard } from '../../ui/writing-board';

export const COPY_FAILED = 'Không sao chép được.';
export const NO_STROKES = 'Chưa có dữ liệu nét cho từ này.';
export const STROKES_FAILED = 'Không tải được nét chữ. Vui lòng thử lại.';
export const STROKES_LOADING = 'Đang tải nét chữ…';
/** A read quicker than this says nothing. */
const STROKES_SLOW_MS = 400;

const back = () => (router.canGoBack() ? router.back() : router.replace('/dictionary'));

export default function WordRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const wordId = parseWordId(id);
  if (wordId === null) return <Missing />;
  return (
    <LessonAudioProvider>
      <Word key={wordId} id={wordId} />
    </LessonAudioProvider>
  );
}

function Frame({ title, backLabel, end, children }: { title?: string; backLabel?: string; end?: ReactNode; children: ReactNode }) {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <DictionaryBar title={title} backLabel={backLabel} onBack={back} end={end} />
      <SafeAreaView style={styles.body} edges={['bottom']}>
        {children}
      </SafeAreaView>
    </SafeAreaView>
  );
}

function Missing() {
  return (
    <Frame title="Từ điển" backLabel="Quay lại Tra từ">
      <ScrollView contentContainerStyle={styles.state}>
        <StateBlock icon="file-question" title="Không tìm thấy từ" text="Từ này không có trong từ điển hoặc chưa được công bố.">
          <Button label="Về Tra từ" size="md" onPress={() => router.replace('/dictionary')} />
        </StateBlock>
      </ScrollView>
    </Frame>
  );
}

function Word({ id }: { id: number }) {
  const { data, status, retry } = useResource((session) => loadWord(session, id));
  if (data) return <Page word={wordView(data.word)} initialSaved={data.saved} />;
  if (status === 'ready') return <Missing />;
  return (
    <Frame title="Từ điển">
      <ScrollView contentContainerStyle={styles.state}>
        <ScreenState status={status} onRetry={retry} />
      </ScrollView>
    </Frame>
  );
}

function Page({ word, initialSaved }: { word: WordView; initialSaved: boolean }) {
  const session = useSession();
  const { stop } = useLessonAudio();
  const { show, toast } = useToast({ tabbed: false });
  const [message, setMessage] = useState<string | null>(null);
  const announce = useCallback(
    (text: string) => {
      setMessage(text);
      show(text);
    },
    [show],
  );
  useAnnounce(toast ? message : null);
  const save = useSaveWord(word, initialSaved, announce);
  const [traditional, setTraditional] = useState(false);
  const [menu, setMenu] = useState(false);
  // iOS shows one modal at a time and drops one presented while another is still leaving.
  const [menuLeaving, setMenuLeaving] = useState(false);
  const [board, setBoard] = useState<WordStrokes | null>(null);
  const more = useRef<ComponentRef<typeof View>>(null);
  const reading = useRef(false);
  /** The read the board may still open for. */
  const asked = useRef(0);
  const slow = useRef<ReturnType<typeof setTimeout>>(undefined);
  const large = useLargeText();
  // Covered by another screen: a read still on its way opens nothing over it.
  useFocusEffect(
    useCallback(
      () => () => {
        clearTimeout(slow.current);
        asked.current += 1;
        reading.current = false;
      },
      [],
    ),
  );
  const headword = traditional && word.traditional ? word.traditional : word.hanzi;

  const closeMenu = () => {
    setMenu(false);
    if (Platform.OS === 'ios') setMenuLeaving(true);
    focusForScreenReader(more.current);
  };
  const copy = async () => {
    closeMenu();
    const text = `${word.hanzi} (${word.pinyin})`;
    const done = await Clipboard.setStringAsync(text).catch(() => false);
    announce(done ? `Đã sao chép ${text}` : COPY_FAILED);
  };
  const strokes = async () => {
    closeMenu();
    if (reading.current) return;
    reading.current = true;
    const mine = (asked.current += 1);
    slow.current = setTimeout(() => announce(STROKES_LOADING), STROKES_SLOW_MS);
    let data: WordStrokes | null = null;
    let failed = false;
    try {
      data = await readWordStrokes(session, word.hanzi);
    } catch (error) {
      failed = true;
      askConsentIfRequired(error);
    }
    if (mine !== asked.current) return;
    clearTimeout(slow.current);
    reading.current = false;
    if (!data) return announce(failed ? STROKES_FAILED : NO_STROKES);
    // The board covers the page: its sound stops with it.
    stop();
    setBoard(data);
  };
  const soon = () => announce(TOAST_COMING_SOON);

  return (
    <Frame
      end={
        <>
          <BarButton icon="heart" label="Thêm vào yêu thích" onPress={soon} />
          <BarButton icon="more-vertical" label="Tuỳ chọn khác" expanded={menu} buttonRef={more} onPress={() => setMenu(true)} />
        </>
      }
    >
      <ScrollView contentContainerStyle={[styles.main, large && styles.mainLarge]}>
        <Text accessibilityRole="header" style={styles.hanzi} numberOfLines={1} adjustsFontSizeToFit>
          {headword}
        </Text>
        <View testID="word-mid" style={[styles.mid, large && styles.midLarge]}>
          <Text style={styles.pinyin}>{word.pinyin}</Text>
          {word.mediaId !== null ? <AudioButton mediaId={word.mediaId} label={`Nghe phát âm ${word.hanzi}`} /> : null}
          {word.traditional ? (
            // Q68: switches the headword only.
            <View style={styles.segment} accessibilityLabel="Kiểu chữ">
              {[false, true].map((value) => (
                <Pressable
                  key={String(value)}
                  accessibilityRole="button"
                  accessibilityLabel={value ? 'Phồn thể' : 'Giản thể'}
                  accessibilityState={{ selected: traditional === value }}
                  onPress={() => setTraditional(value)}
                  style={[styles.choice, traditional === value && styles.choiceOn]}
                >
                  <Text style={[styles.choiceText, traditional === value && styles.choiceTextOn]}>{value ? 'Phồn thể' : 'Giản thể'}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        <Text style={[styles.vietnamese, word.vietnamese === null && styles.vietnameseNone]}>{word.vietnamese ?? NO_VIETNAMESE}</Text>
        {word.level ? <Text style={styles.level}>{word.level}</Text> : null}
        <WordSections word={word} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={save.saved ? 'Đã lưu' : 'Lưu để ôn'}
          accessibilityState={{ selected: save.saved, busy: save.busy }}
          onPress={() => void save.toggle()}
          style={[styles.save, save.saved && styles.saveOn]}
        >
          <Icon name={save.saved ? 'check' : 'heart'} size={19} color={save.saved ? '#ffffff' : color.jade800} />
          <Text style={[styles.saveText, save.saved && styles.saveTextOn]}>{save.saved ? 'Đã lưu' : 'Lưu để ôn'}</Text>
        </Pressable>
      </ScrollView>
      <WordMenu
        open={menu}
        onClose={closeMenu}
        onGone={() => setMenuLeaving(false)}
        items={[
          { icon: 'pen-line', label: 'Xem cách viết Hán tự', onPress: () => void strokes() },
          { icon: 'copy', label: 'Sao chép từ', onPress: () => void copy() },
          {
            icon: 'flag',
            label: 'Báo lỗi nội dung',
            onPress: () => {
              closeMenu();
              soon();
            },
          },
        ]}
      />
      {board && !menu && !menuLeaving ? (
        <WritingBoard
          hanzi={word.hanzi}
          pinyin={word.pinyin}
          data={board}
          onClose={() => {
            setBoard(null);
            focusForScreenReader(more.current);
          }}
        />
      ) : null}
      {toast}
    </Frame>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  // Cream canvas as the rest of the app (Q2).
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  state: { flexGrow: 1, justifyContent: 'center', padding: space[4] },
  main: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingTop: 0, paddingLeft: 20, paddingRight: 21, paddingBottom: space[6] },
  mainLarge: { paddingLeft: 12, paddingRight: 12 },
  hanzi: { ...hanText, fontSize: 56, letterSpacing: 7.8, color: m03.jade, marginTop: 21, marginLeft: -1 },
  mid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[3], marginTop: space[3] },
  // One column when the text is large, or the pinyin is squeezed to a letter a line.
  midLarge: { flexDirection: 'column', alignItems: 'flex-start' },
  pinyin: { flexGrow: 1, flexShrink: 1, fontFamily: font.sans, fontSize: 20.8, color: m03.ink, textDecorationLine: 'underline', textDecorationStyle: 'dashed', textDecorationColor: '#8a8c94' },
  segment: { flexDirection: 'row', padding: 2, borderWidth: 1, borderColor: m03.lineSoft, borderRadius: 8, backgroundColor: m03.sunken },
  choice: { minHeight: MIN_TOUCH, minWidth: 69, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2], borderRadius: 6 },
  choiceOn: { backgroundColor: semantic.surfaceCard, shadowColor: '#0b1c46', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  choiceText: { fontFamily: font.sansMedium, fontSize: 12, color: '#2a2e3a' },
  choiceTextOn: { fontFamily: font.sansSemiBold, color: color.jade800 },
  vietnamese: { fontFamily: font.sansSemiBold, fontSize: 17, color: m03.jade, marginTop: space[2] },
  vietnameseNone: { fontFamily: font.sansMedium, color: color.stone600 },
  level: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    marginTop: space[2],
    paddingHorizontal: 7,
    lineHeight: 18,
    borderRadius: 6,
    backgroundColor: color.jade800,
    color: '#ffffff',
    fontFamily: font.sansBold,
    fontSize: 11,
  },
  save: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 13,
    minHeight: MIN_TOUCH,
    marginTop: space[5],
    borderWidth: 1.5,
    borderColor: color.jade700,
    borderRadius: 9,
    backgroundColor: semantic.surfaceCard,
  },
  saveOn: { borderColor: color.jade800, backgroundColor: color.jade800 },
  saveText: { fontFamily: font.sansSemiBold, fontSize: 14.7, color: color.jade800 },
  saveTextOn: { color: '#ffffff' },
});

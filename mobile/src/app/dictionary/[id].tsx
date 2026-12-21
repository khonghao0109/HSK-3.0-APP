/** Chi tiết từ — mockups word.html and word-full.html, merged as the web page does (M7.7c Pha C). */
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PressScale } from '../../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AudioButton, LessonAudioProvider, modelSound, useLessonAudio } from '../../audio/lesson-audio';
import { RECORD_LIMIT_MS, usePracticeRecorder } from '../../audio/practice-recorder';
import { loadWord } from '../../dictionary/dictionary-api';
import { NO_VIETNAMESE, parseWordId, wordView, type WordView } from '../../dictionary/dictionary-model';
import { useSaveWord } from '../../dictionary/use-save-word';
import { TOAST_COMING_SOON } from '../../learn/format';
import { useResource } from '../../learn/use-resource';
import { color, font, hanText, MIN_TOUCH, radius, semantic, space, elevation } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { BarButton, DictionaryBar, m03, useLargeText } from '../../ui/dictionary-bar';
import { Icon } from '../../ui/icon';
import { MicWhyDialog, RecorderSheet } from '../../ui/practice-sheet';
import { Rise } from '../../ui/rise';
import { ReportDialog } from '../../ui/report-dialog';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { focusForScreenReader } from '../../ui/screen-reader-focus';
import { SpeechNote } from '../../ui/speech-buttons';
import { useToast } from '../../ui/toast';
import { useAnnounce } from '../../ui/use-announce';
import { WordMenu } from '../../ui/word-menu';
import { WordSections } from '../../ui/word-sections';

export const COPY_FAILED = 'Không sao chép được.';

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
  const audio = useLessonAudio();
  const recorder = usePracticeRecorder(RECORD_LIMIT_MS.word);
  const recording = recorder.state === 'recording';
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
  const more = useRef<ComponentRef<typeof View>>(null);
  // iOS: the practice screen opens once the menu has left (it drops what comes while a modal is still leaving).
  const writeNext = useRef(false);
  const reportNext = useRef(false);
  const [reporting, setReporting] = useState(false);
  const large = useLargeText();
  const headword = traditional && word.traditional ? word.traditional : word.hanzi;

  const closeMenu = () => {
    setMenu(false);
    focusForScreenReader(more.current);
  };
  const copy = async () => {
    closeMenu();
    const text = `${word.hanzi} (${word.pinyin})`;
    const done = await Clipboard.setStringAsync(text).catch(() => false);
    announce(done ? `Đã sao chép ${text}` : COPY_FAILED);
  };
  /** Luyện viết Hán tự (M7.5a, Q465): its own screen, which reads the strokes. */
  const write = () => router.navigate({ pathname: '/hanzi-writing', params: { hanzi: word.hanzi } });
  const strokes = () => {
    closeMenu();
    // The practice screen covers the page: its sound stops with it.
    audio.stop();
    if (Platform.OS === 'ios') writeNext.current = true;
    else write();
  };
  const report = () => {
    // Not closeMenu: on Android its late focus on ⋮ would land under the dialog. Closing the dialog gives it.
    setMenu(false);
    if (Platform.OS === 'ios') reportNext.current = true;
    else setReporting(true);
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Ghi âm ${word.hanzi}`}
            accessibilityState={{ selected: recording }}
            onPress={() => void (recording ? recorder.stop() : recorder.start())}
            style={({ pressed }) => [styles.mic, recording && styles.micOn, pressed && styles.micPressed]}
          >
            <Icon name="mic" size={20} color={recording ? color.red600 : semantic.textStrong} />
          </Pressable>
          {word.traditional ? (
            // Q68: switches the headword only.
            <View style={styles.segment} accessibilityLabel="Kiểu chữ">
              {[false, true].map((value) => (
                <PressScale
                  key={String(value)}
                  accessibilityRole="button"
                  accessibilityLabel={value ? 'Phồn thể' : 'Giản thể'}
                  accessibilityState={{ selected: traditional === value }}
                  onPress={() => setTraditional(value)}
                  style={[styles.choice, traditional === value && styles.choiceOn]}
                >
                  <Text style={[styles.choiceText, traditional === value && styles.choiceTextOn]}>{value ? 'Phồn thể' : 'Giản thể'}</Text>
                </PressScale>
              ))}
            </View>
          ) : null}
        </View>
        {recorder.state === 'idle' ? null : (
          <View style={styles.recorder}>
            <RecorderSheet recorder={recorder} limitMs={RECORD_LIMIT_MS.word} hanzi={word.hanzi} pinyin={word.pinyin} wordId={word.id} onModel={modelSound(audio, word.hanzi, word.mediaId)} />
            <SpeechNote missing={audio.voice === 'none' && word.mediaId === null} />
          </View>
        )}
        <Text style={[styles.vietnamese, word.vietnamese === null && styles.vietnameseNone]}>{word.vietnamese ?? NO_VIETNAMESE}</Text>
        {word.level ? <Text style={styles.level}>{word.level}</Text> : null}
        <Rise index={1}>
          <WordSections word={word} />
        </Rise>
        <PressScale
          accessibilityRole="button"
          accessibilityLabel={save.saved ? 'Đã lưu' : 'Lưu để ôn'}
          accessibilityState={{ selected: save.saved, busy: save.busy }}
          onPress={() => void save.toggle()}
          style={[styles.save, save.saved && styles.saveOn]}
        >
          <Icon name={save.saved ? 'check' : 'heart'} size={19} color={save.saved ? color.paper : semantic.textBrand} />
          <Text style={[styles.saveText, save.saved && styles.saveTextOn]}>{save.saved ? 'Đã lưu' : 'Lưu để ôn'}</Text>
        </PressScale>
      </ScrollView>
      <WordMenu
        open={menu}
        onClose={closeMenu}
        onGone={() => {
          if (reportNext.current) {
            reportNext.current = false;
            setReporting(true);
          }
          if (!writeNext.current) return;
          writeNext.current = false;
          write();
        }}
        items={[
          { icon: 'pen-line', label: 'Xem cách viết Hán tự', onPress: strokes },
          { icon: 'copy', label: 'Sao chép từ', onPress: () => void copy() },
          {
            icon: 'flag',
            label: 'Báo lỗi nội dung',
            onPress: report,
          },
        ]}
      />
      <MicWhyDialog recorder={recorder} />
      <ReportDialog
        open={reporting}
        onClose={() => {
          setReporting(false);
          focusForScreenReader(more.current);
        }}
        target={{ targetType: 'word', targetId: word.id }}
        label={`${word.hanzi} (${word.pinyin})`}
        onDone={announce}
      />
      {toast}
    </Frame>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  // The canvas, as the rest of the app (Q551).
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  state: { flexGrow: 1, justifyContent: 'center', padding: space[4] },
  main: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingTop: 0, paddingLeft: 20, paddingRight: 21, paddingBottom: space[6] },
  mainLarge: { paddingLeft: 12, paddingRight: 12 },
  hanzi: { ...hanText, fontSize: 56, letterSpacing: 7.8, color: m03.jade, marginTop: 21, marginLeft: -1 },
  mid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[3], marginTop: space[3] },
  // One column when the text is large, or the pinyin is squeezed to a letter a line.
  midLarge: { flexDirection: 'column', alignItems: 'flex-start' },
  pinyin: { flexGrow: 1, flexShrink: 1, fontFamily: font.sans, fontSize: 20.8, color: m03.ink, textDecorationLine: 'underline', textDecorationStyle: 'dashed', textDecorationColor: semantic.borderControl },
  // As the speaker beside it (`AudioButton`).
  mic: { width: MIN_TOUCH, height: MIN_TOUCH, borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard, alignItems: 'center', justifyContent: 'center' },
  micOn: { borderColor: color.red600, backgroundColor: color.red100 },
  micPressed: { backgroundColor: semantic.surfaceFaint },
  recorder: { gap: space[3], marginTop: space[3] },
  segment: { flexDirection: 'row', padding: 2, borderWidth: 1, borderColor: m03.lineSoft, borderRadius: 8, backgroundColor: m03.sunken },
  choice: { minHeight: MIN_TOUCH, minWidth: 69, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2], borderRadius: 6 },
  choiceOn: { backgroundColor: semantic.surfaceCard, ...elevation.e1 },
  choiceText: { fontFamily: font.sansMedium, fontSize: 12, color: semantic.textBody },
  choiceTextOn: { fontFamily: font.sansSemiBold, color: semantic.textBrand },
  vietnamese: { fontFamily: font.sansSemiBold, fontSize: 17, color: m03.jade, marginTop: space[2] },
  vietnameseNone: { fontFamily: font.sansMedium, color: semantic.textMuted },
  level: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    marginTop: space[2],
    paddingHorizontal: 7,
    lineHeight: 18,
    borderRadius: 6,
    backgroundColor: semantic.actionPrimary,
    color: color.paper,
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
  saveOn: { borderColor: semantic.actionPrimary, backgroundColor: semantic.actionPrimary },
  saveText: { fontFamily: font.sansSemiBold, fontSize: 14.7, color: semantic.textBrand },
  saveTextOn: { color: color.paper },
});

/**
 * "Video bài học" (mockup mobile/video-player.html, M3.8b C4; Q472, Q473): the YouTube player in a WebView (only
 * after "Phát video", so nothing reaches Google before), the line at the player time in Hán / Pinyin / Việt, Lặp câu,
 * speed, shadowing (record and play back on the phone, no score), and the words of the video with "Lưu để ôn".
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { PressScale } from '../../ui/press-scale';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { requestJson } from '../../api/client';
import { parseVideoDetail, type VideoDetail, type VideoWord } from '../../api/video-contract';
import { LessonAudioProvider } from '../../audio/lesson-audio';
import { MIC_WHY, RECORD_LIMIT_MS, recordingClock, usePracticeRecorder } from '../../audio/practice-recorder';
import { useSession } from '../../auth/session-context';
import { sendWordSaved } from '../../dictionary/use-save-word';
import { levelLabel } from '../../learn/format';
import { useResource } from '../../learn/use-resource';
import { makeStyles, useTheme } from '../../theme/theme';
import { font, fontSize, hanText, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, space, player } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { Dialog } from '../../ui/dialog';
import { DictionaryBar } from '../../ui/dictionary-bar';
import { ExamChip } from '../../ui/exam-chip';
import { Icon, type IconName } from '../../ui/icon';
import { MIC_DENIED, MIC_FAILED } from '../../ui/practice-sheet';
import { ReportButton } from '../../ui/report-dialog';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { useToast } from '../../ui/toast';
import { useAnnounce } from '../../ui/use-announce';
import { useReducedMotion } from '../../ui/use-reduced-motion';
import { durationLabel, tileText, VideoTile } from '../../ui/video-tile';
import {
  centerScrollTop,
  lineAt,
  parsePlayerMessage,
  PLAYER_ORIGIN,
  playerCommand,
  PLAYER_ERROR_TEXT,
  playerHtml,
  recentlyScrolled,
  sentenceWords,
  splitLineTimed,
  tokenStateAt,
  watchUrl,
  youtubeLink,
} from '../../video/player-bridge';
import { decideWebViewNavigation, isPlayerMessage, isPlayerPage } from '../../video/webview-navigation';

const SUBTITLES = [
  { key: 'hanzi', label: 'Hán' },
  { key: 'pinyin', label: 'Pinyin' },
  { key: 'meaningVi', label: 'Việt' },
] as const;
type Subtitle = (typeof SUBTITLES)[number]['key'];
const SPEEDS = [0.75, 1, 1.25];
const speedLabel = (rate: number) => `${String(rate).replace('.', ',')}×`;
/** Proposed copy (PO review, Q473): shadowing has no score until M7.2. */
const SHADOW_NOTE = 'Shadowing chỉ ghi âm để bạn tự nghe lại, chưa chấm điểm phát âm. Tính năng chấm điểm sẽ có sau.';
const FAILED = 'Không tải được trình phát YouTube. Kiểm tra kết nối mạng rồi thử lại.';

/** A touch on the player this recent counts as the learner's tap for a YouTube link (decideWebViewNavigation). */
const TAP_WINDOW_MS = 1500;
/** A jump from inside the looped line to this far past its end is a scrub, not playback running on (as on the web). */
const LOOP_GRACE_MS = 1000;
/** No "ready" from the page this long after "Phát video" (offline, script blocked): the failed state, not a black stage. */
const LOAD_TIMEOUT_MS = 15_000;

/** A YouTube link leaves the app only once it is https, on a YouTube host, with a valid id. */
const openOnYouTube = (url: string) => {
  const link = youtubeLink(url);
  if (link) void Linking.openURL(link).catch(() => undefined);
};

type SaveWrapper = (send: () => Promise<boolean>) => Promise<boolean>;

export default function VideoScreen() {
  const styles = useStyles();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, status, retry, discard } = useResource((session) => requestJson(session, `/learning/videos/${encodeURIComponent(id)}`, parseVideoDetail));
  // Back on the screen: the detail again, once, for `saved` of its words (a word may have changed on another screen).
  const shown = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (shown.current) retry();
      shown.current = true;
    }, [retry]),
  );
  // A save drops the re-read on its way (it would bring back the older `saved`); read again once every save settled.
  const saves = useRef({ open: 0, owed: false });
  const whileSaving = useCallback(
    async (send: () => Promise<boolean>) => {
      if (discard()) saves.current.owed = true;
      saves.current.open += 1;
      const result = await send();
      saves.current.open -= 1;
      if (saves.current.open === 0 && saves.current.owed) {
        saves.current.owed = false;
        retry();
      }
      return result;
    },
    [discard, retry],
  );
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <DictionaryBar title="Video bài học" backLabel="Quay lại danh sách video" onBack={() => (router.canGoBack() ? router.back() : router.replace('/videos'))} />
      {data ? (
        <LessonAudioProvider>
          <Player video={data} whileSaving={whileSaving} />
        </LessonAudioProvider>
      ) : (
        <View style={styles.body}>
          <ScreenState status={status} onRetry={retry} />
        </View>
      )}
    </SafeAreaView>
  );
}

function Player({ video, whileSaving }: { video: VideoDetail; whileSaving: SaveWrapper }) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  // `WebView<object>`: its declared default `P = undefined` makes the props `never` (react-native-webview 14.0.1 index.d.ts).
  const web = useRef<WebView<object>>(null);
  const touchedAt = useRef(-Infinity);
  const html = playerHtml(video.youtubeVideoId);
  /** Every WebView navigation (TL, M3.8b C4): allow, block, or open the rebuilt YouTube link outside the app. */
  const guardNavigation = (request: ShouldStartLoadRequest) => {
    const tapped = Date.now() - touchedAt.current < TAP_WINDOW_MS;
    const decision = decideWebViewNavigation(request, { baseUrl: PLAYER_ORIGIN, tapped });
    if (typeof decision === 'object') void Linking.openURL(decision.openExternal).catch(() => undefined);
    return decision === 'allow';
  };
  const [started, setStarted] = useState(0);
  // The sentence shown instead of the player; only FAILED (network or unknown) offers "Thử lại".
  const [failure, setFailure] = useState<string | null>(html ? null : FAILED);
  const [rates, setRates] = useState<number[]>([]);
  const [rate, setRate] = useState(1);
  // A failed player is gone: its speed goes with it, the next one starts at 1×.
  const fail = useCallback((text: string) => {
    setFailure(text);
    setRates([]);
    setRate(1);
  }, []);
  const loadTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!started || failure) return;
    const timer = setTimeout(() => fail(FAILED), LOAD_TIMEOUT_MS);
    loadTimer.current = timer;
    return () => clearTimeout(timer);
  }, [started, failure, fail]);
  const loadFailed = () => fail(FAILED);
  // The guard said no, but Android lets a navigation through after its 250 ms: a main frame off the player page fails the player.
  const checkMainFrame = (url: string) => {
    if (!isPlayerPage(url, PLAYER_ORIGIN)) loadFailed();
  };
  const [ms, setMs] = useState(-1);
  const [ready, setReady] = useState(false);
  // Lines, Lặp câu and the speeds need a player that is ready and has not failed since.
  const live = ready && failure === null;
  const [main, setMain] = useState<Subtitle>('hanzi');
  const [loop, setLoop] = useState<number | null>(null);
  const lastRead = useRef(-1);
  const lines = video.lines;
  const current = lineAt(lines, ms);
  const line = current >= 0 ? lines[current] : null;
  // Q574: the lines scroll in a box of their own, which follows the line being played unless the learner just dragged it.
  const linesBox = useRef<ScrollViewInstance>(null);
  const rows = useRef<{ y: number; height: number }[]>([]);
  const box = useRef({ view: 0, content: 0 });
  const draggedAt = useRef(-Infinity);
  const reduced = useReducedMotion();
  useEffect(() => {
    const row = rows.current[current];
    if (!row || recentlyScrolled(draggedAt.current, Date.now())) return;
    const y = centerScrollTop({ itemTop: row.y, itemHeight: row.height, viewHeight: box.current.view, contentHeight: box.current.content });
    linesBox.current?.scrollTo({ y, animated: reduced === false });
  }, [current, reduced]);
  const tokens = useMemo(() => (line ? splitLineTimed(line, video.words.map((word) => word.hanzi)) : []), [line, video.words]);
  const send = (command: 'play' | 'pause' | 'seek' | 'rate', value?: number) => web.current?.injectJavaScript(playerCommand(command, value));
  // Leaving the screen or the app pauses the video; coming back never plays it by itself.
  const focused = useRef(true);
  const appActive = useRef(true);
  const pause = useCallback(() => web.current?.injectJavaScript(playerCommand('pause')), []);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        pause();
      };
    }, [pause]),
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      appActive.current = state === 'active';
      if (!appActive.current) pause();
    });
    return () => subscription.remove();
  }, [pause]);
  const recorder = usePracticeRecorder(RECORD_LIMIT_MS.sentence);
  const { show, toast } = useToast({ tabbed: false });
  const announce = show;

  const onMessage = (event: WebViewMessageEvent) => {
    if (!isPlayerMessage(event.nativeEvent.url, PLAYER_ORIGIN, Platform.OS)) return;
    const said = parsePlayerMessage(event.nativeEvent.data);
    if (!said) return;
    if (said.type === 'ready') {
      clearTimeout(loadTimer.current);
      setReady(true);
      setRates(said.rates);
      if (focused.current && appActive.current) send('play');
    } else if (said.type === 'time') {
      const looped = loop === null ? null : lines[loop];
      const before = lastRead.current;
      lastRead.current = said.ms;
      if (looped && said.ms >= looped.endMs) {
        // Lặp câu: past the end of the line, back to its start; from inside it to far past it is a scrub that ends the loop.
        if (!(before < looped.endMs && said.ms >= looped.endMs + LOOP_GRACE_MS)) {
          send('seek', looped.startMs);
          lastRead.current = looped.startMs;
          return;
        }
        setLoop(null);
      }
      setMs(said.ms);
    } else if (said.type === 'rate') setRate(said.rate);
    else if (said.type === 'error') fail(PLAYER_ERROR_TEXT[said.code] ?? FAILED);
  };
  const seekTo = (index: number) => {
    send('seek', lines[index].startMs);
    lastRead.current = lines[index].startMs;
    if (loop !== null) setLoop(index);
  };
  const record = () => {
    // The video would be heard in the take.
    send('pause');
    void recorder.start();
  };
  const recording = recorder.state === 'recording';
  // Said when the recording starts, is refused or fails; the ticking clock is never read out.
  useAnnounce(recording ? `Đang ghi âm, tự dừng sau ${RECORD_LIMIT_MS.sentence / 1000} giây.` : recorder.state === 'denied' ? MIC_DENIED : recorder.state === 'failed' ? MIC_FAILED : null);

  return (
    <>
      <ScrollView testID="video-body" keyboardShouldPersistTaps="handled" style={styles.body} contentContainerStyle={{ paddingBottom: space[6] + insets.bottom }}>
        <View style={styles.column}>
          {failure ? (
            <StateBlock icon="alert-triangle" tone="warn" text={failure}>
              {failure === FAILED && html ? (
                <Button
                  label="Thử lại"
                  size="md"
                  onPress={() => {
                    setFailure(null);
                    setReady(false);
                    // The new player starts at 1× and says its rates again when ready.
                    setRates([]);
                    setRate(1);
                    setStarted((value) => value + 1);
                  }}
                />
              ) : null}
              {youtubeLink(watchUrl(video.youtubeVideoId)) ? (
                <Button label="Mở trên YouTube" size="md" variant="outline" onPress={() => openOnYouTube(watchUrl(video.youtubeVideoId))} />
              ) : null}
            </StateBlock>
          ) : started && html ? (
            <View
              testID="video-stage"
              style={styles.stage}
              onTouchStart={() => {
                touchedAt.current = Date.now();
              }}
            >
              <WebView<object>
                key={started}
                ref={web}
                testID="video-webview"
                source={{ html, baseUrl: PLAYER_ORIGIN }}
                // ['*']: otherwise the library opens non-whitelisted URLs itself (WebViewShared.tsx:47-60); the guard decides all.
                originWhitelist={['*']}
                onShouldStartLoadWithRequest={guardNavigation}
                setSupportMultipleWindows={false}
                javaScriptCanOpenWindowsAutomatically={false}
                mixedContentMode="never"
                onMessage={onMessage}
                onLoadStart={(event) => checkMainFrame(event.nativeEvent.url)}
                onNavigationStateChange={(event) => checkMainFrame(event.url)}
                onError={loadFailed}
                onHttpError={loadFailed}
                onContentProcessDidTerminate={loadFailed}
                onRenderProcessGone={loadFailed}
                allowsInlineMediaPlayback
                allowsFullscreenVideo
                mediaPlaybackRequiresUserAction={false}
                style={styles.web}
              />
            </View>
          ) : (
            <VideoTile id={video.id} text={tileText(video.title, video.words[0]?.hanzi)} durationMs={video.subtitleDurationMs} large>
              <PressScale accessibilityRole="button" accessibilityLabel="Phát video" onPress={() => setStarted(1)} style={styles.play}>
                <Icon name="play" size={32} color={player.icon} />
              </PressScale>
            </VideoTile>
          )}

          <View testID="subtitle" accessibilityLabel="Phụ đề hiện tại" style={styles.subtitle}>
            {line
              ? SUBTITLES.map(({ key }) =>
                  line[key] ? (
                    <Text key={key} style={[key === 'hanzi' ? styles.subHan : styles.subText, key !== main && styles.subDim]}>
                      {/* Q572: nested Text stays one text for the screen reader; a dimmed hanzi line is not highlighted (contrast). */}
                      {key === 'hanzi' && main === 'hanzi'
                        ? tokens.map((token, index) => {
                            const state = tokenStateAt(token, line, ms);
                            return (
                              <Text key={index} style={state === 'now' ? styles.subNow : state === 'next' ? styles.subNext : undefined}>
                                {token.text}
                              </Text>
                            );
                          })
                        : line[key]}
                    </Text>
                  ) : null,
                )
              : null}
          </View>

          <View style={styles.content}>
            <Text accessibilityRole="header" style={styles.h1}>
              {video.title}
            </Text>
            <View style={styles.meta}>
              <Text style={styles.badge}>{levelLabel(video.level.code)}</Text>
              {video.channel ? <Text style={styles.muted}>{video.channel}</Text> : null}
            </View>

            <Text accessibilityRole="header" style={styles.h3}>
              Phụ đề
            </Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Chọn dòng phụ đề chính" style={styles.row}>
              {SUBTITLES.map(({ key, label }) => (
                <ExamChip key={key} label={label} checked={main === key} onPress={() => setMain(key)} />
              ))}
            </View>
            <Text style={styles.fine}>Cả 3 dòng phụ đề luôn hiện; nút chọn làm nổi dòng tương ứng.</Text>

            <View accessibilityLabel="Công cụ luyện nghe" style={styles.row}>
              <Tool
                icon="rotate-cw"
                label="Lặp câu"
                selected={loop !== null}
                disabled={!live || (loop === null && current < 0)}
                onPress={() => {
                  setLoop(loop === null ? current : null);
                  announce(loop === null ? 'Đã bật lặp câu.' : 'Đã tắt lặp câu.');
                }}
              />
              <View accessibilityRole="radiogroup" accessibilityLabel="Tốc độ phát video" style={styles.row}>
                {SPEEDS.map((speed) => {
                  const off = !live || !rates.includes(speed);
                  return (
                    <PressScale
                      key={speed}
                      accessibilityRole="radio"
                      accessibilityLabel={speedLabel(speed)}
                      accessibilityState={{ checked: rate === speed, disabled: off }}
                      disabled={off}
                      onPress={() => send('rate', speed)}
                      style={[styles.speed, rate === speed && styles.speedOn, off && styles.off]}
                    >
                      <Text style={[styles.toolText, rate === speed && styles.speedTextOn]}>{speedLabel(speed)}</Text>
                    </PressScale>
                  );
                })}
              </View>
            </View>
            <Text style={styles.fine}>{`Tốc độ ${speedLabel(rate)}`}</Text>

            <View style={styles.row}>
              <Tool icon="mic" label="Shadowing (ghi âm)" selected={recording} onPress={() => (recording ? void recorder.stop() : record())} />
              {recorder.state === 'recorded' ? (
                <>
                  <Tool icon="play" label="Nghe lại" onPress={recorder.play} />
                  <Tool icon="rotate-ccw" label="Ghi âm lại" onPress={record} />
                </>
              ) : null}
            </View>
            {recording || recorder.state === 'denied' || recorder.state === 'failed' ? (
              <Text style={styles.status}>
                {recording ? `Đang ghi âm ${recordingClock(recorder.elapsedMs)}, tự dừng sau ${RECORD_LIMIT_MS.sentence / 1000} giây.` : recorder.state === 'denied' ? MIC_DENIED : MIC_FAILED}
              </Text>
            ) : null}
            <Text style={styles.fine}>{SHADOW_NOTE}</Text>
            {/* Q412: Android says nothing of its own; the app says why before the system asks. */}
            <Dialog open={recorder.explaining} testID="mic-why-dialog" title="Cho phép dùng micro" onClose={() => recorder.explained(false)}>
              <Text style={styles.muted}>{MIC_WHY}</Text>
              <View style={styles.row}>
                <Button label="Để sau" size="md" variant="outline" onPress={() => recorder.explained(false)} />
                <Button label="Tiếp tục" size="md" onPress={() => recorder.explained(true)} />
              </View>
            </Dialog>

            {lines.length > 0 ? (
              <>
                <Text accessibilityRole="header" style={styles.h2}>
                  Các câu trong video
                </Text>
                <ScrollView
                  testID="video-lines"
                  ref={linesBox}
                  nestedScrollEnabled
                  style={styles.linesBox}
                  contentContainerStyle={styles.linesList}
                  onLayout={(event) => (box.current.view = event.nativeEvent.layout.height)}
                  onContentSizeChange={(_width, height) => (box.current.content = height)}
                  onScrollBeginDrag={() => (draggedAt.current = Date.now())}
                >
                  {lines.map((item, index) => (
                    <View
                      key={`${item.startMs}-${index}`}
                      testID={`video-line-${index}`}
                      onLayout={(event) => {
                        rows.current[index] = { y: event.nativeEvent.layout.y, height: event.nativeEvent.layout.height };
                      }}
                    >
                      <PressScale
                        accessibilityRole="button"
                        accessibilityLabel={`Phát từ câu ${index + 1}: ${item.hanzi}`}
                        accessibilityState={{ selected: index === current, disabled: !live }}
                        disabled={!live}
                        onPress={() => seekTo(index)}
                        style={[styles.lineRow, index === current && styles.lineOn, !live && styles.off]}
                      >
                        <Text style={styles.muted}>{durationLabel(item.startMs)}</Text>
                        <Text style={styles.lineHan}>{item.hanzi}</Text>
                      </PressScale>
                    </View>
                  ))}
                </ScrollView>
              </>
            ) : null}

            <Words words={video.words} line={line} announce={announce} whileSaving={whileSaving} />
            <ReportButton target={{ targetType: 'video', targetId: video.id }} label={video.title} onDone={announce} />
          </View>
        </View>
      </ScrollView>
      {toast}
    </>
  );
}

function Tool({ icon, label, selected, disabled, onPress }: { icon: IconName; label: string; selected?: boolean; disabled?: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.tool, selected && styles.toolOn, disabled && styles.off]}
    >
      <Icon name={icon} size={18} color={selected ? semantic.textBrand : semantic.textStrong} />
      <Text style={[styles.toolText, selected && styles.toolTextOn]}>{label}</Text>
    </PressScale>
  );
}

/**
 * "Từ vựng trong video": chips of the levels present (mockup); a word without `wordId` shows its hanzi only (Q467).
 * Q573: "Câu đang phát" lists only the words of `line`, the line on screen.
 */
function Words({
  words,
  line,
  announce,
  whileSaving,
}: {
  words: VideoWord[];
  line: VideoDetail['lines'][number] | null;
  announce: (text: string) => void;
  whileSaving: SaveWrapper;
}) {
  const styles = useStyles();
  const session = useSession();
  const [byLine, setByLine] = useState(false);
  const [level, setLevel] = useState<string | null>(null);
  // By wordId and here, not in a row: two rows can be one Word, and a row unmounts while the level filter hides it.
  const [saved, setSaved] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState<number[]>([]);
  const sending = useRef(new Set<number>());
  // A fresh detail carries `saved` from the server.
  const [shownWords, setShownWords] = useState(words);
  if (shownWords !== words) {
    setShownWords(words);
    setSaved({});
  }
  const put = (id: number, value: boolean) => setSaved((all) => ({ ...all, [id]: value }));
  const toggle = async (word: { id: number; hanzi: string }, was: boolean) => {
    if (sending.current.has(word.id)) return;
    sending.current.add(word.id);
    setBusy((ids) => [...ids, word.id]);
    put(word.id, !was);
    put(word.id, await whileSaving(() => sendWordSaved(session, word, !was, announce)));
    sending.current.delete(word.id);
    setBusy((ids) => ids.filter((other) => other !== word.id));
  };
  if (words.length === 0) return null;
  const codes = [...new Set(words.flatMap((word) => (word.levelCode ? [word.levelCode] : [])))].sort();
  const pool = !byLine ? words : line ? sentenceWords(line, words) : [];
  const shown = level === null ? pool : pool.filter((word) => word.levelCode === level);
  const [empty, emptyText] =
    byLine && !line
      ? ['Chưa phát tới câu nào', 'Phát video để xem từ vựng của câu đang phát.']
      : pool.length === 0
        ? ['Câu này không có từ trong danh sách', 'Chọn "Cả video" để xem mọi từ vựng của video.']
        : ['Không có từ ở cấp này', 'Chọn cấp HSK khác để xem từ vựng có trong video.'];
  return (
    <>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.h2}>
          Từ vựng trong video
        </Text>
        <Text style={styles.muted}>{`${pool.length} từ`}</Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Phạm vi từ vựng" style={styles.row}>
        <ExamChip label="Cả video" checked={!byLine} onPress={() => setByLine(false)} />
        <ExamChip label="Câu đang phát" checked={byLine} onPress={() => setByLine(true)} />
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Lọc từ vựng theo cấp HSK" style={styles.row}>
        <ExamChip label="Tất cả" checked={level === null} onPress={() => setLevel(null)} />
        {codes.map((code) => (
          <ExamChip key={code} label={levelLabel(code)} checked={level === code} onPress={() => setLevel(code)} />
        ))}
      </View>
      {shown.length === 0 ? (
        <StateBlock icon="book" title={empty} text={emptyText} />
      ) : (
        shown.map((word) => (
          <View key={word.hanzi} style={styles.word}>
            <View style={styles.grow}>
              <Text style={styles.wordHan}>{word.hanzi}</Text>
              {word.pinyin || word.meaningVi ? (
                <Text style={styles.muted}>
                  {word.pinyin}
                  {word.pinyin && word.meaningVi ? ' · ' : ''}
                  {word.meaningVi ? <Text style={styles.wordVi}>{word.meaningVi}</Text> : null}
                </Text>
              ) : null}
            </View>
            {word.wordId !== null ? <SaveButton word={{ id: word.wordId, hanzi: word.hanzi }} saved={saved[word.wordId] ?? word.saved} busy={busy.includes(word.wordId)} onToggle={toggle} /> : null}
          </View>
        ))
      )}
    </>
  );
}

function SaveButton({
  word,
  saved,
  busy,
  onToggle,
}: {
  word: { id: number; hanzi: string };
  saved: boolean;
  busy: boolean;
  onToggle: (word: { id: number; hanzi: string }, was: boolean) => Promise<void>;
}) {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={saved ? `Đã lưu ${word.hanzi}` : `Lưu ${word.hanzi} để ôn`}
      accessibilityState={{ selected: saved, busy }}
      onPress={() => void onToggle(word, saved)}
      style={[styles.save, saved && styles.saveOn]}
    >
      <Icon name={saved ? 'check' : 'heart'} size={16} color={saved ? semantic.onAction : semantic.textBrand} />
      <Text style={[styles.saveText, saved && styles.saveTextOn]}>{saved ? 'Đã lưu' : 'Lưu để ôn'}</Text>
    </PressScale>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  column: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center' },
  stage: { aspectRatio: 16 / 9, backgroundColor: player.frame },
  web: { flex: 1, backgroundColor: player.frame },
  play: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', backgroundColor: player.button },
  // `.uxa-sub`: three lines on navy; the chosen one is full white, the others dimmed.
  subtitle: { minHeight: 64, gap: 4, paddingVertical: space[3], paddingHorizontal: space[4], backgroundColor: player.band },
  subHan: { ...hanText, fontSize: 20, lineHeight: 30, color: color.paper },
  subText: { fontFamily: font.sans, fontSize: fontSize.sm, color: player.textSoft },
  subDim: { opacity: 0.55 },
  subNow: { color: player.textNow },
  subNext: { color: player.textNext },
  content: { gap: space[3], padding: space[4] },
  h1: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  h2: { marginTop: space[2], fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  h3: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: space[2] },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  badge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill, backgroundColor: semantic.surfaceFaint, fontFamily: font.sansSemiBold, fontSize: 11, color: semantic.textBrand },
  muted: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  fine: { fontFamily: font.sans, fontSize: fontSize.xs, lineHeight: 18, color: semantic.textMuted },
  status: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textStrong },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  grow: { flex: 1, gap: 2 },
  tool: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: MIN_TOUCH,
    paddingHorizontal: space[3],
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  toolOn: { borderColor: color.jade200, backgroundColor: semantic.surfaceFaint },
  toolText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  toolTextOn: { color: semantic.textBrand },
  off: { opacity: 0.45 },
  speed: { minWidth: MIN_TOUCH + 4, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  speedOn: { borderColor: semantic.actionPrimary, backgroundColor: semantic.actionPrimary },
  speedTextOn: { color: semantic.onAction },
  // About 8 lines; the rest scroll inside.
  linesBox: { flexGrow: 0, maxHeight: 360 },
  // The gap the rows had in `content` before they had a box.
  linesList: { gap: space[3] },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: MIN_TOUCH, paddingHorizontal: space[3], borderRadius: radius.sm },
  lineOn: { backgroundColor: color.jade50 },
  lineHan: { ...hanText, flex: 1, fontSize: fontSize.base, color: semantic.textStrong },
  word: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    minHeight: 56,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  wordHan: { ...hanText, fontSize: 19, color: semantic.textStrong },
  wordVi: { fontFamily: font.sansSemiBold, color: semantic.textBrand },
  save: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: MIN_TOUCH, paddingHorizontal: space[3], borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.actionPrimary },
  saveOn: { backgroundColor: semantic.actionPrimary },
  saveText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand },
  saveTextOn: { color: semantic.onAction },
}));

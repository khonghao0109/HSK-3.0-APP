/**
 * Nhận diện chữ viết / OCR — mockup ocr.html, tabs Camera, Viết tay (M7.5a, Q419, Q466) and Hình ảnh. A still
 * photo (Q418: no recognition on the live frame) or a picked one is read on the phone by `hanzi-ocr`, then deleted; the
 * strokes drawn are read on the phone by the handwriting matcher, and also sent to Google, whose answer takes over when it
 * comes in time (Q564, M7.5d). Only
 * the character the learner taps, or the word tapped together from handwriting (Q562), goes to the dictionary, as a typed
 * search (B1, after Q417). No "Lưu": the mobile word book does not exist yet. Camera: https://docs.expo.dev/versions/v58.0.0/sdk/camera/ Picker: .../sdk/imagepicker/
 */
import { CameraView } from 'expo-camera';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PressScale } from '../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';

import { askConsentIfRequired } from '../auth/app-session';
import { ApiError, NetworkError } from '../auth/session';
import { useSession } from '../auth/session-context';
import { searchDictionary } from '../dictionary/dictionary-api';
import { openSearch, openWord } from '../learn/navigation';
import type { Point } from '../learn/strokes';
import { MEDIANS_SOURCE } from '../handwriting/medians-source';
import { recognizeOnline } from '../handwriting/google-recognize';
import { handwritingRecognizer } from '../handwriting/recognize';
import { OcrError, recognizeHanzi } from '../ocr/hanzi-ocr';
import { CAMERA_WHY, deleteOcrPhoto, HANDWRITING_PAUSE_MS, MAX_PHOTO_BYTES, OCR_TEXT, ocrChoices, ocrMessage, sweepOcrPhotos } from '../ocr/ocr-model';
import { useCameraAccess } from '../ocr/use-camera-access';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, hanText, MIN_TOUCH, radius, space, player } from '../theme/tokens';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { HandwritingPad } from '../ui/handwriting-pad';
import { Credit } from '../ui/writing-board';
import { BarButton, DictionaryBar } from '../ui/dictionary-bar';
import { Icon } from '../ui/icon';
import { STATE_TEXT } from '../ui/screen-state';
import { useAnnounce } from '../ui/use-announce';
import { SLOW_DOWN } from './dictionary';

const TABS = [
  { key: 'camera', label: 'Camera' },
  { key: 'handwriting', label: 'Viết tay' },
  { key: 'image', label: 'Hình ảnh' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** What runs now; the picker sheet itself needs no words. */
type Doing = 'picking' | 'reading' | 'looking';
const DOING_TEXT: Record<Doing, string> = { picking: '', reading: 'Đang nhận diện…', looking: 'Đang tra từ điển…' };

const TIPS = [
  'Đặt chữ vào giữa khung xanh, đủ sáng và không bị nghiêng.',
  'Viết tay: viết từng chữ một, đúng thứ tự nét nếu có thể.',
  'Chọn kết quả đúng nhất rồi tra từ điển.',
];

export default function OcrScreen() {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const session = useSession();
  const camera = useRef<CameraView>(null);
  // "Tra bằng chữ viết tay" of Tra từ opens here with ?tab=viet-tay (the mockup's hash).
  const { tab: asked } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(asked === 'viet-tay' ? 'handwriting' : 'camera');
  const { access, ask, explained } = useCameraAccess(tab === 'camera');
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const [drawing, setDrawing] = useState(false);
  const [flash, setFlash] = useState(false);
  const [doing, setDoing] = useState<Doing | null>(null);
  const [choices, setChoices] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  // Q562: the word written so far, one entry per character (a character may take two code units).
  const [word, setWord] = useState<string[]>([]);
  const [message, setMessage] = useState<string>(OCR_TEXT.idle);
  const [tips, setTips] = useState(false);
  // A Modal is native and stays over the screens opened from here: the dialogs show only while this screen is focused.
  const [focused, setFocused] = useState(false);
  // One photo or lookup at a time: `doing` is state, so it is seen a render late by a second tap.
  const working = useRef(false);
  const lookup = useRef<AbortController | null>(null);
  const busy = doing !== null;
  // Every job passes through its own words, so the same ending twice is still read out twice.
  const status = doing ? DOING_TEXT[doing] : message;
  // What the results read out: set with the phone's results, kept when Google's replace them (Q564, no second reading).
  const [found, setFound] = useState('');
  useAnnounce((doing ? status : message || found) || null);

  // Photos a killed run left behind go at once; the ones of this visit go when the screen is left, with any lookup.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      sweepOcrPhotos();
      return () => {
        setFocused(false);
        lookup.current?.abort();
        online.current?.abort();
        sweepOcrPhotos();
      };
    }, []),
  );

  /** Runs one job unless another is running. */
  const alone = (first: Doing, job: () => Promise<unknown>) => async () => {
    if (working.current) return;
    working.current = true;
    setDoing(first);
    try {
      await job();
    } finally {
      working.current = false;
      setDoing(null);
    }
  };

  /** `quiet`: Google's results in place of the phone's, without reading them out again. */
  const show = (found: string[], text: string, quiet = false) => {
    setChoices(found);
    setPicked(found[0] ?? null);
    setMessage(text);
    if (!quiet) setFound(found.length ? `Nhận được ${found.length} chữ: ${found.join(', ')}.` : '');
  };

  // The strokes are read once the writer pauses; a finger down puts it off and gives up Google's answer (Q564).
  const reading = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const online = useRef<AbortController | null>(null);
  const drawn = useRef<Point[][]>([]);
  const pad = useRef({ width: 0, height: 0 });
  useEffect(() => () => {
    clearTimeout(reading.current);
    online.current?.abort();
  }, []);
  const holdOff = () => {
    clearTimeout(reading.current);
    online.current?.abort();
  };
  const readLater = (next: Point[][]) => {
    holdOff();
    if (next.length === 0) return;
    reading.current = setTimeout(() => {
      const found = handwritingRecognizer().recognize(next);
      show(found, found.length ? '' : OCR_TEXT.unrecognized);
      const controller = new AbortController();
      online.current = controller;
      // Any failure keeps the phone's results, without a word (Q564).
      recognizeOnline(next, pad.current, controller.signal).then(
        (google) => !controller.signal.aborted && google.length > 0 && show(google, '', true),
        () => undefined,
      );
    }, HANDWRITING_PAUSE_MS);
  };
  const draw = (next: Point[][]) => {
    drawn.current = next;
    setStrokes(next);
    if (next.length === 0) show([], OCR_TEXT.idle);
    readLater(next);
  };
  const touching = (on: boolean) => {
    setDrawing(on);
    if (on) holdOff();
    else readLater(drawn.current);
  };

  /** Q562: a tap on a result while writing adds it to the word and frees the pad for the next character. */
  const add = (hanzi: string) => {
    const next = [...word, hanzi];
    setWord(next);
    draw([]);
    setMessage(`Đã thêm ${hanzi}. Từ: ${next.join('')}`);
  };
  const removeLast = () => {
    const next = word.slice(0, -1);
    setWord(next);
    setMessage(`Đã xoá ${word[word.length - 1]}.${next.length ? ` Từ: ${next.join('')}` : ''}`);
  };
  const clearWord = () => {
    setWord([]);
    setMessage('Đã xoá cả từ.');
  };

  /** Reads one photo, then deletes it whatever happens. */
  const read = async (uri: string, bytes?: number) => {
    try {
      if (bytes !== undefined && bytes > MAX_PHOTO_BYTES) return show([], OCR_TEXT.tooLarge);
      const found = ocrChoices(await recognizeHanzi(uri));
      show(found, found.length ? '' : OCR_TEXT.empty);
    } catch (error) {
      show([], ocrMessage(error instanceof OcrError ? error.code : 'OCR_FAILED'));
    } finally {
      deleteOcrPhoto(uri);
    }
  };

  const pick = alone('picking', async () => {
    const result = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, exif: false, quality: 1 }).catch(() => null);
    const asset = result && !result.canceled ? result.assets[0] : null;
    if (!asset) return;
    setDoing('reading');
    await read(asset.uri, asset.fileSize);
  });

  const shoot = alone('reading', async () => {
    const view = camera.current;
    if (!view) return;
    // The iOS Simulator has no camera, and expo-camera hands back a blank picture there. The lens list is iOS only.
    const lenses = Platform.OS === 'ios' ? await view.getAvailableLensesAsync().catch(() => []) : null;
    if (lenses?.length === 0) return show([], OCR_TEXT.noCamera);
    const photo = await view.takePictureAsync({ quality: 0.8 }).catch(() => null);
    if (photo) await read(photo.uri);
    else show([], ocrMessage('OCR_BAD_IMAGE'));
  });

  // The word belongs to the handwriting tab; without one, the character picked, as before Q562.
  const written = tab === 'handwriting' ? word.join('') : '';
  const wanted = written || picked;
  const lookUp = alone('looking', async () => {
    if (!wanted) return;
    // Or "Đã thêm …" is read out again once the lookup ends.
    setMessage('');
    const controller = new AbortController();
    lookup.current = controller;
    try {
      const rows = await searchDictionary(session, wanted, controller.signal);
      if (controller.signal.aborted) return;
      // Only that very word: a longer one holding it is another entry.
      const row = rows.find((item) => item.hanzi === wanted);
      if (row) openWord(row.id);
      else if (written) openSearch(written);
      else setMessage(OCR_TEXT.notFound);
    } catch (error) {
      if (controller.signal.aborted) return;
      askConsentIfRequired(error);
      setMessage(error instanceof NetworkError ? STATE_TEXT.offline : error instanceof ApiError && error.status === 429 ? SLOW_DOWN : STATE_TEXT.error);
    }
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* iOS swipe-back starts at the left edge and took a left-to-right stroke on the pad as "go back" (Simulator). */}
      <Stack.Screen options={{ gestureEnabled: tab !== 'handwriting' }} />
      <DictionaryBar
        title="Nhận diện chữ viết / OCR"
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        end={<BarButton icon="info" label="Hướng dẫn nhận diện" onPress={() => setTips(true)} />}
      />
      {/* RN 0.88: on iOS only "tabbar" carries UIAccessibilityTraitTabBar, read "tab, 1 of 2"; Android reads "tablist". */}
      <View style={styles.tabs} accessibilityRole={Platform.OS === 'ios' ? 'tabbar' : 'tablist'} accessibilityLabel="Cách nhập chữ">
        {TABS.map((item) => (
          <PressScale
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: tab === item.key }}
            onPress={() => setTab(item.key)}
            style={[styles.tab, tab === item.key && styles.tabOn]}
          >
            <Text style={[styles.tabText, tab === item.key && styles.tabTextOn]}>{item.label}</Text>
          </PressScale>
        ))}
      </View>
      {/* A stroke dragged the page along (iOS bounce), and a finger landing while it bounced back only stopped it: the
          next stroke was lost (Simulator, M7.5a Pha 5). The page holds still while a finger draws, as the writing board. */}
      <ScrollView testID="ocr-scroll" style={styles.body} contentContainerStyle={styles.main} scrollEnabled={!drawing}>
        {tab === 'camera' ? (
          access === 'granted' ? (
            <View style={styles.cam}>
              <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" flash={flash ? 'on' : 'off'} />
              {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
                <View key={corner} style={[styles.corner, styles[corner]]} />
              ))}
              <View style={styles.side}>
                <SideButton icon="zap-fill" text={flash ? 'Bật' : 'Tắt'} label={`Đèn flash: ${flash ? 'bật' : 'tắt'}`} onPress={() => setFlash((on) => !on)} />
                <SideButton icon="image" text="Thư viện" label="Thư viện" disabled={busy} onPress={() => void pick()} />
              </View>
              <PressScale
                accessibilityRole="button"
                accessibilityLabel="Chụp ảnh"
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => void shoot()}
                style={[styles.shoot, busy && styles.shootBusy]}
              >
                <Icon name="camera" size={22} color={semantic.onAction} />
                <Text style={styles.shootText}>Chụp ảnh</Text>
              </PressScale>
            </View>
          ) : access === 'checking' ? null : (
            <View style={styles.box}>
              <Icon name="camera" size={32} color={color.jade700} />
              <Text style={styles.boxText}>Cần quyền camera để chụp chữ Hán. Bạn vẫn chọn được ảnh có sẵn ở thẻ Hình ảnh.</Text>
              <Button label="Cho phép camera" size="md" onPress={() => void ask()} />
            </View>
          )
        ) : tab === 'handwriting' ? (
          <View style={styles.draw}>
            <WordRow word={word.join('')} onRemoveLast={removeLast} onClear={clearWord} />
            <View testID="handwriting-frame" onLayout={({ nativeEvent }) => (pad.current = nativeEvent.layout)}>
              <HandwritingPad strokes={strokes} onStroke={(stroke) => draw([...strokes, stroke])} onDrawing={touching} />
            </View>
            <View style={styles.drawTools}>
              <Button label="Hoàn tác" size="md" variant="outline" leading={<Icon name="rotate-ccw" size={18} color={semantic.textStrong} />} disabled={strokes.length === 0} style={styles.action} onPress={() => draw(strokes.slice(0, -1))} />
              <Button
                label="Xoá"
                accessibilityLabel="Xoá nét đã viết"
                size="md"
                variant="outline"
                leading={<Icon name="trash" size={18} color={semantic.textStrong} />}
                disabled={strokes.length === 0}
                style={styles.action}
                onPress={() => draw([])}
              />
            </View>
            <Text style={styles.small}>Nét viết được gửi tới Google để nhận diện; khi không có mạng, app nhận diện ngay trên máy.</Text>
            {/* Q466: for whoever cannot draw. */}
            <PressScale accessibilityRole="link" accessibilityLabel="Không vẽ được? Gõ chữ để tra." onPress={() => router.navigate('/dictionary')} style={styles.typeInstead}>
              <Text style={styles.typeInsteadText}>Không vẽ được? Gõ chữ để tra.</Text>
            </PressScale>
            <Credit source={MEDIANS_SOURCE} />
          </View>
        ) : (
          <View style={styles.box}>
            <Icon name="upload-cloud" size={32} color={color.jade700} />
            <Text style={styles.boxText}>Chọn ảnh có chữ Hán rõ nét</Text>
            <Text style={styles.small}>JPG, PNG · tối đa 10 MB</Text>
            <Button label="Chọn ảnh" size="md" disabled={busy} onPress={() => void pick()} />
          </View>
        )}

        <View style={styles.sheet}>
          <Text accessibilityRole="header" style={styles.sheetTitle}>
            Kết quả nhận diện
          </Text>
          {choices.length ? (
            <View style={styles.results} accessibilityRole="radiogroup" accessibilityLabel="Chọn chữ đúng">
              {choices.map((hanzi) => (
                <PressScale
                  key={hanzi}
                  accessibilityRole="radio"
                  accessibilityLabel={`Chữ ${hanzi}`}
                  accessibilityState={{ checked: picked === hanzi }}
                  accessibilityHint={tab === 'handwriting' ? 'Thêm chữ này vào từ' : undefined}
                  onPress={() => (tab === 'handwriting' ? add(hanzi) : setPicked(hanzi))}
                  style={[styles.res, picked === hanzi && styles.resOn]}
                >
                  <Text style={styles.resHan}>{hanzi}</Text>
                </PressScale>
              ))}
            </View>
          ) : null}
          {status ? (
            <Text style={styles.note}>
              {status}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Button label="Xoá" size="md" variant="outline" disabled={busy} style={styles.action} onPress={() => draw([])} />
            <Button label="Tra cứu từ điển" size="md" disabled={!wanted || busy} style={styles.action} onPress={() => void lookUp()} />
          </View>
        </View>
      </ScrollView>

      {/* Q412 for the camera: Android's own dialog has the app's name only. */}
      <Dialog open={focused && access === 'why'} testID="camera-why-dialog" title="Cho phép dùng camera" onClose={() => explained(false)}>
        <Text style={styles.dialogText}>{CAMERA_WHY}</Text>
        <View style={styles.dialogButtons}>
          <Button label="Để sau" size="md" variant="outline" onPress={() => explained(false)} />
          <Button label="Tiếp tục" size="md" onPress={() => explained(true)} />
        </View>
      </Dialog>
      <Dialog open={focused && access === 'blocked' && tab === 'camera'} testID="camera-blocked-dialog" title="Chưa có quyền dùng camera" onClose={() => setTab('image')}>
        <Text style={styles.dialogText}>Bật quyền camera cho Hán Lộ trong Cài đặt để chụp chữ Hán. Bạn vẫn chọn được ảnh có sẵn.</Text>
        <View style={styles.dialogButtons}>
          <Button label="Chọn ảnh" size="md" variant="outline" onPress={() => setTab('image')} />
          <Button label="Mở Cài đặt" size="md" onPress={() => void Linking.openSettings()} />
        </View>
      </Dialog>
      <Dialog open={focused && tips} testID="ocr-tips-dialog" title="Mẹo nhận diện chính xác" onClose={() => setTips(false)}>
        {TIPS.map((tip) => (
          <View key={tip} style={styles.tip}>
            <Text style={styles.dialogText} importantForAccessibility="no" accessibilityElementsHidden>
              •
            </Text>
            <Text style={[styles.dialogText, styles.tipText]}>{tip}</Text>
          </View>
        ))}
        <View style={styles.dialogButtons}>
          <Button label="Đã hiểu" size="md" onPress={() => setTips(false)} />
        </View>
      </Dialog>
    </SafeAreaView>
  );
}

/** Q562: the word written so far, over the pad. */
function WordRow({ word, onRemoveLast, onClear }: { word: string; onRemoveLast: () => void; onClear: () => void }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const empty = word === '';
  return (
    <View style={styles.word}>
      <Text testID="word-text" accessibilityLabel={empty ? undefined : `Từ: ${word}`} style={empty ? styles.wordHint : styles.wordText}>
        {empty ? 'Chạm chữ đúng để thêm vào từ' : word}
      </Text>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel="Xoá chữ cuối"
        accessibilityState={{ disabled: empty }}
        disabled={empty}
        onPress={onRemoveLast}
        style={[styles.wordButton, empty && styles.wordButtonOff]}
      >
        <Icon name="backspace" size={22} color={semantic.textStrong} />
      </PressScale>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel="Xoá cả từ"
        accessibilityState={{ disabled: empty }}
        disabled={empty}
        onPress={onClear}
        style={[styles.wordButton, empty && styles.wordButtonOff]}
      >
        <Text style={styles.wordClear}>Xoá</Text>
      </PressScale>
    </View>
  );
}

type SideProps = { icon: 'zap-fill' | 'image'; text: string; label: string; disabled?: boolean; onPress: () => void };

/** The mockup's labels carry the state ("Đèn flash: bật"), so no selected state is added on top. */
function SideButton({ icon, text, label, disabled, onPress }: SideProps) {
  const styles = useStyles();
  const { color } = useTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.sideButton}
    >
      <Icon name={icon} size={20} color={color.paper} />
      <Text style={styles.sideText}>{text}</Text>
    </PressScale>
  );
}

const CORNER = 28;
const useStyles = makeStyles(({ color, semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  tabs: { flexDirection: 'row', gap: space[2], paddingHorizontal: space[4], paddingVertical: space[3], backgroundColor: semantic.surfaceCanvas },
  tab: { flex: 1, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  tabOn: { backgroundColor: semantic.actionPrimary, borderColor: semantic.actionPrimary },
  tabText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  tabTextOn: { color: semantic.onAction },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { gap: space[4], padding: space[4], paddingBottom: space[8] },
  cam: { height: 320, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: player.camera },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: color.jade600 },
  tl: { top: 40, left: 40, borderTopWidth: 4, borderLeftWidth: 4 },
  tr: { top: 40, right: 72, borderTopWidth: 4, borderRightWidth: 4 },
  bl: { bottom: 88, left: 40, borderBottomWidth: 4, borderLeftWidth: 4 },
  br: { bottom: 88, right: 72, borderBottomWidth: 4, borderRightWidth: 4 },
  side: { position: 'absolute', top: space[3], right: space[3], gap: space[2] },
  sideButton: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', gap: 2, padding: space[1], borderRadius: radius.md, backgroundColor: color.scrimStrong },
  sideText: { fontFamily: font.sans, fontSize: fontSize.xs, color: color.paper },
  shoot: { position: 'absolute', bottom: space[4], alignSelf: 'center', minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[5], borderRadius: radius.pill, backgroundColor: semantic.actionPrimary },
  shootBusy: { opacity: 0.6 },
  shootText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.onAction },
  box: { alignItems: 'center', gap: space[3], padding: space[6], borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: semantic.borderStrong, backgroundColor: semantic.surfaceCard },
  boxText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, lineHeight: 22, textAlign: 'center', color: semantic.textStrong },
  small: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  sheet: { gap: space[3], padding: space[4], borderRadius: radius.lg, backgroundColor: semantic.surfaceCard, borderWidth: 1, borderColor: semantic.borderDefault },
  sheetTitle: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  results: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  res: { minWidth: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1.5, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCanvas },
  resOn: { borderColor: color.jade700, backgroundColor: color.jade50 },
  resHan: { ...hanText, fontSize: 30, color: semantic.textStrong },
  note: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textMuted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  action: { flexGrow: 1 },
  draw: { gap: space[3] },
  word: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingLeft: space[4], paddingRight: space[1], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  wordText: { ...hanText, flex: 1, fontSize: 30, color: semantic.textStrong },
  wordHint: { flex: 1, fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted },
  wordButton: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2] },
  wordButtonOff: { opacity: 0.5 },
  wordClear: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  drawTools: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  typeInstead: { minHeight: MIN_TOUCH, justifyContent: 'center', alignSelf: 'flex-start' },
  typeInsteadText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textBrand, textDecorationLine: 'underline' },
  dialogText: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  tip: { flexDirection: 'row', gap: space[2] },
  tipText: { flex: 1 },
  dialogButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[2], marginTop: space[2] },
}));

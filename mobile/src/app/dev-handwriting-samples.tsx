/**
 * Collects real handwriting for the stroke matcher (Q512): development variant only, the release sends the learner home
 * (dev-handwriting-samples test). Opened as `<scheme>://dev-handwriting-samples`. The person writes 150 characters in
 * turn; each is saved on the phone, and leaves it only as a file or text the PO takes out. Nothing is sent anywhere.
 */
import * as Clipboard from 'expo-clipboard';
import { Directory } from 'expo-file-system';
import { Redirect, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isDevelopmentVariant } from '../config';
import { SAMPLE_CHARACTERS } from '../handwriting/sample-characters';
import { type DrawnStroke, type HandwritingSample, makeSample, type SampleMode, WRITER } from '../handwriting/sample-format';
import { allSamples, loadSamples, saveSample } from '../handwriting/sample-store';
import { makeStyles } from '../theme/theme';
import { font, fontSize, hanText, LEARNER_MAX_WIDTH, MIN_TOUCH, radius, space } from '../theme/tokens';
import { ErrorAlert } from '../ui/alert';
import { AppBar } from '../ui/app-bar';
import { Button } from '../ui/button';
import { HandwritingPad } from '../ui/handwriting-pad';
import { ProgressBar } from '../ui/progress';
import { TextField } from '../ui/text-field';
import { useAnnounce } from '../ui/use-announce';

const MODES: Record<SampleMode, { label: string; hint: string }> = {
  normal: { label: 'Viết bình thường', hint: 'Viết như bạn vẫn viết hằng ngày.' },
  'wrong-order': { label: 'Cố ý sai thứ tự nét', hint: 'Viết đúng chữ nhưng cố ý đổi thứ tự các nét.' },
};
const TOTAL = SAMPLE_CHARACTERS.length;
type Session = { writer: string; mode: SampleMode; saved: ReadonlySet<string>; index: number };

/** The place of the first character after `from` that is not saved yet, or -1. */
const nextIndex = (saved: ReadonlySet<string>, from: number) => SAMPLE_CHARACTERS.findIndex(({ hanzi }, i) => i > from && !saved.has(hanzi));

function readAll(): HandwritingSample[] | null {
  try {
    return allSamples();
  } catch {
    return null;
  }
}

function Collector() {
  const styles = useStyles();
  const [writer, setWriter] = useState('');
  const [mode, setMode] = useState<SampleMode>('normal');
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useAnnounce(notice);
  const [error, setError] = useState<string | null>(null);

  const begin = () => {
    const code = writer.trim().toUpperCase();
    setNotice(null);
    if (!WRITER.test(code)) return setError('Mã gồm một chữ cái và số, ví dụ P1. Không nhập tên.');
    try {
      const saved = new Set(loadSamples(code, mode).map(({ hanzi }) => hanzi));
      const index = nextIndex(saved, -1);
      setError(null);
      if (index < 0) return setNotice(`${code} đã viết đủ ${TOTAL} chữ ở chế độ này.`);
      setSession({ writer: code, mode, saved, index });
    } catch {
      setError(`Không đọc được tệp mẫu của ${code}. Tệp được giữ nguyên trên máy.`);
    }
  };
  const goOn = (current: Session, saved: ReadonlySet<string>) => {
    const index = nextIndex(saved, current.index);
    if (index >= 0) return setSession({ ...current, saved, index });
    const skipped = TOTAL - saved.size;
    setNotice(skipped > 0 ? `Đã tới cuối danh sách. Còn ${skipped} chữ bỏ qua: bấm Bắt đầu viết để viết tiếp.` : `Đã viết đủ ${TOTAL} chữ. Cảm ơn bạn!`);
    setSession(null);
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* As ocr.tsx: the iOS swipe-back would take a stroke that starts at the left edge for "go back". */}
      <Stack.Screen options={{ gestureEnabled: session === null }} />
      <AppBar title="Thu mẫu chữ viết tay" backLabel="Quay lại" fallback="/" />
      {session ? (
        <Writing key={session.index} session={session} onNext={(saved) => goOn(session, saved)} onStop={() => setSession(null)} />
      ) : (
        <ScrollView style={styles.body} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TextField label="Mã người viết" icon="user" placeholder="P1" value={writer} onChangeText={setWriter} autoCapitalize="characters" maxLength={4} />
          <View style={styles.modes} accessibilityRole="radiogroup" accessibilityLabel="Cách viết">
            {(Object.keys(MODES) as SampleMode[]).map((key) => (
              <Pressable
                key={key}
                accessibilityRole="radio"
                accessibilityLabel={MODES[key].label}
                accessibilityState={{ checked: key === mode }}
                onPress={() => setMode(key)}
                style={[styles.mode, key === mode && styles.modeOn]}
              >
                <Text style={styles.modeLabel}>{MODES[key].label}</Text>
                <Text style={styles.small}>{MODES[key].hint}</Text>
              </Pressable>
            ))}
          </View>
          <ErrorAlert message={error} />
          <Button label="Bắt đầu viết" onPress={begin} />
          {notice ? (
            <Text style={styles.notice}>
              {notice}
            </Text>
          ) : null}
          <Saved />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

/** One character; mounted again for the next, so it starts with an empty pad. */
function Writing({ session, onNext, onStop }: { session: Session; onNext: (saved: ReadonlySet<string>) => void; onStop: () => void }) {
  const styles = useStyles();
  const { writer, mode, saved, index } = session;
  const { hanzi, pinyin } = SAMPLE_CHARACTERS[index];
  const [strokes, setStrokes] = useState<DrawnStroke[]>([]);
  const [pad, setPad] = useState({ width: 0, height: 0 });
  const [drawing, setDrawing] = useState(false);
  const [failed, setFailed] = useState(false);
  // Android takes a stroke from the edge of the screen for its back swipe (seen on the emulator): "Dừng" is the way out.
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => back.remove();
  }, []);

  const save = () => {
    try {
      saveSample(makeSample({ hanzi, writer, mode, platform: Platform.OS === 'ios' ? 'ios' : 'android', pad, strokes }));
    } catch {
      return setFailed(true);
    }
    onNext(new Set([...saved, hanzi]));
  };

  return (
    <ScrollView style={styles.body} contentContainerStyle={styles.content} scrollEnabled={!drawing}>
      {/* Always in sight: a phone passed on without "Dừng" would go on under the code of the person before. */}
      <Text style={styles.modeLabel}>{`${writer} · ${MODES[mode].label}`}</Text>
      <View style={styles.progress}>
        <View style={styles.bar}>
          <ProgressBar label="Số chữ đã viết" value={saved.size} max={TOTAL} text={`${saved.size} trên ${TOTAL} chữ`} />
        </View>
        <Text style={styles.small}>{`${saved.size}/${TOTAL}`}</Text>
      </View>
      <View style={styles.target}>
        <Text style={styles.hanzi}>{hanzi}</Text>
        <View style={styles.about}>
          <Text style={styles.pinyin}>{pinyin}</Text>
          <Text style={styles.small}>{MODES[mode].hint}</Text>
        </View>
      </View>
      <View testID="sample-pad" style={styles.pad} onLayout={({ nativeEvent: { layout } }) => setPad({ width: layout.width, height: layout.height })}>
        <HandwritingPad strokes={strokes.map(({ points }) => points)} onStroke={(points, times) => setStrokes((all) => [...all, { points, times }])} onDrawing={setDrawing} />
      </View>
      <View style={styles.tools}>
        <Button label="Hoàn tác" size="md" variant="outline" style={styles.tool} disabled={strokes.length === 0} onPress={() => setStrokes(strokes.slice(0, -1))} />
        <Button label="Xóa" accessibilityLabel="Xóa nét đã viết" size="md" variant="outline" style={styles.tool} disabled={strokes.length === 0} onPress={() => setStrokes([])} />
      </View>
      <ErrorAlert message={failed ? 'Chưa lưu được mẫu. Hãy thử lại.' : null} />
      <Button label="Lưu và chữ tiếp" disabled={strokes.length === 0} onPress={save} />
      <View style={styles.tools}>
        <Button label="Bỏ qua" size="md" variant="outline" style={styles.tool} onPress={() => onNext(saved)} />
        <Button label="Dừng" size="md" variant="outline" style={styles.tool} onPress={onStop} />
      </View>
    </ScrollView>
  );
}

/** What is on the phone, and the ways to take it out. */
function Saved() {
  const styles = useStyles();
  const [samples] = useState(readAll);
  const [done, setDone] = useState<string | null>(null);
  useAnnounce(done);
  const [error, setError] = useState<string | null>(samples ? null : 'Không đọc được các mẫu đã lưu. Tệp được giữ nguyên trên máy.');
  if (samples?.length === 0) return null;

  const counts = new Map<string, number>();
  for (const { writer, mode } of samples ?? []) {
    const key = `${writer} · ${MODES[mode].label}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const takeOut = async (work: () => Promise<string>, failure: string) => {
    setDone(null);
    setError(null);
    try {
      setDone(await work());
    } catch {
      setError(failure);
    }
  };
  const json = JSON.stringify(samples);
  const exportFile = async () => {
    const folder = await Directory.pickDirectoryAsync();
    const name = `handwriting-samples-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15).replace('T', '-')}.json`;
    const file = folder.createFile(name, 'application/json');
    file.writeSync(json);
    if (file.textSync() !== json) throw new Error('the file is not whole');
    return `Đã xuất ${samples?.length} mẫu ra tệp ${name}.`;
  };
  const copy = async () => {
    await Clipboard.setStringAsync(json);
    return `Đã sao chép ${samples?.length} mẫu.`;
  };

  return (
    <View style={styles.saved}>
      <Text accessibilityRole="header" style={styles.modeLabel}>
        Mẫu đã lưu trên máy
      </Text>
      {[...counts].map(([key, count]) => (
        <Text key={key} style={styles.small}>{`${key}: ${count}/${TOTAL}`}</Text>
      ))}
      {Platform.OS === 'ios' ? <Text style={styles.small}>Tệp mẫu: Documents/handwriting-samples/</Text> : null}
      {samples ? (
        <View style={styles.tools}>
          {Platform.OS === 'android' ? <Button label="Xuất tệp" size="md" variant="outline" style={styles.tool} onPress={() => void takeOut(exportFile, 'Chưa xuất được tệp. Mẫu vẫn còn trên máy.')} /> : null}
          <Button label="Sao chép JSON" size="md" variant="outline" style={styles.tool} onPress={() => void takeOut(copy, 'Chưa sao chép được. Mẫu vẫn còn trên máy.')} />
        </View>
      ) : null}
      {done ? (
        <Text style={styles.notice}>
          {done}
        </Text>
      ) : null}
      <ErrorAlert message={error} />
    </View>
  );
}

export default function DevHandwritingSamples() {
  if (!isDevelopmentVariant()) return <Redirect href="/" />;
  return <Collector />;
}

const useStyles = makeStyles(({ semantic, color }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { width: '100%', maxWidth: LEARNER_MAX_WIDTH, alignSelf: 'center', gap: space[4], padding: space[4], paddingBottom: space[10] },
  modes: { gap: space[2] },
  mode: { minHeight: MIN_TOUCH, gap: space[1], padding: space[3], borderRadius: radius.md, borderWidth: 1.5, borderColor: semantic.borderStrong, backgroundColor: semantic.surfaceCard },
  modeOn: { borderColor: color.jade600, backgroundColor: color.jade50 },
  modeLabel: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  small: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted },
  notice: { fontFamily: font.sans, fontSize: fontSize.base, color: semantic.textStrong },
  progress: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  bar: { flex: 1 },
  target: { flexDirection: 'row', alignItems: 'center', gap: space[4] },
  hanzi: { ...hanText, fontSize: 88, lineHeight: 104, color: semantic.textStrong },
  about: { flex: 1, gap: space[1] },
  pinyin: { fontFamily: font.sansSemiBold, fontSize: fontSize.xl, color: color.jade800 },
  // In from the edge of the screen, where the phone's own swipes begin.
  pad: { marginHorizontal: space[4] },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  tool: { flex: 1 },
  saved: { gap: space[2], paddingTop: space[4], borderTopWidth: 1, borderTopColor: semantic.borderStrong },
}));

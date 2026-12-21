/**
 * Measures the OCR module on a device (M7.5b Pha A, A4): development variant only, the release sends the learner home
 * (test in dev-ocr-bench). Opened as `hanlo://dev-ocr?src=http://127.0.0.1:<port>`: it downloads the samples listed by
 * that loopback server into the app cache, reads each one, deletes it, and posts the text and time of each back.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isDevelopmentVariant } from '../config';
import { recognizeHanzi } from '../ocr/hanzi-ocr';
import { makeStyles } from '../theme/theme';
import { font, fontSize, space } from '../theme/tokens';

// Android reaches the Mac through `adb reverse`, so 127.0.0.1 there too.
const LOOPBACK = new Set(['127.0.0.1', 'localhost']);
const SAMPLE = /^[\w-]+\.(png|jpg)$/;

function loopback(src: string | undefined): string | null {
  try {
    const url = new URL(src ?? '');
    return url.protocol === 'http:' && LOOPBACK.has(url.hostname) ? url.origin : null;
  } catch {
    return null;
  }
}

type Measured = { name: string; ms: number; text?: string; error?: string };

async function measure(origin: string, onProgress: (done: number, total: number) => void): Promise<number> {
  const names = ((await (await fetch(`${origin}/list.json`)).json()) as string[]).filter((name) => SAMPLE.test(name));
  const results: Measured[] = [];
  for (const name of names) {
    const file = new File(Paths.cache, `ocr-bench-${name}`);
    const started = Date.now();
    try {
      if (file.exists) file.delete();
      await File.downloadFileAsync(`${origin}/${name}`, file);
      const read = await recognizeHanzi(file.uri);
      results.push({ name, ms: Date.now() - started, text: read.text });
    } catch (error) {
      results.push({ name, ms: Date.now() - started, error: (error as { code?: string }).code ?? 'OCR_FAILED' });
    } finally {
      // The sample never stays in the cache, read or not.
      if (file.exists) file.delete();
    }
    onProgress(results.length, names.length);
  }
  await fetch(`${origin}/results`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ platform: Platform.OS, results }) });
  return results.length;
}

function Bench() {
  const styles = useStyles();
  const { src } = useLocalSearchParams<{ src?: string }>();
  const origin = loopback(src);
  const [status, setStatus] = useState('Đang đo…');
  useEffect(() => {
    if (!origin) return;
    let live = true;
    measure(origin, (done, total) => live && setStatus(`${done}/${total}`)).then(
      (count) => live && setStatus(`Xong ${count} ảnh`),
      () => live && setStatus('Không đo được'),
    );
    return () => {
      live = false;
    };
  }, [origin]);
  return (
    <SafeAreaView style={styles.page}>
      <View style={styles.body}>
        <Text accessibilityRole="header" style={styles.title}>
          Đo nhận chữ (bản development)
        </Text>
        <Text testID="ocr-bench-status" style={styles.status}>
          {origin ? status : 'Thiếu nguồn ảnh mẫu'}
        </Text>
      </View>
    </SafeAreaView>
  );
}

export default function DevOcrBench() {
  if (!isDevelopmentVariant()) return <Redirect href="/" />;
  return <Bench />;
}

const useStyles = makeStyles(({ semantic }) => ({
  page: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { gap: space[3], padding: space[6] },
  title: { fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  status: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted },
}));

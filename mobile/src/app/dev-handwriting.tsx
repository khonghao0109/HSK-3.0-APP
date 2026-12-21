/**
 * Measures the handwriting matcher on a device (M7.5a Pha 5): development variant only, the release sends the learner
 * home (dev-handwriting-bench test). Opened as `<scheme>://dev-handwriting`: every tenth character of the pack, one
 * drawing each made from its own medians (seeded), read by the real matcher; the time of each read, p50 and p95, and
 * top-1/top-5 are shown. Nothing is sent anywhere.
 */
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { isDevelopmentVariant } from '../config';
import { MEDIANS_PACK } from '../handwriting/medians-pack';
import { unpackMedians } from '../handwriting/pack';
import { handwritingRecognizer } from '../handwriting/recognize';
import { seeded, synthesize } from '../handwriting/synthetic';
import { makeStyles } from '../theme/theme';
import { font, fontSize, space } from '../theme/tokens';

const percent = (n: number, of: number) => `${Math.round((1000 * n) / of) / 10}%`;
const ms = (value: number) => `${Math.round(value * 10) / 10}ms`;

function measure(): string {
  const started = Date.now();
  const recognizer = handwritingRecognizer();
  const build = Date.now() - started;
  const sample = unpackMedians(MEDIANS_PACK).filter((_, i) => i % 10 === 0);
  const random = seeded(20261211);
  const times: number[] = [];
  let top1 = 0;
  let top5 = 0;
  for (const character of sample) {
    // The pack is in screen direction; the drawing maker wants the stroke box (y up).
    const medians = character.strokes.map((stroke) => stroke.map(([x, y]): [number, number] => [x, 1024 - y]));
    const drawing = synthesize(medians, 'clean', random);
    const at = performance.now();
    const offered = recognizer.recognize(drawing);
    times.push(performance.now() - at);
    if (offered[0] === character.hanzi) top1++;
    if (offered.includes(character.hanzi)) top5++;
  }
  times.sort((a, b) => a - b);
  const p = (q: number) => times[Math.min(times.length - 1, Math.floor(times.length * q))] ?? 0;
  return `n=${sample.length} build=${build}ms p50=${ms(p(0.5))} p95=${ms(p(0.95))} top1=${percent(top1, sample.length)} top5=${percent(top5, sample.length)}`;
}

function Bench() {
  const styles = useStyles();
  const [result, setResult] = useState('Đang đo…');
  useEffect(() => {
    // After the first frame, so the screen shows before the work starts.
    const timer = setTimeout(() => setResult(measure()), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <SafeAreaView style={styles.safe}>
      <Text testID="dev-handwriting-result" style={styles.text} selectable>
        {result}
      </Text>
    </SafeAreaView>
  );
}

export default function DevHandwritingBench() {
  if (!isDevelopmentVariant()) return <Redirect href="/" />;
  return <Bench />;
}

const useStyles = makeStyles(({ semantic }) => ({
  safe: { flex: 1, padding: space[4], backgroundColor: semantic.surfaceCanvas },
  text: { fontFamily: font.sans, fontSize: fontSize.base, color: semantic.textStrong },
}));

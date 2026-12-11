/**
 * Luyện viết Hán tự (M7.5a, Q465): mockup hanzi-writing.html without stroke names (the stroke data has no stroke
 * types; Make Me a Hanzi's dictionary.txt is LGPL and not used). One character of the word at a time, stroke by stroke
 * on a 米 grid: done, now and next painted, "Nét trước", "Nét tiếp", "Viết lại từ đầu", the list of strokes in step.
 * Opened from "Xem cách viết Hán tự" of the word page with ?hanzi=<word>.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Path } from 'react-native-svg';

import { askConsentIfRequired } from '../auth/app-session';
import { useSession } from '../auth/session-context';
import { NO_STROKES, readWordStrokes, STROKES_FAILED, type WordStrokes } from '../learn/stroke-data';
import { GLYPH_TRANSFORM } from '../learn/strokes';
import { color, font, fontSize, hanText, MIN_TOUCH, radius, semantic, space } from '../theme/tokens';
import { Button } from '../ui/button';
import { BarButton, DictionaryBar } from '../ui/dictionary-bar';
import { Icon } from '../ui/icon';
import { StateBlock } from '../ui/screen-state';
import { useToast } from '../ui/toast';
import { useAnnounce } from '../ui/use-announce';
import { Credit } from '../ui/writing-board';

type Load = { status: 'loading' } | { status: 'ready'; data: WordStrokes } | { status: 'none' } | { status: 'failed' };
type State = 'done' | 'now' | 'next';
const STATE_WORD: Record<State, string> = { done: 'Đã viết', now: 'Đang viết', next: 'Chưa viết' };
const FILL: Record<State, string> = { done: semantic.textStrong, now: color.jade700, next: semantic.borderStrong };

export default function HanziWritingScreen() {
  const session = useSession();
  const { hanzi = '' } = useLocalSearchParams<{ hanzi?: string }>();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [index, setIndex] = useState(0);
  const [current, setCurrent] = useState(1);
  const { show, toast } = useToast({ tabbed: false });

  const read = useCallback(
    () =>
      readWordStrokes(session, hanzi)
        .then((data) => setLoad(data ? { status: 'ready', data } : { status: 'none' }))
        .catch((error: unknown) => {
          askConsentIfRequired(error);
          setLoad({ status: 'failed' });
        }),
    [session, hanzi],
  );
  useEffect(() => {
    void read();
  }, [read]);

  const characters = load.status === 'ready' ? load.data.characters : [];
  const character = characters[index];
  const total = character?.strokes.length ?? 0;
  const now = `Nét ${current}/${total}`;
  useAnnounce(character ? now : null);
  const stateOf = (n: number): State => (n < current ? 'done' : n === current ? 'now' : 'next');
  const pick = (i: number) => {
    setIndex(i);
    setCurrent(1);
  };

  // Back, "Xong" and the bar's check leave the same way: back, or to Tra từ when nothing is behind (TL review N3).
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/dictionary'));

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar style="light" />
      <DictionaryBar
        title="Luyện viết Hán tự"
        onBack={leave}
        end={<BarButton icon="check" label="Xong, quay lại chi tiết từ" onPress={leave} />}
      />
      <ScrollView style={styles.body} contentContainerStyle={styles.main}>
        {load.status === 'loading' ? (
          <Text accessibilityLiveRegion="polite" style={styles.note}>
            Đang tải nét chữ…
          </Text>
        ) : !character ? (
          <StateBlock icon="pen-line" tone={load.status === 'failed' ? 'danger' : 'jade'} text={load.status === 'failed' ? STROKES_FAILED : NO_STROKES}>
            <Button
              label="Thử lại"
              size="md"
              variant="outline"
              onPress={() => {
                setLoad({ status: 'loading' });
                void read();
              }}
            />
          </StateBlock>
        ) : (
          <>
            {characters.length > 1 ? (
              <View style={styles.chips} accessibilityLabel="Chọn chữ trong bài để luyện viết">
                {characters.map((c, i) => (
                  <Pressable
                    key={`${c.hanzi}-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={c.hanzi}
                    accessibilityState={{ selected: i === index }}
                    onPress={() => pick(i)}
                    style={[styles.chip, i === index && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, i === index && styles.chipTextOn]}>{c.hanzi}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Text accessibilityRole="header" style={styles.h2}>
              Viết chữ {character.hanzi} theo thứ tự nét
            </Text>
            {/* The width is capped one level up: aspectRatio beside a max-width left the box 300 wide and ~414 high (emulator). */}
            <View style={styles.boardFrame}>
              <View testID="practice-board" style={styles.board} accessible accessibilityRole="image" accessibilityLabel={`Ô lưới mễ và chữ ${character.hanzi}, đang ở nét ${current} trên ${total}`}>
                <Svg viewBox="0 0 1024 1024" width="100%" height="100%">
                  <Path d="M512 8V1016M8 512H1016" stroke={GRID_SOLID} strokeWidth={4} fill="none" />
                  <Path d="M8 8 1016 1016M1016 8 8 1016" stroke={GRID} strokeWidth={4} strokeDasharray="20 20" fill="none" />
                  <G transform={GLYPH_TRANSFORM}>
                    {character.strokes.map((d, i) => {
                      const state = stateOf(i + 1);
                      return <Path key={i} testID={`practice-stroke-${state}`} d={d} fill={FILL[state]} />;
                    })}
                  </G>
                </Svg>
              </View>
            </View>
            <Text accessibilityLiveRegion="polite" style={styles.now}>
              {now}
            </Text>
            <View style={styles.actions}>
              <Button label="Nét trước" size="md" variant="outline" style={styles.action} leading={<Icon name="chevron-left" size={18} color={semantic.textStrong} />} onPress={() => setCurrent((n) => Math.max(1, n - 1))} />
              <Button
                label="Nét tiếp"
                size="md"
                style={styles.action}
                onPress={() => (current < total ? setCurrent(current + 1) : show(`Đã hết ${total} nét của chữ này.`))}
              />
            </View>
            <Button
              label="Viết lại từ đầu"
              size="md"
              variant="outline"
              leading={<Icon name="rotate-ccw" size={18} color={semantic.textStrong} />}
              onPress={() => {
                setCurrent(1);
                show('Đã xoá nét, viết lại từ đầu.');
              }}
            />
            <Text accessibilityRole="header" style={styles.h2}>
              Thứ tự {total} nét
            </Text>
            <View style={styles.list}>
              {character.strokes.map((_, i) => {
                const state = stateOf(i + 1);
                return (
                  <View key={i} style={[styles.item, state === 'done' && styles.itemDone, state === 'now' && styles.itemNow]} accessible accessibilityLabel={`Nét ${i + 1}: ${STATE_WORD[state]}`}>
                    <View style={[styles.no, state !== 'next' && styles.noOn]}>
                      <Text style={[styles.noText, state !== 'next' && styles.noTextOn]}>{i + 1}</Text>
                    </View>
                    <Text style={[styles.itemText, state === 'now' && styles.itemTextNow]}>Nét {i + 1}</Text>
                    <Text style={styles.state}>{STATE_WORD[state]}</Text>
                  </View>
                );
              })}
            </View>
            {load.status === 'ready' ? load.data.sources.map((source) => <Credit key={source.code} source={source} />) : null}
            <Button label="Xong" size="md" onPress={leave} />
          </>
        )}
      </ScrollView>
      {toast}
    </SafeAreaView>
  );
}

const GRID_SOLID = '#e7c3be'; // the mockup's 米 grid (ux-a.css .uxa-board__grid--solid)
const GRID = '#d9a8a2'; // --uxa-grid
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.navy900 },
  body: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  main: { gap: space[3], padding: space[4], paddingTop: space[3], paddingBottom: space[8] },
  note: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  chip: { minWidth: 52, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  chipOn: { backgroundColor: color.jade800, borderColor: color.jade800 },
  chipText: { ...hanText, fontSize: fontSize.lg, color: semantic.textStrong },
  chipTextOn: { color: '#ffffff' },
  h2: { fontFamily: font.sansBold, fontSize: fontSize.lg, lineHeight: 23, color: semantic.textStrong },
  boardFrame: { width: '100%', maxWidth: 300, alignSelf: 'center' },
  board: { width: '100%', aspectRatio: 1, padding: 6, borderWidth: 2, borderColor: semantic.borderStrong, borderRadius: radius.md, backgroundColor: semantic.surfaceCard },
  now: { fontFamily: font.sansBold, fontSize: fontSize.md, color: color.jade800, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  action: { flexGrow: 1, flexBasis: 140 },
  list: { gap: space[1] },
  item: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 40, paddingHorizontal: space[3], borderRadius: radius.sm },
  itemDone: { backgroundColor: color.jade50 },
  itemNow: { backgroundColor: color.jade100 },
  no: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: color.cream100 },
  noOn: { backgroundColor: color.jade800 },
  noText: { fontFamily: font.sansBold, fontSize: fontSize.xs, color: semantic.textMuted },
  noTextOn: { color: '#ffffff' },
  itemText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textBody },
  itemTextNow: { fontFamily: font.sansBold, color: color.jade800 },
  state: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
});

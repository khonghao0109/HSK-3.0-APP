/**
 * The writing board "Viết" (mockup vu-writing, web learner-lesson/writing-board): watch the strokes
 * in order or draw them one by one. Matched on the device: nothing is scored or sent. A word of
 * several characters moves to the next one by itself (Q-G5).
 */
import { useCallback, useEffect, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Linking,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import type { StrokeSource, WordStrokes } from '../learn/stroke-data';
import { GLYPH_TRANSFORM, matchStroke, medianLength, medianPath, type Point, toDataPoint } from '../learn/strokes';
import { color, font, fontSize, hanText, MIN_TOUCH, radius, semantic, space } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { useAnnounce } from './use-announce';

type Props = {
  hanzi: string;
  pinyin: string | null;
  data: WordStrokes;
  onClose: () => void;
};

const STROKE_MS = 500;
const NEXT_CHAR_MS = 700;
// Mockup --blue-600: the learner's ink must not look like the jade hint.
const INK = color.blue600;

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** null until the OS has answered, so that nothing moves before it is known. */
export function useReducedMotion() {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((value) => live && setReduced(value));
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

/** One stroke being written: a fat line along the median, revealed by its dash, clipped to the glyph. */
function PlayingStroke({ id, stroke, median, onDone }: { id: string; stroke: string; median: Point[]; onDone: () => void }) {
  const length = medianLength(median) + 160;
  const [offset] = useState(() => new Animated.Value(length));
  useEffect(() => {
    const animation = Animated.timing(offset, {
      toValue: 0,
      duration: STROKE_MS,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: false, // an SVG prop, not a view transform
    });
    animation.start();
    const timer = setTimeout(onDone, STROKE_MS);
    return () => {
      clearTimeout(timer);
      animation.stop();
    };
  }, [offset, onDone]);
  return (
    <>
      <Defs>
        <ClipPath id={id}>
          <Path d={stroke} />
        </ClipPath>
      </Defs>
      <G testID="anim-clip" clipPath={`url(#${id})`}>
        <AnimatedPath
          testID="anim"
          d={medianPath(median)}
          fill="none"
          stroke={semantic.textStrong}
          strokeWidth={160}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={[length, length]}
          strokeDashoffset={offset}
        />
      </G>
    </>
  );
}

/**
 * The drawing finger. One PanResponder for the life of the board (a new one would lose the gesture's
 * travel mid-stroke); `follow` hands it what the last render knows.
 */
function createPen(setInk: (ink: Point[] | null) => void) {
  let size = { width: 0, height: 0 };
  let writing = false;
  let release: (drawn: Point[]) => void = () => undefined;
  let start: Point = [0, 0];
  let drawn: Point[] = [];
  // Board points → the 1024 glyph box, y flipped.
  const toGlyph = (x: number, y: number) => toDataPoint((x / size.width) * 1024, (y / size.height) * 1024);
  const lift = () => {
    const stroke = drawn;
    drawn = [];
    setInk(null);
    return stroke;
  };
  const { panHandlers } = PanResponder.create({
    onStartShouldSetPanResponder: () => writing,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: ({ nativeEvent }) => {
      if (!size.width) return;
      start = [nativeEvent.locationX, nativeEvent.locationY];
      drawn = [toGlyph(...start)];
      setInk(drawn);
    },
    // Start plus travel: locationX during a move is not reliable once the finger leaves the view.
    onPanResponderMove: (_event, { dx, dy }) => {
      if (!drawn.length) return;
      drawn = [...drawn, toGlyph(start[0] + dx, start[1] + dy)];
      setInk(drawn);
    },
    onPanResponderTerminate: lift,
    onPanResponderRelease: () => {
      const stroke = lift();
      if (stroke.length) release(stroke);
    },
  });
  return {
    panHandlers,
    layout: (next: { width: number; height: number }) => {
      size = next;
    },
    follow: (nextWriting: boolean, nextRelease: (drawn: Point[]) => void) => {
      writing = nextWriting;
      release = nextRelease;
    },
  };
}

export function WritingBoard({ hanzi, pinyin, data, onClose }: Props) {
  const { characters } = data;
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const [charIndex, setCharIndex] = useState(0);
  const [mode, setMode] = useState<'play' | 'write'>('play');
  const [done, setDone] = useState(0);
  const [run, setRun] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [misses, setMisses] = useState(0);
  const [ink, setInk] = useState<Point[] | null>(null);
  const [say, setSay] = useState('');
  const [shake] = useState(() => new Animated.Value(0));

  const character = characters[charIndex] ?? characters[0]!;
  const total = character.strokes.length;
  const charLabel = characters.length > 1 ? `Chữ ${charIndex + 1}/${characters.length} · ` : '';
  // Xem viết with reduced motion: every stroke at once.
  const shown = mode === 'play' && reduced ? total : done;
  const status = shown >= total ? `${charLabel}Xong ${total}/${total} nét` : `${charLabel}Nét ${shown + 1}/${total}`;
  const stroke = character.strokes[done];
  const median = character.medians[done];
  const playing = mode === 'play' && reduced === false;
  useAnnounce(say ? `${status}. ${say}` : status);

  const nextStroke = useCallback(() => setDone((n) => n + 1), []);

  // Viết xong một chữ: sang chữ sau sau một nhịp ngắn.
  useEffect(() => {
    if (mode !== 'write' || done < total || charIndex >= characters.length - 1) return;
    const timer = setTimeout(() => {
      setCharIndex(charIndex + 1);
      setDone(0);
      setSay(`Chữ ${charIndex + 2}/${characters.length}. Viết nét 1 trên ${characters[charIndex + 1]?.strokes.length ?? 0}`);
    }, NEXT_CHAR_MS);
    return () => clearTimeout(timer);
  }, [mode, done, total, charIndex, characters]);

  useEffect(() => {
    if (misses === 0 || reduced) return;
    const to = (toValue: number, duration: number) => Animated.timing(shake, { toValue, duration, useNativeDriver: true });
    const animation = Animated.sequence([to(-6, 75), to(6, 150), to(0, 75)]);
    animation.start();
    return () => animation.stop();
  }, [misses, reduced, shake]);

  /** A chip of the word (mockup README: "chip chọn chữ"): that character, from its first stroke. */
  const pick = (index: number) => {
    setCharIndex(index);
    setDone(0);
    setInk(null);
    setRun((n) => n + 1);
    setSay(mode === 'write' ? `Viết nét 1 trên ${characters[index]?.strokes.length ?? 0}` : '');
  };

  const restart = (next: 'play' | 'write') => {
    setMode(next);
    setDone(0);
    setInk(null);
    setRun((n) => n + 1);
    setSay(next === 'write' ? `Viết nét 1 trên ${total}` : '');
  };

  const [pen] = useState(() => createPen(setInk));
  const release = (drawn: Point[]) => {
    if (!median) return;
    if (!matchStroke(drawn, median).ok) {
      setMisses((n) => n + 1);
      setSay('Chưa khớp, thử lại nét này');
      return;
    }
    const next = done + 1;
    setDone(next);
    if (next < total) setSay(`Đúng. Nét ${next + 1}`);
    else setSay(charIndex < characters.length - 1 ? `Viết xong chữ ${character.hanzi}` : 'Viết xong chữ');
  };
  useEffect(() => pen.follow(mode === 'write' && done < total, release));

  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={styles.scrim}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel="Đóng bảng viết" onPress={onClose}>
            <Icon name="x" />
          </Pressable>
          {/* Large system text scrolls the credits into view; off while drawing, so the finger draws.
              shortcut: at very large text on a small screen, "Tự viết" cannot be scrolled; closing resets it. */}
          <ScrollView testID="write-scroll" style={styles.scroll} contentContainerStyle={styles.content} scrollEnabled={mode !== 'write'}>
            <Text style={styles.title} accessibilityRole="header">
              Viết <Text style={styles.hanzi}>{hanzi}</Text>
              {pinyin ? ` ${pinyin}` : ''}
            </Text>
            {characters.length > 1 ? (
              <View style={styles.chips} accessibilityLabel="Chọn chữ trong bài để luyện viết">
                {characters.map((c, i) => (
                  <Pressable
                    key={`${c.hanzi}-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={c.hanzi}
                    accessibilityState={{ selected: i === charIndex }}
                    onPress={() => pick(i)}
                    style={[styles.chip, i === charIndex && styles.chipOn]}
                  >
                    <Text style={[styles.chipText, i === charIndex && styles.chipTextOn]}>{c.hanzi}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {/* The cap is on a wrapper: Yoga would size the square from the width before the cap. */}
            <View style={[styles.boardCap, { maxWidth: Math.min(340, height * 0.45) }]}>
              <Animated.View
                testID="write-board"
                style={[styles.board, { transform: [{ translateX: shake }] }]}
                accessible
                accessibilityRole="image"
                accessibilityLabel={`Lưới chữ điền và chữ ${character.hanzi}, ${total} nét`}
              >
                <View
                  testID="write-surface"
                  style={styles.surface}
                  onLayout={(event) => pen.layout(event.nativeEvent.layout)}
                  {...pen.panHandlers}
                >
                  {/* No touches on the drawing itself, so that locationX is measured from the board. */}
                  <View style={styles.surface} pointerEvents="none">
                    <Svg width="100%" height="100%" viewBox="0 0 1024 1024">
                      <Path d="M2 2H1022V1022H2Z" fill="none" stroke={color.sand400} strokeWidth={4} />
                      <Path
                        d="M512 0V1024M0 512H1024M0 0 1024 1024M1024 0 0 1024"
                        fill="none"
                        stroke={color.sand400}
                        strokeWidth={4}
                        strokeDasharray={[18, 14]}
                      />
                      <G transform={GLYPH_TRANSFORM}>
                        {!hidden && character.strokes.map((d, i) => <Path key={i} testID="ghost" d={d} fill={color.sand300} />)}
                        {character.strokes.slice(0, shown).map((d, i) => (
                          <Path key={i} testID="done" d={d} fill={semantic.textStrong} />
                        ))}
                        {playing && stroke && median && (
                          <PlayingStroke
                            key={`${run}-${charIndex}-${done}`}
                            id={`write-clip-${charIndex}-${done}`}
                            stroke={stroke}
                            median={median}
                            onDone={nextStroke}
                          />
                        )}
                        {mode === 'write' && median && (
                          <Path
                            testID="hint"
                            d={medianPath(median)}
                            fill="none"
                            stroke={color.jade600}
                            strokeWidth={18}
                            strokeLinecap="round"
                            strokeDasharray={[2, 34]}
                          />
                        )}
                        {ink && ink.length > 1 && (
                          <Path
                            testID="ink"
                            d={medianPath(ink)}
                            fill="none"
                            stroke={INK}
                            strokeOpacity={0.8}
                            strokeWidth={36}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )}
                      </G>
                    </Svg>
                  </View>
                </View>
              </Animated.View>
            </View>
            <Text testID="write-status" style={styles.status} accessibilityLiveRegion="polite">
              {status}
            </Text>
            {/* Always mounted: Android only reads changes of a live region that is already there. */}
            <Text testID="write-message" style={styles.message} accessibilityLiveRegion="polite">
              {say}
            </Text>
            <View style={styles.tools}>
              <Tool icon="play" label="Xem viết" selected={mode === 'play'} onPress={() => restart('play')} />
              <Tool icon="pencil" label="Tự viết" selected={mode === 'write'} onPress={() => restart('write')} />
              <Tool icon="eye-off" label={hidden ? 'Hiện mẫu' : 'Ẩn mẫu'} selected={hidden} onPress={() => setHidden((h) => !h)} />
            </View>
            {data.sources.map((source) => (
              <Credit key={source.code} source={source} />
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Tool({ icon, label, selected, onPress }: { icon: IconName; label: string; selected: boolean; onPress: () => void }) {
  const tint = selected ? color.jade800 : semantic.textStrong;
  return (
    <Pressable
      style={[styles.tool, selected && styles.toolSelected]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
    >
      <Icon name={icon} size={26} color={tint} />
      <Text style={[styles.toolText, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

// Q365: the fixed credit line; the licence is the copy upstream ships at the commit pinned in
// DataSource.version (migration 20261119130000).
const MAKEMEAHANZI_URL = 'https://github.com/skishore/makemeahanzi';
const ARPHIC_LICENSE_URL =
  'https://github.com/skishore/makemeahanzi/blob/bddc96d41bef78427ed0e034e9f7e31d71fd1b92/APL/english/ARPHICPL.TXT';

function Link({ url, children }: { url: string; children: string }) {
  return (
    <Text style={styles.link} accessibilityRole="link" onPress={() => void Linking.openURL(url).catch(() => undefined)}>
      {children}
    </Text>
  );
}

/** Also on Luyện viết Hán tự (M7.5a). */
export function Credit({ source }: { source: StrokeSource }) {
  const arphic = source.code === 'MAKEMEAHANZI_GRAPHICS' && source.license === 'Arphic Public License';
  return (
    <Text testID="write-credit" style={styles.credit}>
      {arphic ? (
        <>
          Dữ liệu nét chữ: <Link url={MAKEMEAHANZI_URL}>Make Me a Hanzi</Link> (Shaunak Kishore), từ font Arphic PL KaitiM GB /
          UKai, <Link url={ARPHIC_LICENSE_URL}>Arphic Public License</Link>
        </>
      ) : source.referenceUrl ? (
        <Link url={source.referenceUrl}>{source.attribution}</Link>
      ) : (
        source.attribution
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space[2] },
  chip: { minWidth: 52, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  chipOn: { backgroundColor: color.jade800, borderColor: color.jade800 },
  chipText: { ...hanText, fontSize: fontSize.lg, color: semantic.textStrong },
  chipTextOn: { color: '#ffffff' },
  scrim: { flex: 1, backgroundColor: color.scrim, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[4], paddingVertical: space[12] },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '100%', backgroundColor: semantic.surfaceCard, borderRadius: radius.xl, overflow: 'hidden' },
  scroll: { flexGrow: 0 },
  content: { padding: space[5], paddingBottom: space[4], gap: space[3], alignItems: 'center' },
  close: { position: 'absolute', top: 6, right: 6, width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  title: { fontFamily: font.sansSemiBold, fontSize: fontSize.lg, lineHeight: 28, color: semantic.textMuted, textAlign: 'center', paddingHorizontal: space[8] },
  hanzi: hanText,
  boardCap: { width: '100%' },
  board: { width: '100%', aspectRatio: 1, borderWidth: 1, borderColor: semantic.borderStrong, backgroundColor: color.paper },
  surface: { flex: 1 },
  status: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  message: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted, textAlign: 'center', minHeight: 18 },
  tools: { flexDirection: 'row', justifyContent: 'space-around', alignSelf: 'stretch' },
  tool: { minWidth: 64, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: space[1], padding: space[1], borderRadius: radius.md },
  toolSelected: { backgroundColor: color.jade50 },
  toolText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, lineHeight: 22 },
  credit: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted, textAlign: 'center' },
  link: { color: semantic.textBrand, textDecorationLine: 'underline' },
});

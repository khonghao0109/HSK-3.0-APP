/**
 * Chi tiết Hán tự (M3.4d, mockup hanzi.html). "Cấu trúc" and "Phân tích cấu tạo" have no data source (Q494), so Âm Hán
 * Việt takes the third fact and the parts are left out; the words with the character come from the web sample.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { PressScale } from '../../../ui/press-scale';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Path } from 'react-native-svg';

import { AudioButton, LessonAudioProvider, useLessonAudio } from '../../../audio/lesson-audio';
import { loadCharacter } from '../../../dictionary/dictionary-api';
import { characterView, parseHanzi, type CharacterView } from '../../../dictionary/dictionary-model';
import { TOAST_COMING_SOON } from '../../../learn/format';
import { GLYPH_TRANSFORM, type Point } from '../../../learn/strokes';
import { useResource } from '../../../learn/use-resource';
import { makeStyles, useTheme } from '../../../theme/theme';
import { font, fontSize, hanText, MIN_TOUCH, radius, space } from '../../../theme/tokens';
import { Button } from '../../../ui/button';
import { BarButton, DictionaryBar, useLargeText } from '../../../ui/dictionary-bar';
import { Icon } from '../../../ui/icon';
import { ScreenState, StateBlock } from '../../../ui/screen-state';
import { useToast } from '../../../ui/toast';
import { WordLink } from '../../../ui/word-sections';
import { PlayingStroke } from '../../../ui/playing-stroke';
import { useReducedMotion } from '../../../ui/use-reduced-motion';
import { Credit } from '../../../ui/writing-board';

const TITLE = 'Chi tiết Hán tự';
/** One stroke of "Phát hoạt hình" (the mockup's 800 ms). */
export const STROKE_STEP_MS = 800;

const back = () => (router.canGoBack() ? router.back() : router.replace('/dictionary'));

export default function HanziRoute() {
  const hanzi = parseHanzi(useLocalSearchParams<{ hanzi: string }>().hanzi);
  if (hanzi === null) return <Missing />;
  return (
    <LessonAudioProvider>
      <Hanzi key={hanzi} hanzi={hanzi} />
    </LessonAudioProvider>
  );
}

function Frame({ end, children }: { end?: ReactNode; children: ReactNode }) {
  const styles = useStyles();
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <DictionaryBar title={TITLE} onBack={back} end={end} />
      <SafeAreaView style={styles.body} edges={['bottom']}>
        {children}
      </SafeAreaView>
    </SafeAreaView>
  );
}

function Missing() {
  const styles = useStyles();
  return (
    <Frame>
      <ScrollView contentContainerStyle={styles.state}>
        <StateBlock icon="file-question" title="Không tìm thấy Hán tự" text="Chữ này chưa có trong từ điển.">
          <Button label="Về Tra từ" size="md" onPress={() => router.replace('/dictionary')} />
        </StateBlock>
      </ScrollView>
    </Frame>
  );
}

function Hanzi({ hanzi }: { hanzi: string }) {
  const styles = useStyles();
  const { data, status, retry } = useResource((session) => loadCharacter(session, hanzi));
  if (data) return <Page character={characterView(data)} />;
  if (status === 'ready') return <Missing />;
  return (
    <Frame>
      <ScrollView contentContainerStyle={styles.state}>
        <ScreenState status={status} onRetry={retry} />
      </ScrollView>
    </Frame>
  );
}

function Page({ character }: { character: CharacterView }) {
  const styles = useStyles();
  const { show, toast } = useToast({ tabbed: false });
  const announce = show; // show() says the text itself (toast.tsx)
  const large = useLargeText();
  const { hanzi, pinyin, vietnamese, level, facts, strokes, medians, strokeSource, words } = character;
  return (
    <Frame end={<BarButton icon="star" label={`Lưu chữ ${hanzi} vào yêu thích`} onPress={() => announce(TOAST_COMING_SOON)} />}>
      <ScrollView contentContainerStyle={styles.main}>
        <View style={[styles.head, large && styles.headLarge]}>
          <Text accessibilityRole="header" style={styles.char}>
            {hanzi}
          </Text>
          <View style={[styles.info, large && styles.infoLarge]}>
            {pinyin ? (
              <View style={styles.row}>
                <Text style={styles.pinyin}>{pinyin}</Text>
                {character.mediaId !== null ? <AudioButton mediaId={character.mediaId} label={`Nghe phát âm ${hanzi}`} /> : null}
              </View>
            ) : null}
            {vietnamese || level ? (
              <View style={styles.meaning}>
                <Text style={styles.vietnamese}>{vietnamese ?? ''}</Text>
                {level ? <Text style={styles.level}>{level}</Text> : null}
              </View>
            ) : null}
            <View style={styles.facts}>
              {facts.map(({ label, lines }) => (
                <View key={label} style={styles.fact} accessible accessibilityLabel={`${label}: ${lines.join(', ')}`}>
                  <Text style={styles.factLabel}>{label}</Text>
                  <Text style={styles.factText}>{lines.join(', ')}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {strokes?.length ? (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.heading}>
              Thứ tự nét
            </Text>
            <Strokes hanzi={hanzi} strokes={strokes} medians={medians} onDone={announce} large={large} />
            {strokeSource ? <Credit source={strokeSource} /> : null}
          </View>
        ) : null}

        {words.length ? (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.heading}>
              Từ chứa chữ {hanzi}
            </Text>
            {words.map((word) => (
              <WordLink key={word.id} word={word} />
            ))}
          </View>
        ) : null}
      </ScrollView>
      {toast}
    </Frame>
  );
}

const noop = () => undefined;

/**
 * Choose a stroke, or play them in order (all at once with reduced motion); strokes have no names (Q465). Playing draws each
 * stroke along its median, clipped to the stroke (Q570); a tap on a stroke shows it whole. "Luyện tập viết" opens the practice screen.
 */
function Strokes({
  hanzi,
  strokes,
  medians,
  onDone,
  large,
}: {
  hanzi: string;
  strokes: readonly string[];
  medians: Point[][] | null;
  onDone: (message: string) => void;
  large: boolean;
}) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const DONE = semantic.textStrong;
  const NOW = color.cinnabar600;
  const { stop } = useLessonAudio();
  const total = strokes.length;
  const [current, setCurrent] = useState(1);
  const [playing, setPlaying] = useState(false);
  // Until the OS has answered nothing plays by itself.
  const still = useReducedMotion() !== false;
  const brush = playing && !still ? medians?.[current - 1] : undefined;

  const finish = useCallback(() => {
    setPlaying(false);
    setCurrent(total);
    onDone(`Đã phát xong ${total} nét của chữ ${hanzi}`);
  }, [total, hanzi, onDone]);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (current < total && !still) setCurrent(current + 1);
      else finish();
    }, STROKE_STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, current, total, still, finish]);

  // Another screen covers this one: the strokes stop, and its toast does not fire there.
  useFocusEffect(useCallback(() => () => setPlaying(false), []));

  return (
    <>
      <View style={styles.thumbs} accessibilityLabel="Chọn nét">
        {strokes.map((_, index) => {
          const n = index + 1;
          const on = n === current;
          return (
            <PressScale
              key={n}
              accessibilityRole="button"
              accessibilityLabel={`Nét ${n}`}
              accessibilityState={{ selected: on }}
              onPress={() => {
                setPlaying(false);
                setCurrent(n);
              }}
              style={[styles.thumb, on && styles.thumbOn]}
            >
              <Text maxFontSizeMultiplier={1.3} style={styles.thumbNumber}>{n}</Text>
              <Svg viewBox="0 0 1024 1024" width="100%" height="100%">
                <G transform={GLYPH_TRANSFORM}>
                  {strokes.slice(0, n).map((d, part) => (
                    <Path key={part} d={d} fill={on && part === index ? NOW : DONE} />
                  ))}
                </G>
              </Svg>
            </PressScale>
          );
        })}
      </View>
      <View style={[styles.stage, large && styles.stageLarge]}>
        <View testID="hanzi-board" style={[styles.board, large && styles.boardLarge]} accessible accessibilityRole="image" accessibilityLabel={`Nét ${current} trên ${total} của chữ ${hanzi}`}>
          <Svg viewBox="-334 0 1692 1024" width="100%" height="100%">
            <Path d="M512 0V1024M-334 512H1358M0 0 1024 1024M1024 0 0 1024" stroke={semantic.borderStrong} strokeWidth={6} strokeDasharray="28 21" fill="none" />
            <G transform={GLYPH_TRANSFORM}>
              {strokes.map((d, index) => {
                const state = index + 1 < current ? 'done' : index + 1 === current && !brush ? 'now' : 'next';
                return <Path key={index} testID={`hanzi-stroke-${state}`} d={d} fill={state === 'done' ? DONE : state === 'now' ? NOW : semantic.borderDefault} />;
              })}
              {brush ? (
                // The step timer above moves on; the stroke only draws, for the same 800 ms.
                <PlayingStroke key={current} id={`hanzi-clip-${current}`} stroke={strokes[current - 1]!} median={brush} paint={NOW} duration={STROKE_STEP_MS} onDone={noop} />
              ) : null}
            </G>
          </Svg>
        </View>
        <View style={[styles.actions, large && styles.actionsLarge]}>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Dừng hoạt hình' : 'Phát hoạt hình'}
            onPress={() => {
              if (!playing && still) return finish();
              if (!playing) setCurrent(1);
              setPlaying(!playing);
            }}
            style={[styles.action, playing && styles.thumbOn]}
          >
            <Icon name={playing ? 'pause' : 'play'} size={22} color={color.jade700} />
            <Text style={styles.actionText}>{playing ? 'Dừng hoạt hình' : 'Phát hoạt hình'}</Text>
          </PressScale>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Luyện tập viết"
            onPress={() => {
              // The practice screen covers this one: its sound stops with it.
              stop();
              router.navigate({ pathname: '/hanzi-writing', params: { hanzi } });
            }}
            style={styles.action}
          >
            <Icon name="pen-line" size={22} color={color.jade700} />
            <Text style={styles.actionText}>Luyện tập viết</Text>
          </PressScale>
        </View>
      </View>
    </>
  );
}

const useStyles = makeStyles(({ semantic, color }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  body: { flex: 1, backgroundColor: semantic.surfaceCard },
  state: { flexGrow: 1, justifyContent: 'center', padding: space[4] },
  main: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingBottom: space[6] },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], padding: space[4], borderBottomWidth: 1, borderBottomColor: semantic.borderDefault },
  headLarge: { flexDirection: 'column' },
  char: { ...hanText, fontSize: 96, lineHeight: 112, color: semantic.textStrong },
  info: { flex: 1, gap: space[2] },
  infoLarge: { flex: 0, alignSelf: 'stretch' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  pinyin: { fontFamily: font.sansBold, fontSize: 22, color: semantic.textBrand },
  meaning: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] },
  vietnamese: { flex: 1, fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textStrong },
  level: { overflow: 'hidden', paddingHorizontal: space[2], paddingVertical: 4, borderRadius: radius.sm, backgroundColor: semantic.surfaceFaint, color: semantic.textBrand, fontFamily: font.sansSemiBold, fontSize: fontSize.xs },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  fact: { gap: 4 },
  factLabel: { fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: semantic.textStrong },
  factText: { overflow: 'hidden', paddingHorizontal: space[2], paddingVertical: 4, borderRadius: radius.sm, backgroundColor: semantic.surfaceBand, fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textStrong },
  section: { gap: space[3], paddingHorizontal: space[4], paddingTop: space[4] },
  heading: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  thumb: { width: MIN_TOUCH, height: MIN_TOUCH, padding: 4, borderWidth: 1.5, borderColor: 'transparent', borderRadius: radius.sm },
  thumbOn: { borderColor: color.jade700 },
  thumbNumber: { position: 'absolute', top: 1, left: 3, fontFamily: font.sans, fontSize: 11, color: semantic.textMuted },
  stage: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[3] },
  board: { flexGrow: 1, flexBasis: 200, aspectRatio: 238 / 144, overflow: 'hidden', borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.md, backgroundColor: semantic.surfaceCard },
  // One column, each as wide as the screen.
  stageLarge: { flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' },
  boardLarge: { flexGrow: 0, flexBasis: 'auto' },
  actionsLarge: { flexGrow: 0, flexBasis: 'auto' },
  actions: { flexGrow: 1, flexBasis: 112, gap: space[3] },
  action: { flexDirection: 'row', alignItems: 'center', gap: space[2], minHeight: 48, paddingHorizontal: space[2], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.md, backgroundColor: semantic.surfaceCard },
  actionText: { flex: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: semantic.textStrong },
}));

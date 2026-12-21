/**
 * The flashcard (flashcards.html layout; faces as the web, PO 07/12/2026): Han characters in 田字格 on
 * the front with the listen button (Q364, never automatic); meaning, word, pinyin and example behind.
 */
import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { PressScale } from './press-scale';

import type { ReviewItem } from '../api/review-contract';
import { AUDIO_ERROR, useLessonAudio } from '../audio/lesson-audio';
import { openWord } from '../learn/navigation';
import { reviewCardView } from '../review/review-model';
import { makeStyles, useTheme } from '../theme/theme';
import { color as light, font, fontSize, MIN_TOUCH, motion, space } from '../theme/tokens';
import { HanziCells } from './hanzi-cells';
import { Icon } from './icon';
import { focusForScreenReader } from './screen-reader-focus';
import { useAnnounce } from './use-announce';
import { useFollow } from './use-motion';

const CEDICT_URL = 'https://www.mdbg.net/chinese/dictionary?page=cc-cedict';
const CC_BY_SA_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';
/** Web `.fc-card` perspective. */
const PERSPECTIVE = 1200;
const HALVES = [0, 0.5, 0.501, 1];
const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

function SayButton({ mediaId, hanzi }: { mediaId: number; hanzi: string }) {
  const styles = useStyles();
  const { color } = useTheme();
  const { current, toggle } = useLessonAudio();
  const mine = current?.mediaId === mediaId ? current.phase : null;
  useAnnounce(mine === 'error' ? AUDIO_ERROR : null);
  return (
    <View style={styles.sayWrap}>
      <PressScale
        accessibilityRole="button"
        accessibilityLabel={`Nghe phát âm ${hanzi}`}
        accessibilityState={{ busy: mine === 'loading', selected: mine === 'playing' }}
        onPress={() => toggle(mediaId)}
        style={[styles.say, mine === 'playing' && styles.saying]}
      >
        {mine === 'loading' ? <ActivityIndicator size="small" color={color.paper} /> : <Icon name="volume" size={25} strokeWidth={2.2} color={color.paper} />}
      </PressScale>
      {mine === 'error' ? (
        <Text accessibilityRole="alert" style={styles.sayError}>
          {AUDIO_ERROR}
        </Text>
      ) : null}
    </View>
  );
}

type Props = { item: ReviewItem; flipped: boolean; onFlip: () => void };

/** A new card is a new component: it comes face up instead of turning back with its answer in sight. */
export function ReviewCard(props: Props) {
  return <Card key={props.item.cardId} {...props} />;
}

function Card({ item, flipped, onFlip }: Props) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const view = reviewCardView(item.word);
  const { width } = useWindowDimensions();
  // The screen padding and the card's own on both sides.
  const room = Math.min(width, 480) - 2 * (space[5] + space[4]);
  // Q431: 0 is the front, 1 the back; the faces change places when the card is edge-on.
  const turn = useFollow(flipped ? 1 : 0, { duration: motion.slow, easing: motion.standard });
  const seen = (side: boolean) => turn && { opacity: turn.interpolate({ inputRange: HALVES, outputRange: side ? [0, 0, 1, 1] : [1, 1, 0, 0] }) };
  const turned = turn && {
    transform: [{ perspective: PERSPECTIVE }, { rotateY: turn.interpolate({ inputRange: HALVES, outputRange: ['0deg', '90deg', '-90deg', '0deg'] }) }],
  };
  const face = useRef<ComponentRef<typeof View>>(null);
  // The graded card is gone: the screen reader goes to the new one (web focus rule).
  useEffect(() => focusForScreenReader(face.current), []);
  // Both faces stay mounted, so nothing appears to be read: the answer is said when the card turns.
  useEffect(() => {
    if (flipped) AccessibilityInfo.announceForAccessibility(`${view.meaning}. ${view.hanzi}, ${view.pinyin}`);
  }, [flipped, view.meaning, view.hanzi, view.pinyin]);

  const front = (
    <>
      <HanziCells text={view.hanzi} room={room} />
      {item.word.audio ? <SayButton mediaId={item.word.audio.mediaId} hanzi={view.hanzi} /> : null}
    </>
  );
  const back = (
    <>
      <Text style={styles.meaning}>{view.meaning}</Text>
      {view.english ? (
        <View style={styles.credits}>
          <Text style={styles.credit}>Nghĩa tiếng Anh:</Text>
          {(
            [
              ['CC-CEDICT', CEDICT_URL],
              ['CC BY-SA 4.0', CC_BY_SA_URL],
            ] as const
          ).map(([name, url]) => (
            <PressScale key={name} accessibilityRole="link" accessibilityLabel={name} onPress={() => open(url)} style={styles.creditLink}>
              <Text style={[styles.credit, styles.link]}>{name}</Text>
            </PressScale>
          ))}
        </View>
      ) : null}
      <Text style={styles.pinyin}>{`${view.hanzi} · ${view.pinyin}`}</Text>
      {view.example ? (
        <View style={styles.example}>
          <Text style={styles.exampleText}>{view.example}</Text>
        </View>
      ) : null}
    </>
  );

  return (
    <View style={styles.hold}>
      {/* The whole card flips on touch; screen readers use the button under it. */}
      <Animated.View testID="review-turn" style={turned}>
        <PressScale accessible={false} onPress={onFlip} style={styles.card}>
          {/* Not collapsable: without a native view of its own it could not take the screen reader's focus. */}
          <View ref={face} collapsable={false}>
            {/* Each face keeps its own view: handing one view's opacity to the other left a blank frame on iOS. */}
            {[false, true].map((side) => {
              const shown = side === flipped;
              // The face turned away is drawn only until the card is edge-on.
              if (!shown && !turn) return null;
              return (
                <Animated.View
                  key={side ? 'back' : 'front'}
                  testID={shown ? (side ? 'review-back' : 'review-front') : undefined}
                  pointerEvents={shown ? 'auto' : 'none'}
                  accessibilityElementsHidden={!shown}
                  importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
                  style={[styles.face, !shown && [StyleSheet.absoluteFill, styles.away], seen(side)]}
                >
                  {side ? back : front}
                </Animated.View>
              );
            })}
          </View>
        </PressScale>
      </Animated.View>
      <PressScale accessibilityRole="button" accessibilityLabel={flipped ? 'Lật lại mặt trước' : 'Lật thẻ để xem nghĩa'} onPress={onFlip} style={styles.hint}>
        <Text style={styles.hintText}>Chạm vào thẻ để lật mặt sau</Text>
      </PressScale>
      {flipped ? (
        <PressScale accessibilityRole="link" accessibilityLabel={`Xem chi tiết ${view.hanzi}`} onPress={() => openWord(item.word.id)} style={styles.more}>
          <Text style={styles.moreText}>Xem chi tiết từ</Text>
          <Icon name="chevron-right" size={18} color={semantic.textBrand} />
        </PressScale>
      ) : null}
    </View>
  );
}

// A solid blue sound button with a white icon in both themes (the dark blue600 is too light for white).
const fixedBlue = light.blue600;

const useStyles = makeStyles(({ color, elevation, m03, semantic }) => ({
  hold: { gap: space[1] },
  card: {
    minHeight: 224,
    justifyContent: 'center',
    gap: space[3],
    padding: space[4],
    borderWidth: 1,
    borderColor: m03.lineSoft,
    borderRadius: 13,
    backgroundColor: semantic.surfaceCard,
    ...elevation.e2,
  },
  face: { alignItems: 'center', gap: space[2] },
  away: { justifyContent: 'center' },
  meaning: { fontFamily: font.sansBold, fontSize: 26, color: m03.jade, textAlign: 'center' },
  credit: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted, textAlign: 'center' },
  credits: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: space[1] },
  creditLink: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[1] },
  link: { textDecorationLine: 'underline' },
  pinyin: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted, textAlign: 'center' },
  example: { alignSelf: 'stretch', marginTop: space[2], padding: space[3], borderRadius: 10, backgroundColor: m03.sunken },
  exampleText: { fontSize: fontSize.md, color: m03.ink, textAlign: 'center' },
  sayWrap: { alignItems: 'center', gap: space[1], marginTop: space[1] },
  say: { width: 47, height: 47, borderRadius: 23.5, alignItems: 'center', justifyContent: 'center', backgroundColor: fixedBlue },
  saying: { boxShadow: `0 0 0 6px ${semantic.ringSpeaking}` },
  sayError: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: color.alertErrorText, textAlign: 'center' },
  hint: { minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  hintText: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted, textAlign: 'center' },
  more: { minHeight: MIN_TOUCH, flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: space[1], paddingHorizontal: space[3] },
  moreText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand },
}));

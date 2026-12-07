/**
 * The flashcard (flashcards.html layout; faces as the web, PO 07/12/2026): Han characters in 田字格 on
 * the front with the listen button (Q364, never automatic); meaning, word, pinyin and example behind.
 */
import { useEffect, useRef, type ComponentRef } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import type { ReviewItem } from '../api/review-contract';
import { AUDIO_ERROR, useLessonAudio } from '../audio/lesson-audio';
import { openWord } from '../learn/navigation';
import { reviewCardView } from '../review/review-model';
import { color, font, fontSize, MIN_TOUCH, semantic, space } from '../theme/tokens';
import { m03 } from './dictionary-bar';
import { HanziCells } from './hanzi-cells';
import { Icon } from './icon';
import { focusForScreenReader } from './screen-reader-focus';
import { useAnnounce } from './use-announce';

const CEDICT_URL = 'https://www.mdbg.net/chinese/dictionary?page=cc-cedict';
const CC_BY_SA_URL = 'https://creativecommons.org/licenses/by-sa/4.0/';
const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

function SayButton({ mediaId, hanzi }: { mediaId: number; hanzi: string }) {
  const { current, toggle } = useLessonAudio();
  const mine = current?.mediaId === mediaId ? current.phase : null;
  return (
    <View style={styles.sayWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Nghe phát âm ${hanzi}`}
        accessibilityState={{ busy: mine === 'loading', selected: mine === 'playing' }}
        onPress={() => toggle(mediaId)}
        style={[styles.say, mine === 'playing' && styles.saying]}
      >
        {mine === 'loading' ? <ActivityIndicator size="small" color="#ffffff" /> : <Icon name="volume" size={25} strokeWidth={2.2} color="#ffffff" />}
      </Pressable>
      {mine === 'error' ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.sayError}>
          {AUDIO_ERROR}
        </Text>
      ) : null}
    </View>
  );
}

export function ReviewCard({ item, flipped, onFlip }: { item: ReviewItem; flipped: boolean; onFlip: () => void }) {
  const view = reviewCardView(item.word);
  const { width } = useWindowDimensions();
  // The screen padding and the card's own on both sides.
  const room = Math.min(width, 480) - 2 * (space[5] + space[4]);
  const face = useRef<ComponentRef<typeof View>>(null);
  // The graded card is gone: the screen reader goes to the new one (web focus rule).
  useEffect(() => focusForScreenReader(face.current), [item.cardId]);
  useAnnounce(flipped ? `${view.meaning}. ${view.hanzi}, ${view.pinyin}` : null);

  return (
    <View style={styles.hold}>
      {/* The whole card flips on touch; screen readers use the button under it. */}
      <Pressable accessible={false} onPress={onFlip} style={styles.card}>
        <View ref={face} accessibilityLiveRegion="polite" style={styles.face} testID={flipped ? 'review-back' : 'review-front'}>
          {flipped ? (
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
                    <Pressable key={name} accessibilityRole="link" accessibilityLabel={name} onPress={() => open(url)} style={styles.creditLink}>
                      <Text style={[styles.credit, styles.link]}>{name}</Text>
                    </Pressable>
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
          ) : (
            <HanziCells text={view.hanzi} room={room} />
          )}
        </View>
        {!flipped && item.word.audio ? <SayButton key={item.cardId} mediaId={item.word.audio.mediaId} hanzi={view.hanzi} /> : null}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={flipped ? 'Lật lại mặt trước' : 'Lật thẻ để xem nghĩa'} onPress={onFlip} style={styles.hint}>
        <Text style={styles.hintText}>Chạm vào thẻ để lật mặt sau</Text>
      </Pressable>
      {flipped ? (
        <Pressable accessibilityRole="link" accessibilityLabel={`Xem chi tiết ${view.hanzi}`} onPress={() => openWord(item.word.id)} style={styles.more}>
          <Text style={styles.moreText}>Xem chi tiết từ</Text>
          <Icon name="chevron-right" size={18} color={color.jade800} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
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
    boxShadow: '0 2px 10px rgba(20, 24, 43, 0.09)',
  },
  face: { alignItems: 'center', gap: space[2] },
  meaning: { fontFamily: font.sansBold, fontSize: 26, color: m03.jade, textAlign: 'center' },
  credit: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted, textAlign: 'center' },
  credits: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: space[1] },
  creditLink: { minHeight: MIN_TOUCH, minWidth: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[1] },
  link: { textDecorationLine: 'underline' },
  pinyin: { fontFamily: font.sans, fontSize: fontSize.md, color: semantic.textMuted, textAlign: 'center' },
  example: { alignSelf: 'stretch', marginTop: space[2], padding: space[3], borderRadius: 10, backgroundColor: m03.sunken },
  exampleText: { fontSize: fontSize.md, color: m03.ink, textAlign: 'center' },
  sayWrap: { alignItems: 'center', gap: space[1] },
  say: { width: 47, height: 47, borderRadius: 23.5, alignItems: 'center', justifyContent: 'center', backgroundColor: color.blue600 },
  saying: { boxShadow: '0 0 0 6px rgba(30, 100, 224, 0.18)' },
  sayError: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: color.alertErrorText, textAlign: 'center' },
  hint: { minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  hintText: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted, textAlign: 'center' },
  more: { minHeight: MIN_TOUCH, flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: space[1], paddingHorizontal: space[3] },
  moreText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.jade800 },
});

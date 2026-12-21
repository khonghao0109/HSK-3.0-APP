/**
 * A clip or a picture of the post-submit review (web exam-review-media.tsx), M7.7c Pha F. The web
 * hands a clip to the browser's own player; here it is one button that plays from the start and
 * stops, named by the web label of the clip: no seek, time or speed.
 */
import { ActivityIndicator, Image, Pressable, Text } from 'react-native';

import type { ExamMedia } from '../api/exam-contract';
import { EXAM_REVIEW } from '../exam/exam-review-model';
import type { ReviewMedia } from '../exam/use-review-media';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, MIN_TOUCH, radius, space } from '../theme/tokens';
import { Icon } from './icon';

/** Loading, or the web line for a media that cannot be loaded; not announced: a review holds one per clip. */
function Note({ text }: { text: string }) {
  const styles = useStyles();
  return (
    <Text style={styles.note}>
      {text}
    </Text>
  );
}

export function ReviewAudio({ item, label, media }: { item: ExamMedia; label: string; media: ReviewMedia }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const ref = { mediaId: item.mediaId, kind: 'audio' as const };
  const state = media.stateOf(ref);
  if (state.phase !== 'ready') return <Note text={state.phase === 'loading' ? EXAM_REVIEW.audioLoading : EXAM_REVIEW.audioUnavailable} />;
  const clip = media.clipOf(ref);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: clip === 'loading', selected: clip === 'playing' }}
      onPress={() => media.toggle(ref)}
      style={({ pressed }) => [styles.clip, pressed && styles.pressed]}
    >
      {clip === 'loading' ? <ActivityIndicator size="small" color={semantic.textStrong} /> : <Icon name={clip === 'playing' ? 'pause' : 'play'} size={20} color={semantic.textStrong} />}
      <Text style={styles.clipText}>{label}</Text>
    </Pressable>
  );
}

/** Named by the web label of its place, then by its own words when the snapshot has some. */
export function ReviewImage({ item, label, media }: { item: ExamMedia; label: string; media: ReviewMedia }) {
  const styles = useStyles();
  const ref = { mediaId: item.mediaId, kind: 'image' as const };
  const state = media.stateOf(ref);
  if (state.phase !== 'ready') return <Note text={state.phase === 'loading' ? EXAM_REVIEW.imageLoading : EXAM_REVIEW.imageUnavailable} />;
  return (
    <Image
      // A fresh address may be the same text: the element is mounted again so it loads again.
      key={state.again ? 1 : 0}
      source={{ uri: state.uri }}
      accessible
      accessibilityLabel={item.altText ? `${label}: ${item.altText}` : label}
      onLoad={() => media.loaded(ref)}
      onError={() => void media.failed(ref)}
      style={styles.image}
      resizeMode="contain"
    />
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  note: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  clip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space[2],
    minHeight: MIN_TOUCH,
    paddingVertical: space[2],
    paddingHorizontal: space[4],
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  pressed: { backgroundColor: semantic.surfaceFaint },
  clipText: { flexShrink: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  image: { width: '100%', height: 180, borderRadius: radius.md },
}));

/**
 * The player of a question clip in the exam room (Q123; web exam-take.tsx `.ext-audio`): the speed
 * choice first, then the position and one play button. No pause, seek or replay.
 */
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PressScale } from './press-scale';

import { formatTimer } from '../exam/exam-clock';
import { EXAM_CLIP } from '../exam/exam-model';
import type { ClipSpeed, QuestionAudio } from '../exam/use-question-audio';
import { color, font, fontSize, MIN_TOUCH, radius, semantic, space } from '../theme/tokens';
import { Icon } from './icon';
import { useAnnounce } from './use-announce';

const SPEEDS: ClipSpeed[] = ['0.75', '1'];
const PLAY_LABEL = { ready: EXAM_CLIP.play, playing: EXAM_CLIP.playing, heard: EXAM_CLIP.heard } as const;

/** "Đang phát" / "Đã nghe" beside the prompt; nothing before the first press. */
export function ExamClipStatus({ state }: { state: QuestionAudio['state'] }) {
  const text = state === 'ready' ? null : PLAY_LABEL[state];
  useAnnounce(text);
  return (
    <View style={styles.live}>
      {text ? <Icon name="volume" size={16} color={semantic.textBrand} /> : null}
      <Text style={styles.liveText}>
        {text ?? ''}
      </Text>
    </View>
  );
}

export function ExamQuestionAudio({ clip, locked }: { clip: QuestionAudio; locked: boolean }) {
  // Q123: the speed is chosen before the listen, so not during it either (the web lets the press through but ignores it).
  const fixed = locked || clip.state !== 'ready';
  const stopped = locked || clip.loading || clip.state !== 'ready';
  // The speed note is read when the learner changes the speed, not each time a question opens.
  const [firstSpeed] = useState(clip.speed);
  const [speedMoved, setSpeedMoved] = useState(false);
  if (!speedMoved && clip.speed !== firstSpeed) setSpeedMoved(true);
  useAnnounce(speedMoved ? EXAM_CLIP.speedNote(EXAM_CLIP.speeds[clip.speed]) : null);
  useAnnounce(clip.unavailable || clip.failed ? EXAM_CLIP.error : null);
  const heardRatio = clip.duration > 0 ? Math.min(1, clip.position / clip.duration) : 0;
  return (
    <View style={styles.block}>
      <View style={styles.speedRow}>
        <View accessibilityLabel={EXAM_CLIP.speedGroup} style={styles.speeds}>
          {SPEEDS.map((speed) => {
            const on = clip.speed === speed;
            return (
              <PressScale
                key={speed}
                accessibilityRole="button"
                accessibilityLabel={EXAM_CLIP.speeds[speed]}
                accessibilityState={{ selected: on, disabled: fixed }}
                disabled={fixed}
                onPress={() => clip.setSpeed(speed)}
                style={[styles.speed, on && styles.speedOn, fixed && styles.off]}
              >
                <Text style={[styles.speedText, on && styles.speedTextOn]}>{EXAM_CLIP.speeds[speed]}</Text>
              </PressScale>
            );
          })}
        </View>
        <Text style={styles.note}>
          {EXAM_CLIP.speedNote(EXAM_CLIP.speeds[clip.speed])}
        </Text>
      </View>
      {clip.unavailable ? (
        <Text accessible accessibilityRole="alert" style={styles.error}>
          {EXAM_CLIP.error}
        </Text>
      ) : (
        <>
          <View style={styles.player}>
            <View style={styles.track} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <View style={[styles.trackHeard, { width: `${heardRatio * 100}%` }]} />
            </View>
            <Text style={styles.clock}>{`${formatTimer(clip.position)} / ${formatTimer(clip.duration)}`}</Text>
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={PLAY_LABEL[clip.state]}
              accessibilityState={{ disabled: stopped, busy: clip.loading || clip.state === 'playing' }}
              disabled={stopped}
              onPress={clip.play}
              style={[styles.play, stopped && styles.off]}
            >
              <Icon name="play" size={20} color={color.paper} />
            </PressScale>
          </View>
          {clip.failed ? (
            <Text accessible accessibilityRole="alert" style={styles.error}>
              {EXAM_CLIP.error}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  live: { flexDirection: 'row', alignItems: 'center', gap: space[1] },
  liveText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textBrand },
  block: { gap: space[2], padding: space[3], borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  // Wraps under large text: the note goes under the two buttons.
  speedRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  speeds: { flexDirection: 'row', gap: space[2] },
  speed: { minWidth: 56, minHeight: MIN_TOUCH, paddingHorizontal: space[3], alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  speedOn: { borderColor: color.jade700, backgroundColor: color.jade50 },
  speedText: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textStrong },
  speedTextOn: { fontFamily: font.sansBold, color: semantic.textBrand },
  note: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
  player: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[3] },
  track: { flexGrow: 1, flexBasis: 80, height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: semantic.borderStrong },
  trackHeard: { height: 6, backgroundColor: semantic.actionPrimary },
  clock: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textBody, fontVariant: ['tabular-nums'] },
  play: { minWidth: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: semantic.actionPrimary },
  off: { opacity: 0.5 },
  error: { fontFamily: font.sans, fontSize: fontSize.sm, color: color.alertErrorText },
});

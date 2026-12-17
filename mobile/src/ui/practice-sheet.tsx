/** The sheet above the practice bar (vu-card / vu-example, `.g-sheet`): recording, recorded, no mic. */
import { useEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Animated, Easing, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { MIC_WHY, recordingClock, type PracticeRecorder, type RecorderState } from '../audio/practice-recorder';
import { mayCheckTones } from '../pronunciation/pronunciation-model';
import { color, font, fontSize, hanText, motion, radius, semantic, space } from '../theme/tokens';
import { Button } from './button';
import { Dialog } from './dialog';
import { Icon, type IconName } from './icon';
import { focusForScreenReader } from './screen-reader-focus';
import { ToneCheck } from './tone-check';
import { useReducedMotion } from './use-reduced-motion';

export const MIC_DENIED = 'Mở Cài đặt, bật quyền Micro cho ứng dụng, rồi quay lại bấm Thử lại. Bạn vẫn học tiếp được mà không cần ghi âm.';
export const MIC_FAILED = 'Đóng ứng dụng khác đang dùng micro rồi thử lại. Bạn vẫn học tiếp được mà không cần ghi âm.';
const BARS = [0.35, 0.7, 0.5, 0.9, 0.6, 0.8, 0.45, 1, 0.55, 0.75];

type ButtonProps = { label: string; icon?: IconName; solid?: boolean; hint?: string; buttonRef?: Ref<ComponentRef<typeof View>>; onPress: () => void };

function SheetButton({ label, icon, solid, hint, buttonRef, onPress }: ButtonProps) {
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.button, solid ? styles.solid : styles.ghost, pressed && styles.pressed]}
    >
      {icon ? <Icon name={icon} size={18} strokeWidth={2} color={solid ? color.paper : color.navy900} /> : null}
      <Text style={[styles.buttonText, solid && styles.solidText]}>{label}</Text>
    </Pressable>
  );
}

/** The red dot and the ten bars move while recording; they stay still when the phone asks for less motion. */
function usePulse(): Animated.Value {
  const still = useReducedMotion() !== false;
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (still) return;
    const to = (toValue: number) => Animated.timing(pulse, { toValue, duration: motion.pulse, easing: Easing.inOut(Easing.ease), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([to(1), to(0)]));
    loop.start();
    return () => {
      loop.stop();
      pulse.setValue(0);
    };
  }, [pulse, still]);
  return pulse;
}

function Recording({ elapsedMs, seconds, hanzi, pinyin, onStop }: Pick<Props, 'elapsedMs' | 'seconds' | 'hanzi' | 'pinyin' | 'onStop'>) {
  const pulse = usePulse();
  const limit = Number.isInteger(seconds) ? seconds : `khoảng ${Math.floor(seconds)}`;
  // "Ghi lại" and "Thử lại" are gone by now: the screen reader goes to what ends the recording.
  const end = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => focusForScreenReader(end.current), []);
  return (
    <View style={styles.sheet}>
      <View style={styles.titleRow} accessible accessibilityLabel={`Đang ghi âm, tối đa ${limit} giây`}>
        <Animated.View style={[styles.dot, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) }]} />
        <Text style={styles.title}>Đang ghi âm</Text>
        <Text style={styles.clock}>{recordingClock(elapsedMs)}</Text>
      </View>
      <View style={styles.meter} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {BARS.map((height, index) => (
          <Animated.View
            key={index}
            style={[styles.bar, { height: 40 * height, transform: [{ scaleY: pulse.interpolate({ inputRange: [0, 1], outputRange: index % 2 ? [1, 0.4] : [0.4, 1] }) }] }]}
          />
        ))}
      </View>
      <Text style={styles.text}>
        Đọc to <Text style={styles.han}>{hanzi}</Text>
        {pinyin ? ` (${pinyin})` : ''}. Tự dừng sau {limit} giây.
      </Text>
      <SheetButton buttonRef={end} label="Dừng ghi" hint="Đang ghi âm" icon="pause" solid onPress={onStop} />
    </View>
  );
}

type Props = {
  state: Exclude<RecorderState, 'idle'>;
  elapsedMs: number;
  seconds: number;
  hanzi: string;
  pinyin: string | null;
  onStop: () => void;
  onAgain: () => void;
  /** "Giọng mẫu": null when the phone has nothing to play it with. */
  onModel: (() => void) | null;
  onMine: () => void;
  /** Where there is a step to go on from. */
  onSkip?: () => void;
  /** The word whose tones can be checked; left out where the learner reads a sentence. */
  wordId?: number;
  takeUri?: string | null;
  /** See `ToneCheck`. */
  onOutcome?: (y: number) => void;
};

/** Q412: Android says nothing of its own; the app says why before the system asks. */
export function MicWhyDialog({ recorder }: { recorder: PracticeRecorder }) {
  return (
    <Dialog open={recorder.explaining} testID="mic-why-dialog" title="Cho phép dùng micro" onClose={() => recorder.explained(false)}>
      <Text style={styles.why}>{MIC_WHY}</Text>
      <View style={styles.whyButtons}>
        <Button label="Để sau" size="md" variant="outline" onPress={() => recorder.explained(false)} />
        <Button label="Tiếp tục" size="md" onPress={() => recorder.explained(true)} />
      </View>
    </Dialog>
  );
}

/** The sheet of a recorder; nothing while it is idle. */
export function RecorderSheet({ recorder, limitMs, ...rest }: { recorder: PracticeRecorder; limitMs: number } & Pick<Props, 'hanzi' | 'pinyin' | 'wordId' | 'onModel' | 'onSkip' | 'onOutcome'>) {
  if (recorder.state === 'idle') return null;
  return (
    <PracticeSheet
      {...rest}
      state={recorder.state}
      elapsedMs={recorder.elapsedMs}
      seconds={limitMs / 1000}
      takeUri={recorder.uri}
      onStop={() => void recorder.stop()}
      onAgain={() => void recorder.start()}
      onMine={recorder.play}
    />
  );
}

export function PracticeSheet(props: Props) {
  const { state, onAgain, wordId, takeUri } = props;
  const title = useRef<ComponentRef<typeof Text>>(null);
  // The control just used is gone: the screen reader goes to what replaced it.
  useEffect(() => (state === 'recording' ? undefined : focusForScreenReader(title.current)), [state]);
  if (state === 'recording') return <Recording {...props} />;
  const recorded = state === 'recorded';
  const check = wordId !== undefined && takeUri && mayCheckTones(props.hanzi) ? <ToneCheck key={takeUri} wordId={wordId} uri={takeUri} onOutcome={props.onOutcome} /> : null;
  const heading = recorded ? 'Đã ghi xong' : state === 'denied' ? 'Chưa có quyền dùng micro' : 'Không ghi âm được';
  return (
    <View style={styles.sheet}>
      <View style={styles.titleRow}>
        <Icon name={recorded ? 'check-circle' : 'alert-triangle'} size={20} color={recorded ? color.jade600 : color.red600} />
        <Text ref={title} accessible accessibilityRole="header" style={styles.title}>
          {heading}
        </Text>
      </View>
      <Text style={styles.text}>{recorded ? 'Nghe giọng mẫu rồi nghe bạn đọc để tự so.' : state === 'denied' ? MIC_DENIED : MIC_FAILED}</Text>
      {recorded ? (
        <>
          <View style={styles.compare}>
            {props.onModel ? <SheetButton label="Giọng mẫu" icon="volume" onPress={props.onModel} /> : null}
            <SheetButton label="Bạn đọc" icon="play" onPress={props.onMine} />
          </View>
          {check}
          <SheetButton label="Ghi lại" icon="rotate-ccw" onPress={onAgain} />
          <View style={styles.noteRow}>
            <Icon name="lock" size={14} color={semantic.textMuted} />
            <Text style={styles.note}>
              {check
                ? 'Bản ghi chỉ nằm trên máy này, trừ khi bạn bấm Chấm thanh điệu; khi đó bản ghi được gửi để chấm rồi bỏ ngay.'
                : 'Bản ghi chỉ nằm trên máy này, không gửi đi và mất khi rời màn hình.'}
            </Text>
          </View>
        </>
      ) : (
        <>
          {state === 'denied' ? <SheetButton label="Mở Cài đặt" solid onPress={() => void Linking.openSettings().catch(() => undefined)} /> : null}
          <SheetButton label="Thử lại" icon="refresh" onPress={onAgain} />
          {state === 'denied' && props.onSkip ? <SheetButton label="Bỏ qua bước này" onPress={props.onSkip} /> : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  why: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, color: semantic.textBody },
  // Wraps under large text: each button keeps its full label.
  whyButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space[2], marginTop: space[2] },
  sheet: { gap: space[3], padding: space[5], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.xl, backgroundColor: color.paper },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  title: { flexShrink: 1, fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  clock: { fontFamily: font.sansBold, fontSize: fontSize.base, fontVariant: ['tabular-nums'], color: semantic.textStrong },
  dot: { width: 12, height: 12, borderRadius: radius.pill, backgroundColor: color.red600 },
  meter: { flexDirection: 'row', alignItems: 'center', gap: space[1], height: 40 },
  bar: { flex: 1, borderRadius: 2, backgroundColor: color.red600, opacity: 0.75 },
  // A line height on the root: Android would pad the nested Han span to its font box.
  text: { fontFamily: font.sans, fontSize: fontSize.base, lineHeight: 26, color: semantic.textBody },
  han: { ...hanText },
  // Wraps at large text sizes, or "Bạn đọc" would leave the sheet.
  compare: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  button: { flexGrow: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2], paddingHorizontal: space[3], borderRadius: radius.md },
  solid: { backgroundColor: color.jade800 },
  ghost: { borderWidth: 1, borderColor: semantic.borderStrong, backgroundColor: color.paper },
  pressed: { transform: [{ translateY: 1 }] },
  buttonText: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  solidText: { color: color.paper },
  noteRow: { flexDirection: 'row', gap: space[2] },
  note: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
});

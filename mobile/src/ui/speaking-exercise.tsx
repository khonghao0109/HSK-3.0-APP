/**
 * speaking_repeat (Q531, Q533; web learner-lesson/speaking-exercise.tsx): the listening card, then one take the learner
 * replays to compare. The take never leaves the phone and is deleted with the card; the player only learns there is one.
 */
import { useEffect, useRef, type ComponentRef } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';

import { RECORD_LIMIT_MS, recordingClock, usePracticeRecorder } from '../audio/practice-recorder';
import type { PlayerExercise } from '../learn/exercise-model';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, hanText, space } from '../theme/tokens';
import { Button } from './button';
import { ListeningAudio } from './exercise-bodies';
import { Icon } from './icon';
import { MicWhyDialog } from './practice-sheet';
import { focusForScreenReader } from './screen-reader-focus';

/** Q534, word for word as the web; the recording line is Q477's. */
export const SPEAKING = {
  play: 'Phát câu mẫu',
  record: 'Ghi âm',
  stop: 'Dừng ghi',
  again: 'Ghi lại',
  mine: 'Nghe bạn đọc',
  saving: 'Đang lưu…',
  skip: 'Không nói được lúc này',
  done: 'Đã xong',
  doneText: 'Bài này không chấm điểm.',
  idle: 'Nghe câu mẫu rồi ghi âm giọng của bạn, tối đa 10 giây.',
  recording: (clock: string) => `Đang ghi âm ${clock}, tự dừng sau 10 giây.`,
  recorded: (clock: string) => `Đã ghi xong ${clock}. Bấm “Nghe bạn đọc” để tự so với câu mẫu.`,
  againFailed: 'Không ghi lại được. Bản ghi trước vẫn còn.',
  blocked: 'Không ghi âm được: ứng dụng chưa được phép dùng micro hoặc máy không có micro. Bấm “Không nói được lúc này” để học tiếp.',
  local: 'Bản ghi chỉ nằm trên máy này, không gửi đi và mất khi rời màn hình.',
} as const;

/** `blocked`: no take and no way to make one, so only the skip button is left. */
export type SpeakingStatus = 'ready' | 'blocked';

export function SpeakingExercise({
  exercise,
  locked,
  onStatus,
}: {
  exercise: Extract<PlayerExercise, { kind: 'speaking' }>;
  locked: boolean;
  onStatus: (status: SpeakingStatus) => void;
}) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const recorder = usePracticeRecorder(RECORD_LIMIT_MS.sentence, { keepOnRetry: true });
  const { state, uri, finish } = recorder;
  const recording = state === 'recording';
  const refused = state === 'denied' || state === 'failed';
  const blocked = refused && uri === null;

  useEffect(() => {
    if (state === 'recorded') onStatus('ready');
    else if (blocked) onStatus('blocked');
  }, [blocked, onStatus, state]);

  // Sent: a recording ends, and a microphone still being asked for stays shut. The ref keeps what follows quiet, and
  // a failed send from saying it all again.
  const sent = useRef(locked);
  useEffect(() => {
    sent.current = locked;
    if (locked) void finish();
  }, [finish, locked]);

  // The record button is gone: the screen reader goes to the reason.
  const reason = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => (blocked && !sent.current ? focusForScreenReader(reason.current) : undefined), [blocked]);

  const message = (elapsedMs: number) => {
    if (recording) return SPEAKING.recording(recordingClock(elapsedMs));
    if (state === 'recorded') return SPEAKING.recorded(recordingClock(elapsedMs));
    if (blocked) return SPEAKING.blocked;
    return refused ? SPEAKING.againFailed : SPEAKING.idle;
  };
  // Every 5 seconds: one a second would pile up. Announced on both systems: a live region would read each second.
  const spoken = blocked || state === 'idle' ? null : message(recording ? Math.floor(recorder.elapsedMs / 5000) * 5000 : recorder.elapsedMs);
  useEffect(() => {
    if (spoken && !sent.current) AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);

  return (
    <View style={styles.card}>
      {exercise.referenceText ? (
        <Text testID="speaking-reference" style={styles.reference}>
          {exercise.referenceText}
        </Text>
      ) : null}
      <ListeningAudio mediaId={exercise.mediaId} duration={exercise.duration} playLabel={SPEAKING.play} />
      <View style={styles.take}>
        {blocked ? null : (
          <Button
            label={recording ? SPEAKING.stop : uri ? SPEAKING.again : SPEAKING.record}
            size="md"
            variant="outline"
            style={styles.button}
            disabled={locked}
            leading={<Icon name={uri && !recording ? 'rotate-ccw' : 'mic'} size={18} color={semantic.textStrong} />}
            onPress={() => void (recording ? recorder.stop() : recorder.start())}
          />
        )}
        {uri && !recording ? (
          <Button label={SPEAKING.mine} size="md" variant="outline" style={styles.button} leading={<Icon name="play" size={18} color={semantic.textStrong} />} onPress={recorder.play} />
        ) : null}
      </View>
      <Text ref={reason} testID="speaking-status" style={styles.status}>
        {locked && state !== 'recorded' ? '' : message(recorder.elapsedMs)}
      </Text>
      {blocked ? null : (
        <View style={styles.note}>
          <Icon name="lock" size={14} color={semantic.textMuted} />
          <Text style={styles.noteText}>{SPEAKING.local}</Text>
        </View>
      )}
      <MicWhyDialog recorder={recorder} />
    </View>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  card: { gap: space[3] },
  reference: { ...hanText, fontSize: fontSize.xl, color: semantic.textStrong },
  // Wraps under large text: each button keeps its full label.
  take: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  button: { flexGrow: 1 },
  status: { fontFamily: font.sans, fontSize: fontSize.md, lineHeight: 22, fontVariant: ['tabular-nums'], color: semantic.textStrong },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space[2] },
  noteText: { flex: 1, fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
}));

import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatTimer } from '../exam/exam-clock';
import type { SectionAudio, SectionAudioPhase } from '../exam/use-section-audio';
import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, space } from '../theme/tokens';
import { Button } from './button';
import { Icon } from './icon';
import { ProgressBar } from './progress';
import { useAnnounce } from './use-announce';

// Web exam-section-audio.tsx, without its browser-autoplay state.
const STATUS: Record<Exclude<SectionAudioPhase, 'idle'>, string> = {
  loading: 'Đang tải phần nghe…',
  playing: 'Đang phát phần nghe',
  ended: 'Phần nghe đã kết thúc',
  error: 'Không tải được âm thanh.',
};

/**
 * The Listening bar of the exam room (Q387), pinned by the screen at its bottom edge: what the
 * section audio is doing and how much of it is left. It has no pause, seek, replay or speed control;
 * "Thử lại" exists only when the sound could not be loaded.
 */
export function ExamListeningBar({ title, phase, remainingSeconds, positionRatio, onRetry }: Omit<SectionAudio, 'retry'> & { title: string; onRetry: () => void }) {
  const styles = useStyles();
  const { semantic } = useTheme();
  const insets = useSafeAreaInsets();
  const status = phase === 'idle' ? null : STATUS[phase];
  useAnnounce(status);
  if (status === null) return null;
  return (
    <View accessibilityLabel={`Âm thanh ${title}`} style={[styles.bar, { paddingBottom: space[2] + insets.bottom }]}>
      <View style={styles.row}>
        <Icon name="volume" size={20} color={semantic.textStrong} />
        <Text style={[styles.status, phase === 'error' && styles.error]}>
          {status}
        </Text>
        {/* Not announced: only the status is; a ticking clock read out every second is noise. */}
        {remainingSeconds !== null && phase !== 'ended' ? <Text style={styles.time}>{`Còn lại ${formatTimer(remainingSeconds)}`}</Text> : null}
        {phase === 'error' ? <Button label="Thử lại" variant="outline" size="md" onPress={onRetry} /> : null}
      </View>
      {positionRatio !== null ? <ProgressBar label="Vị trí phần nghe" value={Math.round(positionRatio * 100)} /> : null}
    </View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  bar: {
    gap: space[2],
    paddingTop: space[2],
    paddingHorizontal: space[4],
    borderTopWidth: 1,
    borderTopColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
  },
  // Wraps under large text instead of squeezing the status.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  status: { flexGrow: 1, flexShrink: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  error: { color: color.alertErrorText },
  time: { fontFamily: font.sansMedium, fontSize: fontSize.sm, color: semantic.textBody, fontVariant: ['tabular-nums'] },
}));

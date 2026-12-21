/** The verdict under an answered question (practice mockups `.ex-fb`, vocabulary drills `.g-fb`). */
import { Animated, Text, View } from 'react-native';

import { makeStyles, useTheme } from '../theme/theme';
import { font, fontSize, motion, radius, space } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { between, useEntrance, useShake } from './use-motion';

export type FeedbackTone = 'right' | 'wrong' | 'neutral';

const ICON: Record<FeedbackTone, IconName> = { right: 'check-circle', wrong: 'x', neutral: 'check-circle-line' };
// Web vocabulary unit `.g-fb` (learner-lesson-units.css): one ink per tone, the wrong icon circled.
const UNIT_ICON: Record<FeedbackTone, IconName> = { ...ICON, wrong: 'x-circle' };

type Props = { tone: FeedbackTone; title: string; text?: string | null; answer?: string | null; unit?: boolean };

export function FeedbackCard({ tone, title, text, answer, unit = false }: Props) {
  const styles = useStyles();
  const { color, semantic } = useTheme();
  const INK: Record<FeedbackTone, string> = { right: color.jade600, wrong: color.red600, neutral: semantic.textStrong };
  const UNIT_INK: Record<FeedbackTone, string> = { right: color.jade800, wrong: color.alertErrorText, neutral: semantic.textStrong };
  // Rises in; a right verdict's icon pops, a wrong card shakes (web `mo-feedback`, `mt-shake`).
  const rise = useEntrance({ duration: motion.base });
  const pop = useEntrance({ duration: motion.fast, delay: motion.iconDelay });
  const shake = useShake(tone === 'wrong' ? 1 : 0, { distance: 4, duration: motion.base });
  const ink = unit ? { color: UNIT_INK[tone] } : null;
  return (
    <Animated.View
      testID="feedback-card"
      style={[
        styles.card,
        tone === 'wrong' && styles.wrong,
        unit && styles.unit,
        unit && tone === 'right' && styles.unitRight,
        tone === 'neutral' && styles.neutral,
        { opacity: rise, transform: [{ translateY: between(rise, motion.rise, 0) }, { translateX: shake }] },
      ]}
    >
      <Animated.View testID="feedback-icon" style={tone === 'right' && { opacity: pop, transform: [{ scale: between(pop, 0.9, 1) }] }}>
        <Icon name={(unit ? UNIT_ICON : ICON)[tone]} size={28} color={(unit ? UNIT_INK : INK)[tone]} />
      </Animated.View>
      <View style={styles.body}>
        <Text style={[styles.title, tone === 'wrong' && styles.titleWrong, tone === 'neutral' && styles.titleNeutral, unit && styles.unitTitle, ink]}>{title}</Text>
        {text ? <Text style={[styles.text, unit && styles.unitText]}>{text}</Text> : null}
        {answer ? <Text style={styles.answer}>{answer}</Text> : null}
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles(({ color, semantic }) => ({
  card: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], borderWidth: 1, borderColor: semantic.borderDefault, borderRadius: radius.md, backgroundColor: semantic.surfaceFaint },
  wrong: { borderColor: color.alertErrorBorder, backgroundColor: color.red100 },
  neutral: { borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  body: { flex: 1 },
  title: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textBrand },
  titleWrong: { color: color.red800 },
  titleNeutral: { color: semantic.textStrong },
  text: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textStrong },
  answer: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  unit: { padding: space[4], borderRadius: radius.lg },
  unitRight: { borderColor: color.jade200, backgroundColor: color.jade50 },
  unitTitle: { fontSize: fontSize.lg },
  unitText: { marginTop: 2, color: semantic.textBody },
}));

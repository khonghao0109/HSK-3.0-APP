/** The verdict under an answered question (practice mockups `.ex-fb`, vocabulary drills `.g-fb`). */
import { StyleSheet, Text, View } from 'react-native';

import { color, font, fontSize, radius, semantic, space } from '../theme/tokens';
import { Icon, type IconName } from './icon';

export type FeedbackTone = 'right' | 'wrong' | 'neutral';

const ICON: Record<FeedbackTone, IconName> = { right: 'check-circle', wrong: 'x', neutral: 'check-circle-line' };
const INK: Record<FeedbackTone, string> = { right: color.jade600, wrong: color.red600, neutral: semantic.textStrong };
// Web vocabulary unit `.g-fb` (learner-lesson-units.css): one ink per tone, the wrong icon circled.
const UNIT_ICON: Record<FeedbackTone, IconName> = { ...ICON, wrong: 'x-circle' };
const UNIT_INK: Record<FeedbackTone, string> = { right: color.jade800, wrong: color.alertErrorText, neutral: semantic.textStrong };

type Props = { tone: FeedbackTone; title: string; text?: string | null; answer?: string | null; unit?: boolean };

export function FeedbackCard({ tone, title, text, answer, unit = false }: Props) {
  const ink = unit ? { color: UNIT_INK[tone] } : null;
  return (
    <View testID="feedback-card" style={[styles.card, tone === 'wrong' && styles.wrong, unit && styles.unit, unit && tone === 'right' && styles.unitRight, tone === 'neutral' && styles.neutral]}>
      <Icon name={(unit ? UNIT_ICON : ICON)[tone]} size={28} color={(unit ? UNIT_INK : INK)[tone]} />
      <View style={styles.body}>
        <Text style={[styles.title, tone === 'wrong' && styles.titleWrong, tone === 'neutral' && styles.titleNeutral, unit && styles.unitTitle, ink]}>{title}</Text>
        {text ? <Text style={[styles.text, unit && styles.unitText]}>{text}</Text> : null}
        {answer ? <Text style={styles.answer}>{answer}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], borderWidth: 1, borderColor: '#e3ead8', borderRadius: radius.md, backgroundColor: '#f2f6ea' },
  wrong: { borderColor: color.alertErrorBorder, backgroundColor: color.red100 },
  neutral: { borderColor: semantic.borderDefault, backgroundColor: color.paper },
  body: { flex: 1 },
  title: { fontFamily: font.sansBold, fontSize: fontSize.md, color: '#0f6b4c' },
  titleWrong: { color: color.red800 },
  titleNeutral: { color: semantic.textStrong },
  text: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textStrong },
  answer: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: semantic.textStrong },
  unit: { padding: space[4], borderRadius: radius.lg },
  unitRight: { borderColor: color.jade200, backgroundColor: color.jade50 },
  unitTitle: { fontSize: fontSize.lg },
  unitText: { marginTop: 2, color: semantic.textBody },
});

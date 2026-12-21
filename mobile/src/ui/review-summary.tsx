/** The end of a session (review-complete.html; copy and extras as the web, PO 07/12/2026; Q263, Q278). */
import { useEffect, useRef, type ComponentRef } from 'react';
import { Animated, Text, View } from 'react-native';

import type { ReviewSummary } from '../api/review-contract';
import { formatDuration, retentionText } from '../review/review-model';
import type { ForgottenCard } from '../review/use-review-session';
import { makeStyles } from '../theme/theme';
import { font, hanText, motion, space } from '../theme/tokens';
import { DoneButton, DoneScreen } from './done-screen';
import { useLargeText } from './dictionary-bar';
import { focusForScreenReader } from './screen-reader-focus';
import { between, useEntrance } from './use-motion';

export function ReviewSummaryScreen({
  summary,
  forgotten,
  onBack,
  onRetry,
}: {
  summary: ReviewSummary;
  forgotten: ForgottenCard[];
  onBack: () => void;
  /** null when no card was graded `again` (Q278). */
  onRetry: (() => void) | null;
}) {
  const styles = useStyles();
  const large = useLargeText();
  // Q394, Q430: it only fades in, no celebration. Not from 0: iOS hides that from VoiceOver, and the title takes its focus at once.
  const shown = useEntrance({ duration: motion.slow });
  const total = summary.remembered + summary.forgot;
  // Web: only a list that accounts for every forgotten card (a resumed session cannot).
  const listed = summary.forgot > 0 && forgotten.length === summary.forgot;
  const heading = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => focusForScreenReader(heading.current), []);
  return (
    <DoneScreen>
      <Animated.View testID="review-summary" style={[styles.all, { opacity: between(shown, 0.02, 1) }]}>
        <Text ref={heading} style={styles.kicker}>
          Đã hoàn thành phiên ôn tập
        </Text>
        <Text accessibilityRole="header" style={styles.title}>
          Ôn tập hôm nay
        </Text>
        <View style={[styles.stats, large && styles.statsLarge]}>
          {(
            [
              ['Thẻ đã ôn', total],
              ['Nhớ', summary.remembered],
              ['Chưa nhớ', summary.forgot],
            ] as const
          ).map(([name, value]) => (
            <View key={name} accessible accessibilityLabel={`${name}: ${value} thẻ`} style={[styles.stat, large && styles.statLarge]}>
              <Text style={styles.statName}>{name}</Text>
              <Text style={styles.statValue}>{value}</Text>
              <Text style={styles.statName}>thẻ</Text>
            </View>
          ))}
        </View>
        <Text style={styles.meta}>{`Tỷ lệ ghi nhớ ${retentionText(summary.retentionPercent)} · Thời gian ${formatDuration(summary.totalDurationMs)}`}</Text>
        {listed ? (
          <View style={styles.list}>
            <Text accessibilityRole="header" style={styles.listTitle}>{`${summary.forgot} thẻ chưa nhớ`}</Text>
            {forgotten.map((card) => (
              <View key={card.cardId} accessible accessibilityLabel={`${card.hanzi}, ${card.pinyin} · ${card.meaning}`} style={styles.row}>
                <Text style={styles.rowHanzi}>{card.hanzi}</Text>
                <Text style={styles.rowMeta}>{`${card.pinyin} · ${card.meaning}`}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View style={[styles.actions, large && styles.actionsLarge]}>
          <DoneButton label="Về Ôn tập" light={onRetry !== null} grow={large ? undefined : 164.8} onPress={onBack} />
          {onRetry ? <DoneButton label="Ôn lại thẻ chưa nhớ" trailing="rotate-ccw" grow={large ? undefined : 187.8} onPress={onRetry} /> : null}
        </View>
        <Text style={styles.note}>Phiên ôn không cộng XP hay huy hiệu. Thẻ chưa nhớ sẽ quay lại sớm hơn.</Text>
      </Animated.View>
    </DoneScreen>
  );
}

const useStyles = makeStyles(({ card, semantic }) => ({
  all: { gap: space[3] },
  kicker: { fontFamily: font.sansSemiBold, fontSize: 13, color: semantic.textBrand, textAlign: 'center' },
  title: { fontFamily: font.sansBold, fontSize: 19.5, color: semantic.textStrong, textAlign: 'center' },
  stats: { flexDirection: 'row', gap: space[2], marginTop: space[2] },
  statsLarge: { flexDirection: 'column' },
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 12, paddingHorizontal: 4, borderRadius: 12, ...card },
  statLarge: { flex: 0 },
  statName: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted, textAlign: 'center' },
  statValue: { fontFamily: font.sansBold, fontSize: 24, color: semantic.textBrand },
  meta: { fontFamily: font.sans, fontSize: 13, color: semantic.textMuted, textAlign: 'center' },
  list: { gap: space[2] },
  listTitle: { fontFamily: font.sansSemiBold, fontSize: 15, color: semantic.textStrong },
  row: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[2], paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: 12, ...card },
  rowHanzi: { ...hanText, fontSize: 18.4, color: semantic.textStrong },
  rowMeta: { flexShrink: 1, fontFamily: font.sans, fontSize: 13, color: semantic.textMuted, textAlign: 'right' },
  actions: { flexDirection: 'row', gap: 12.4, marginTop: space[3] },
  actionsLarge: { flexDirection: 'column' },
  note: { fontFamily: font.sans, fontSize: 12, color: semantic.textMuted, textAlign: 'center' },
}));

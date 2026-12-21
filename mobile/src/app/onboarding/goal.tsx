import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { requestJson } from '../../api/client';
import { parseCurrentGoal, parseLevels } from '../../api/onboarding-contract';
import { useResource } from '../../learn/use-resource';
import { OnboardingFrame, useObStyles } from '../../onboarding/frame';
import { BANDS, isPurpose, levelForBand, offeredBand, PURPOSES } from '../../onboarding/goal-model';
import { RadioCard } from '../../onboarding/option';
import { makeStyles, useTheme } from '../../theme/theme';
import { font, fontSize } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { Rise } from '../../ui/rise';
import { ScreenState } from '../../ui/screen-state';

/** onboarding-goal.html (step 2/5): purpose + target band; saved together on the plan step. */
export default function OnboardingGoal() {
  const obStyles = useObStyles();
  const styles = useStyles();
  const { semantic } = useTheme();
  const params = useLocalSearchParams<{ purpose?: string; band?: string; notice?: string }>();
  const { data, status, retry } = useResource(async (s) => ({
    // Q503: only levels with lessons.
    levels: await requestJson(s, '/onboarding/levels', parseLevels),
    goal: await requestJson(s, '/onboarding/goals/current', parseCurrentGoal),
  }));
  const [purpose, setPurpose] = useState<string | null>(null);
  const [band, setBand] = useState<number | null>(null);

  const chosenPurpose =
    purpose ?? (isPurpose(params.purpose) ? params.purpose : null) ?? data?.goal?.learningPurpose ?? 'communication';
  const bands = BANDS.filter((b) => data && levelForBand(data.levels, b.band) !== null);
  const preset = (Number(params.band) || null) ?? data?.goal?.targetBand ?? 3;
  const wanted = band ?? preset;
  // HSK 7–9 is one card (band 7), but a saved band 8 or 9 stays the learner's own.
  const cardOf = (b: number) => Math.min(b, 7);
  // Back from the plan step the URL holds the last choice, so ask the goal too.
  const bandOf = (card: number) => [preset, data?.goal?.targetBand].find((b) => b !== undefined && cardOf(b) === card) ?? card;
  const chosenBand =
    data && levelForBand(data.levels, wanted)
      ? wanted
      : offeredBand(
          bands.map((b) => b.band),
          wanted,
        );

  return (
    <OnboardingFrame
      step={2}
      back="/onboarding/course"
      title="Mục tiêu học tập của bạn là gì?"
      subtitle="Chọn mục tiêu phù hợp để chúng tôi đề xuất lộ trình tốt nhất"
      footer={
        data ? (
          <Button
            label="Tiếp tục"
            disabled={!levelForBand(data.levels, chosenBand)}
            onPress={() => router.replace(`/onboarding/plan?purpose=${chosenPurpose}&band=${chosenBand}`)}
          />
        ) : null
      }
    >
      {!data ? (
        <ScreenState status={status} onRetry={retry} />
      ) : (
        <>
          <Rise index={1}>
            {params.notice === 'content_unavailable' ? (
              <View style={obStyles.note} accessibilityRole="alert" accessible>
                <Icon name="info" size={18} color={semantic.textMuted} />
                <Text style={obStyles.noteText}>Cấp độ bạn chọn hiện chưa có bài học. Hãy chọn cấp độ khác.</Text>
              </View>
            ) : null}
            <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Mục tiêu học tập">
              {PURPOSES.map((p) => (
                <RadioCard
                  key={p.value}
                  label={p.label}
                  selected={p.value === chosenPurpose}
                  onPress={() => setPurpose(p.value)}
                  style={styles.purpose}
                >
                  <Text style={styles.purposeText}>{p.label}</Text>
                </RadioCard>
              ))}
            </View>
          </Rise>
          <Rise index={2}>
            <Text accessibilityRole="header" style={obStyles.h2}>
              Bạn muốn đạt trình độ HSK nào?
            </Text>
            <Text style={styles.hint}>Chọn cấp độ mục tiêu</Text>
            <View style={styles.bands} accessibilityRole="radiogroup" accessibilityLabel="Cấp độ mục tiêu">
              {bands.map((b) => (
                <RadioCard key={b.band} label={`${b.label}, ${b.words}`} selected={b.band === cardOf(chosenBand)} onPress={() => setBand(bandOf(b.band))}>
                  <View style={styles.bandRow}>
                    <Text style={styles.bandLabel}>{b.label}</Text>
                    <Text style={styles.bandWords}>{b.words}</Text>
                  </View>
                </RadioCard>
              ))}
            </View>
          </Rise>
        </>
      )}
    </OnboardingFrame>
  );
}

const useStyles = makeStyles(({ semantic }) => ({
  grid: { marginTop: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  purpose: { width: '47%', alignItems: 'center' },
  purposeText: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  hint: { marginTop: 4, fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  bands: { marginTop: 14, gap: 10 },
  bandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  bandLabel: { fontFamily: font.sansBold, fontSize: fontSize.base, color: semantic.textStrong },
  bandWords: { flexShrink: 1, textAlign: 'right', fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
}));

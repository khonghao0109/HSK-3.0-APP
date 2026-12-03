import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { requestJson } from '../../api/client';
import { parseCurrentGoal, parseLevels } from '../../api/onboarding-contract';
import { useResource } from '../../learn/use-resource';
import { OnboardingFrame, obStyles } from '../../onboarding/frame';
import { BANDS, isPurpose, levelForBand, PURPOSES } from '../../onboarding/goal-model';
import { RadioCard } from '../../onboarding/option';
import { color, font, fontSize, semantic } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { ScreenState } from '../../ui/screen-state';

/** onboarding-goal.html (step 2/5): purpose + target band; saved together on the plan step. */
export default function OnboardingGoal() {
  const params = useLocalSearchParams<{ purpose?: string; band?: string; notice?: string }>();
  const { data, status, retry } = useResource(async (s) => ({
    levels: await requestJson(s, '/levels', parseLevels),
    goal: await requestJson(s, '/onboarding/goals/current', parseCurrentGoal),
  }));
  const [purpose, setPurpose] = useState<string | null>(null);
  const [band, setBand] = useState<number | null>(null);

  const chosenPurpose =
    purpose ?? (isPurpose(params.purpose) ? params.purpose : null) ?? data?.goal?.learningPurpose ?? 'communication';
  const chosenBand = band ?? (Number(params.band) || null) ?? data?.goal?.targetBand ?? 3;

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
          <Text accessibilityRole="header" style={obStyles.h2}>
            Bạn muốn đạt trình độ HSK nào?
          </Text>
          <Text style={styles.hint}>Chọn cấp độ mục tiêu</Text>
          <View style={styles.bands} accessibilityRole="radiogroup" accessibilityLabel="Cấp độ mục tiêu">
            {BANDS.map((b) => {
              const open = levelForBand(data.levels, b.band) !== null;
              return (
                <RadioCard
                  key={b.band}
                  label={open ? `${b.label}, ${b.words}` : `HSK ${b.band} chưa mở. Hãy chọn cấp độ khác.`}
                  selected={b.band === chosenBand}
                  disabled={!open}
                  onPress={() => setBand(b.band)}
                >
                  <View style={styles.bandRow}>
                    <Text style={styles.bandLabel}>{b.label}</Text>
                    <Text style={styles.bandWords}>{open ? b.words : 'Chưa mở'}</Text>
                  </View>
                </RadioCard>
              );
            })}
          </View>
        </>
      )}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  grid: { marginTop: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  purpose: { width: '47%', alignItems: 'center' },
  purposeText: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: color.navy900 },
  hint: { marginTop: 4, fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  bands: { marginTop: 14, gap: 10 },
  bandRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  bandLabel: { fontFamily: font.sansBold, fontSize: fontSize.base, color: color.navy900 },
  bandWords: { flexShrink: 1, textAlign: 'right', fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
});

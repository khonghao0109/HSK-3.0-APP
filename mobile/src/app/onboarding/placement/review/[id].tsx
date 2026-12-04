/**
 * Every answered question of a completed placement, one under the other (Q378; behaviour and words
 * of the web review). There is no placement review mockup: the marks follow the exam review.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { PlacementReview } from '../../../../api/placement-result-contract';
import { resetTo } from '../../../../auth/reset-stack';
import type { AuthSession } from '../../../../auth/session';
import { useResource } from '../../../../learn/use-resource';
import { placementFailure, placementReview } from '../../../../placement/placement-api';
import { color, font, fontSize, MIN_TOUCH, radius, semantic, space } from '../../../../theme/tokens';
import { Button } from '../../../../ui/button';
import { Icon } from '../../../../ui/icon';
import { PlacementReviewCard } from '../../../../ui/placement-review-card';
import { ScreenState, StateBlock } from '../../../../ui/screen-state';

const BACK = 'Quay lại kết quả';
const MISSING = 'Không tìm thấy bài xếp trình độ này.';

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/onboarding/placement/result');
}

type Loaded = { review: PlacementReview } | { review: null; why: 'missing' | 'open' };

async function load(session: AuthSession, id: number | null): Promise<Loaded> {
  if (id === null) return { review: null, why: 'missing' };
  try {
    return { review: await placementReview(session, id) };
  } catch (error) {
    const { reason, code } = placementFailure(error);
    if (reason === 'unavailable') return { review: null, why: 'missing' };
    // No key is ever shown before the end.
    if (code === 'PLACEMENT_NOT_COMPLETED') return { review: null, why: 'open' };
    throw error;
  }
}

export default function PlacementReviewScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = /^[1-9]\d{0,9}$/u.test(params.id ?? '') ? Number(params.id) : null;
  const { data, status, retry } = useResource((session) => load(session, id));
  const open = data?.review === null && data.why === 'open';

  useEffect(() => {
    if (open) resetTo('/home');
  }, [open]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel={BACK} onPress={leave} style={styles.back}>
          <Icon name="arrow-left" size={24} color={color.navy900} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>
          Xem lại từng câu
        </Text>
        <View style={styles.back} />
      </View>
      {data?.review ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.summary}>{`Bạn trả lời đúng ${data.review.items.filter((item) => item.isCorrect).length}/${data.review.items.length} câu.`}</Text>
          {data.review.items.map((item) => (
            <PlacementReviewCard key={item.index} item={item} />
          ))}
          <Button label={BACK} size="md" variant="outline" onPress={leave} />
        </ScrollView>
      ) : data && !open ? (
        <StateBlock icon="help-circle" text={MISSING}>
          <Button label="Về trang chủ" onPress={() => resetTo('/home')} />
        </StateBlock>
      ) : (
        <ScreenState status={status} onRetry={retry} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[2], minHeight: 56 },
  back: { width: MIN_TOUCH, minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontFamily: font.sansSemiBold, fontSize: fontSize.lg, color: color.navy900, textAlign: 'center' },
  content: { padding: space[4], paddingTop: space[2], gap: space[3], width: '100%', maxWidth: 480, alignSelf: 'center' },
  summary: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: color.stone700, borderRadius: radius.sm },
});

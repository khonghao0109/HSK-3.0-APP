/**
 * Every answered question of a completed placement, one under the other (Q378; behaviour and words
 * of the web review). There is no placement review mockup: the marks follow the exam review.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { PlacementReview } from '../../../../api/placement-result-contract';
import { resetTo } from '../../../../auth/reset-stack';
import type { AuthSession } from '../../../../auth/session';
import { useResource } from '../../../../learn/use-resource';
import { placementFailure, placementReview } from '../../../../placement/placement-api';
import { makeStyles } from '../../../../theme/theme';
import { font, fontSize, space } from '../../../../theme/tokens';
import { AppBar } from '../../../../ui/app-bar';
import { Button } from '../../../../ui/button';
import { PlacementReviewCard } from '../../../../ui/placement-review-card';
import { Rise } from '../../../../ui/rise';
import { ScreenState, StateBlock } from '../../../../ui/screen-state';

const BACK = 'Quay lại kết quả';
const RESULT = '/onboarding/placement/result';
const MISSING = 'Không tìm thấy bài xếp trình độ này.';

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace(RESULT);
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
  const styles = useStyles();
  const params = useLocalSearchParams<{ id: string }>();
  const id = /^[1-9]\d{0,9}$/u.test(params.id ?? '') ? Number(params.id) : null;
  const { data, status, retry } = useResource((session) => load(session, id));
  const open = data?.review === null && data.why === 'open';

  useEffect(() => {
    if (open) resetTo('/home');
  }, [open]);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <AppBar title="Xem lại từng câu" backLabel={BACK} fallback={RESULT} />
      {data?.review ? (
        <ScrollView contentContainerStyle={styles.content}>
          <Rise>
            <Text style={styles.summary}>{`Bạn trả lời đúng ${data.review.items.filter((item) => item.isCorrect).length}/${data.review.items.length} câu.`}</Text>
          </Rise>
          <Rise index={1} style={styles.cards}>
            {data.review.items.map((item) => (
              <PlacementReviewCard key={item.index} item={item} />
            ))}
            <Button label={BACK} size="md" variant="outline" style={styles.edge} onPress={leave} />
          </Rise>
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

const useStyles = makeStyles(({ semantic }) => ({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  content: { padding: space[4], paddingTop: space[3], gap: space[3], width: '100%', maxWidth: 480, alignSelf: 'center' },
  summary: { fontFamily: font.sansMedium, fontSize: fontSize.md, color: semantic.textMuted },
  // Q548: the edge of a control is 3:1.
  edge: { borderColor: semantic.borderControl },
  cards: { gap: space[3] },
}));

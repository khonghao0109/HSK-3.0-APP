/**
 * "Xếp trình độ" in Hồ sơ, for every course (spec §1.1, Q374): the way back for whoever chose
 * "Làm sau". The profile mockup has no placement row, so these are plain settings rows (web).
 */
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { isConsentRequired, requestJson } from '../api/client';
import { parseOnboardingStatus } from '../api/onboarding-contract';
import type { PlacementView } from '../api/placement-contract';
import type { PlacementResult } from '../api/placement-result-contract';
import type { AuthSession } from '../auth/session';
import { useRefocus } from '../learn/use-refocus';
import { useResource } from '../learn/use-resource';
import { currentPlacement, latestPlacementResult } from '../placement/placement-api';
import { resultSummary } from '../placement/placement-result-model';
import { color, font, fontSize, radius, semantic, space } from '../theme/tokens';
import { Icon, type IconName } from './icon';

const LENGTH = '~15 phút · tối đa 20 câu';

type Rows = { current: PlacementView | null; latest: PlacementResult | null };
const NOTHING: Rows = { current: null, latest: null };

/** Each row stands on its own read: one that fails keeps what it said before. Consent goes to the gate. */
const otherwise =
  <T,>(before: T) =>
  (error: unknown): T => {
    if (isConsentRequired(error)) throw error;
    return before;
  };

async function load(session: AuthSession, before: Rows): Promise<Rows | null> {
  const status = await requestJson(session, '/onboarding/status', parseOnboardingStatus);
  if (!status.placementEnabled) return null;
  const [current, latest] = await Promise.all([
    currentPlacement(session).catch(otherwise(before.current)),
    latestPlacementResult(session).catch(otherwise(before.latest)),
  ]);
  return { current, latest };
}

export function PlacementProfileSection() {
  // The rows on screen, for the read that has to keep one of them.
  const last = useRef(NOTHING);
  const { data, retry } = useResource((session) => load(session, last.current));
  useEffect(() => {
    last.current = data ?? NOTHING;
  }, [data]);
  // A test taken or left on another screen changes the rows.
  useRefocus(retry);
  if (!data) return null;
  const { current, latest } = data;
  const test = () => router.push('/onboarding/placement/test');

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>
        Xếp trình độ
      </Text>
      <View style={styles.card}>
        {current ? (
          <Row icon="clipboard-check" title="Tiếp tục bài đang làm" detail={`Đã trả lời ${current.answeredCount} câu · tối đa ${current.maxQuestions} câu`} onPress={test} />
        ) : (
          <Row icon="clipboard-check" title={latest ? 'Làm lại bài xếp trình độ' : 'Làm bài xếp trình độ'} detail={LENGTH} onPress={test} />
        )}
        {latest ? <Row icon="award" title="Xem kết quả" detail={resultSummary(latest)} onPress={() => router.push('/onboarding/placement/result')} divided /> : null}
      </View>
    </View>
  );
}

/** A settings row of Hồ sơ; `danger` is the web's red row (Xoá tài khoản). */
export function Row({ icon, title, detail, onPress, divided, danger }: { icon: IconName; title: string; detail: string; onPress: () => void; divided?: boolean; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`} onPress={onPress} style={[styles.row, divided && styles.divided]}>
      <Icon name={icon} size={22} color={danger ? color.red700 : color.jade800} />
      <View style={styles.text}>
        <Text style={[styles.title, danger && styles.danger]}>{title}</Text>
        <Text style={styles.detail}>{detail}</Text>
      </View>
      <Icon name="chevron-right" size={20} color={color.stone500} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: space[2] },
  heading: { fontFamily: font.sansBold, fontSize: fontSize.base, color: color.navy900 },
  card: { borderRadius: radius.lg, borderWidth: 1, borderColor: semantic.borderDefault, backgroundColor: semantic.surfaceCard },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3], minHeight: 64, paddingVertical: space[3], paddingHorizontal: space[4] },
  divided: { borderTopWidth: 1, borderTopColor: semantic.borderDefault },
  text: { flex: 1, gap: 2 },
  title: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: color.navy900 },
  danger: { color: color.red700 },
  detail: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 18, color: semantic.textMuted },
});

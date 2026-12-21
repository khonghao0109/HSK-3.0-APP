/**
 * The optional placement step after the plan (steps 4/5 and 5/5; mockups
 * onboarding-placement-choice/confirm.html, behaviour of web placement-choice, Q362, Q374, Q382).
 */
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { BackHandler, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { requestJson } from '../../../api/client';
import { makeStyles, useTheme } from '../../../theme/theme';
import { parseCurrentGoal, parseOnboardingStatus } from '../../../api/onboarding-contract';
import { OnboardingFrame } from '../../../onboarding/frame';
import { RadioCard } from '../../../onboarding/option';
import { useResource } from '../../../learn/use-resource';
import { font, fontSize, MIN_TOUCH, radius, space } from '../../../theme/tokens';
import { Button } from '../../../ui/button';
import { Icon, type IconName } from '../../../ui/icon';
import { Rise } from '../../../ui/rise';
import { ScreenState } from '../../../ui/screen-state';
import { focusForScreenReader } from '../../../ui/screen-reader-focus';

const TEST_TITLE = 'Làm bài xếp trình độ';
/** Q382: the other card names the level of the plan just made. */
const planTitle = (band: number) => `Lộ trình HSK ${band}`;

type Choice = 'placement' | 'plan';

export default function OnboardingPlacement() {
  const styles = useStyles();
  const { semantic } = useTheme();
  const { data, status, retry } = useResource(async (session) => {
    const [state, goal] = await Promise.all([
      requestJson(session, '/onboarding/status', parseOnboardingStatus),
      requestJson(session, '/onboarding/goals/current', parseCurrentGoal),
    ]);
    return { goal: state.placementAvailable ? goal : null };
  });
  const goal = data?.goal ?? null;
  const [choice, setChoice] = useState<Choice>('placement');
  const [confirming, setConfirming] = useState(false);
  const title = useRef<ComponentRef<typeof Text>>(null);
  const shown = useRef(false);

  // Not offered (any more) or no goal: on with the plan.
  useEffect(() => {
    if (data && !data.goal) router.replace('/home');
  }, [data]);

  // The two steps share one screen: the screen reader goes to the new title.
  useEffect(() => {
    if (!shown.current) {
      shown.current = true;
      return;
    }
    return focusForScreenReader(title.current);
  }, [confirming]);

  useFocusEffect(
    useCallback(() => {
      if (!confirming) return undefined;
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        setConfirming(false);
        return true;
      });
      return () => back.remove();
    }, [confirming]),
  );

  const later = () => router.replace('/home');

  if (!goal) {
    // Loaded and not offered: the effect above is leaving.
    if (data) return null;
    return (
      <SafeAreaView style={styles.waiting}>
        <StatusBar style="auto" />
        <ScreenState status={status} onRetry={retry} />
        <TextLink label="Làm sau" accent onPress={later} />
      </SafeAreaView>
    );
  }

  const band = goal.targetBand;
  const start = `Bắt đầu học HSK ${band}`;

  if (confirming) {
    return (
      // A step of its own: from its top, its parts rising in turn.
      <OnboardingFrame
        key="confirm"
        step={5}
        titleRef={title}
        back={() => setConfirming(false)}
        title="Sẵn sàng bắt đầu!"
        subtitle="Đây là lựa chọn của bạn. Bạn có thể đổi lại bất cứ lúc nào trong Hồ sơ."
        footer={
          <View style={styles.footer}>
            <Button label="Làm bài ngay" trailing="arrow-right" onPress={() => router.replace('/onboarding/placement/test')} />
            <TextLink label="Quay lại" onPress={() => setConfirming(false)} />
            <TextLink label={`Học lộ trình HSK ${band} thay vì làm bài`} accent onPress={later} />
          </View>
        }
      >
        <Rise index={1}>
          <View style={styles.summary} accessible>
            <View style={styles.summaryIcon}>
              <Icon name="clipboard-check" size={24} color={semantic.textBrand} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.summaryLabel}>Lựa chọn của bạn</Text>
              <Text style={styles.summaryValue}>Làm bài xếp trình độ (~15 phút, tối đa 20 câu)</Text>
            </View>
          </View>
          <View style={styles.info} accessible>
            <Icon name="info" size={25.6} color={semantic.textSubtle} />
            <View style={styles.flex}>
              <Text style={styles.infoTitle}>Điều gì xảy ra tiếp theo?</Text>
              <Text style={styles.infoText}>
                Bạn làm tối đa 20 câu ngắn để Hán Lộ ước lượng trình độ, sau đó mở lộ trình HSK phù hợp. Bài kiểm tra không tính điểm đạt/chưa đạt.
              </Text>
            </View>
          </View>
        </Rise>
        <Rise index={2}>
          <Tip icon="clock" text={`Nếu đổi ý, bạn có thể học theo lộ trình HSK ${band} ngay và làm bài xếp trình độ sau trong Hồ sơ.`} />
        </Rise>
      </OnboardingFrame>
    );
  }

  return (
    <OnboardingFrame
      step={4}
      titleRef={title}
      back={`/onboarding/plan?purpose=${goal.learningPurpose ?? 'communication'}&band=${band}`}
      title="Bạn muốn bắt đầu thế nào?"
      subtitle="Chọn một lối vào phù hợp. Bạn có thể đổi lựa chọn sau trong Hồ sơ."
      footer={
        <View style={styles.footer}>
          {choice === 'placement' ? (
            <Button label="Tiếp tục" onPress={() => setConfirming(true)} />
          ) : (
            <Button label={start} onPress={later} />
          )}
          <TextLink label="Làm sau" accent onPress={later} />
        </View>
      }
    >
      <Rise index={1}>
        <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Chọn cách bắt đầu học">
          <ChoiceCard
            icon="clipboard-check"
            title={TEST_TITLE}
            description="Hán Lộ gợi ý cấp HSK và lộ trình phù hợp với trình độ hiện tại của bạn."
            meta="~15 phút · tối đa 20 câu"
            selected={choice === 'placement'}
            onPress={() => setChoice('placement')}
          />
          <ChoiceCard
            icon="book-open"
            title={planTitle(band)}
            description="Học ngay theo lộ trình của mục tiêu đã chọn: từ vựng, ngữ pháp và bài luyện tập."
            meta="Theo mục tiêu bạn đã chọn"
            selected={choice === 'plan'}
            onPress={() => setChoice('plan')}
          />
        </View>
      </Rise>
      <Rise index={2}>
        <Tip icon="lightbulb" text="Không chắc trình độ của mình? Làm bài xếp trình độ giúp lộ trình sát hơn, chỉ mất khoảng 15 phút." />
      </Rise>
    </OnboardingFrame>
  );
}

/** `.uxa-choice`. */
function ChoiceCard({
  icon,
  title,
  description,
  meta,
  selected,
  onPress,
}: {
  icon: IconName;
  title: string;
  description: string;
  meta: string;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { semantic } = useTheme();
  return (
    <RadioCard label={`${title}. ${description} ${meta}`} selected={selected} onPress={onPress} style={styles.card}>
      <View testID="choice-icon" style={[styles.cardIcon, selected && styles.cardIconOn]}>
        <Icon name={icon} size={24} color={semantic.textBrand} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.cardTitle, selected && styles.cardTitleOn]}>{title}</Text>
        <Text style={styles.cardDesc}>{description}</Text>
        <Text style={styles.cardMeta}>{meta}</Text>
      </View>
      {selected ? (
        <View style={styles.check}>
          <Icon name="check-circle" size={20} color={semantic.textBrand} />
        </View>
      ) : null}
    </RadioCard>
  );
}

/** `.tip`. */
function Tip({ icon, text }: { icon: IconName; text: string }) {
  const styles = useStyles();
  const { color } = useTheme();
  return (
    <View style={styles.tip} accessible>
      <Icon name={icon} size={24} color={color.amber500} />
      <Text style={styles.tipText}>{text}</Text>
    </View>
  );
}

function TextLink({ label, accent = false, onPress }: { label: string; accent?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.link}>
      <Text style={[styles.linkText, accent && styles.linkAccent]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles(({ semantic, card }) => ({
  flex: { flex: 1 },
  waiting: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  footer: { gap: space[2] },
  choices: { marginTop: 22, gap: space[3] },
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3], minHeight: 96, padding: space[4], borderRadius: radius.lg },
  cardIcon: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: semantic.surfaceFaint, alignItems: 'center', justifyContent: 'center' },
  // The chosen card is as mint as the tile.
  cardIconOn: { backgroundColor: semantic.surfaceCard },
  cardTitle: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  // Room for the tick in the corner.
  cardTitleOn: { paddingRight: 20 },
  cardDesc: { marginTop: 2, fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: semantic.textMuted },
  cardMeta: { marginTop: space[1], fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: semantic.textBrand },
  check: { position: 'absolute', top: space[3], right: space[3] },
  summary: {
    ...card,
    marginTop: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    padding: space[4],
    borderRadius: radius.lg,
  },
  summaryIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: semantic.surfaceFaint, alignItems: 'center', justifyContent: 'center' },
  summaryLabel: { fontFamily: font.sansBold, fontSize: fontSize.xs, color: semantic.textMuted },
  summaryValue: { fontFamily: font.sansBold, fontSize: fontSize.md, color: semantic.textStrong },
  info: {
    ...card,
    marginTop: 14,
    flexDirection: 'row',
    gap: 14,
    alignItems: 'flex-start',
    padding: space[4],
    borderRadius: 14,
  },
  infoTitle: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong },
  infoText: { marginTop: 4, fontFamily: font.sans, fontSize: 13, lineHeight: 20, color: semantic.textMuted },
  tip: {
    marginTop: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 22,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: semantic.surfaceBand,
  },
  tipText: { flex: 1, fontFamily: font.sans, fontSize: 13, lineHeight: 20, color: semantic.textMuted },
  link: { minHeight: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space[2] },
  linkText: { fontFamily: font.sansSemiBold, fontSize: fontSize.md, color: semantic.textStrong, textAlign: 'center' },
  linkAccent: { color: semantic.textBrand },
}));

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { requestJson } from '../../api/client';
import { makeStyles, useTheme, type Theme } from '../../theme/theme';
import { parseCurrentGoal } from '../../api/onboarding-contract';
import { useSession } from '../../auth/session-context';
import { NetworkError } from '../../auth/session';
import { routeAfterPlan } from '../../learn/onboarding-api';
import { useResource } from '../../learn/use-resource';
import { OnboardingFrame, useObStyles } from '../../onboarding/frame';
import { isPurpose } from '../../onboarding/goal-model';
import { RadioCard } from '../../onboarding/option';
import { savePlan, todayInVietnam } from '../../onboarding/plan-api';
import { REMINDER_COPY, REMINDER_TIMES } from '../../reminders/reminder-plan';
import { syncReminders } from '../../reminders/reminders';
import { useNotificationAccess } from '../../reminders/use-notification-access';
import { font, fontSize, MIN_TOUCH } from '../../theme/tokens';
import { ErrorAlert } from '../../ui/alert';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { PressScale } from '../../ui/press-scale';
import { Rise } from '../../ui/rise';
import { useAnnounce } from '../../ui/use-announce';
import { ScreenState, STATE_TEXT } from '../../ui/screen-state';

const MINUTES = [
  { value: 10, label: 'Khởi đầu', tip: 'Học 10 phút mỗi ngày là khởi đầu nhẹ nhàng để hình thành thói quen.' },
  { value: 15, label: 'Cân bằng', tip: 'Học 15 phút mỗi ngày giúp bạn nhớ lâu hơn và tiến bộ bền vững.' },
  { value: 30, label: 'Tăng tốc', tip: 'Học 30 phút mỗi ngày giúp bạn tăng tốc và lên cấp nhanh hơn.' },
];
const TIMES = REMINDER_TIMES;
const MESSAGES = {
  content_unavailable: 'Đã lưu mục tiêu nhưng cấp độ này chưa có bài học. Hãy chọn cấp độ khác.',
  level_unavailable: 'Cấp độ này chưa mở. Hãy chọn cấp độ khác.',
  conflict: 'Dữ liệu vừa thay đổi. Vui lòng thử lại.',
  failed: 'Chưa lưu được kế hoạch. Vui lòng thử lại.',
  offline: STATE_TEXT.offline,
} as const;

/** `.minute`: jade when picked; "Tăng tốc" (30) keeps its red; the rest navy. */
function minuteColor({ color, semantic }: Theme, value: number, chosen: number): string {
  if (value === chosen) return semantic.textBrand;
  if (value === 30) return color.cinnabar700;
  return semantic.textStrong;
}

/** onboarding-plan.html (step 3/5): minutes per day, time, reminder; saves goal + plan. */
export default function OnboardingPlan() {
  const obStyles = useObStyles();
  const styles = useStyles();
  const theme = useTheme();
  const { color, semantic } = theme;
  const session = useSession();
  const params = useLocalSearchParams<{ purpose?: string; band?: string; course?: string }>();
  const { data, status, retry } = useResource((s) => requestJson(s, '/onboarding/goals/current', parseCurrentGoal));
  const [minutes, setMinutes] = useState<number | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [reminder, setReminder] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const { ask, explanation } = useNotificationAccess();
  const [message, setMessage] = useState<keyof typeof MESSAGES | null>(null);

  const saved = data ?? null;
  const chosenMinutes =
    minutes ?? (saved && MINUTES.some((m) => m.value === saved.dailyMinutes) ? saved.dailyMinutes : 15);
  const tip = MINUTES.find((m) => m.value === chosenMinutes)?.tip;
  // Read out when the learner picks a pace, not on arrival.
  useAnnounce(minutes !== null ? (tip ?? null) : null);
  const chosenTime = time ?? saved?.reminderTime ?? '19:00';
  const chosenReminder = reminder ?? saved?.reminderEnabled ?? true;
  const purpose = isPurpose(params.purpose) ? params.purpose : (saved?.learningPurpose ?? 'communication');
  const band = Number(params.band) || saved?.targetBand || 3;

  const submit = async () => {
    setPending(true);
    setMessage(null);
    try {
      const result = await savePlan(session, {
        purpose,
        band,
        dailyMinutes: chosenMinutes,
        reminderEnabled: chosenReminder,
        reminderTime: chosenTime,
        today: todayInVietnam(),
      });
      if (result === 'ok') {
        // Q486: the permission is asked once the reminder is saved on; refused, the email goes on (Q485).
        if (chosenReminder) await ask(chosenTime);
        await syncReminders(session).catch(() => undefined);
        router.replace(await routeAfterPlan(session));
        return;
      }
      setMessage(result);
    } catch (error) {
      setMessage(error instanceof NetworkError ? 'offline' : 'failed');
    }
    setPending(false);
  };

  return (
    <OnboardingFrame
      step={3}
      back={params.course ? '/onboarding/course' : `/onboarding/goal?purpose=${purpose}&band=${band}`}
      title="Bạn muốn học mỗi ngày bao nhiêu phút?"
      subtitle="Duy trì thói quen nhỏ, đạt thành tựu lớn"
      footer={
        status !== 'loading' || data ? (
          <Button label={pending ? 'Đang lưu…' : 'Tiếp tục'} busy={pending} onPress={() => void submit()} />
        ) : null
      }
    >
      {status === 'loading' && !data ? (
        <ScreenState status={status} onRetry={retry} />
      ) : (
        <>
          <Rise index={1}>
            <View style={styles.minutes} accessibilityRole="radiogroup" accessibilityLabel="Số phút mỗi ngày">
              {MINUTES.map((m) => (
                <RadioCard
                  key={m.value}
                  label={`${m.value} phút, ${m.label}`}
                  selected={m.value === chosenMinutes}
                  onPress={() => setMinutes(m.value)}
                  style={styles.minute}
                >
                  <Text testID="minute-value" style={[styles.minuteValue, { color: minuteColor(theme, m.value, chosenMinutes) }]}>
                    {m.value}
                  </Text>
                  <Text style={[styles.minuteUnit, { color: minuteColor(theme, m.value, chosenMinutes) }]}>phút</Text>
                  <Text testID="minute-label" style={styles.minuteLabel}>
                    {m.label}
                  </Text>
                </RadioCard>
              ))}
            </View>
          </Rise>
          <Rise index={2}>
            <Text accessibilityRole="header" style={obStyles.h2}>
              Bạn muốn học vào lúc nào?
            </Text>
            {/* shortcut: chips instead of the mockup's <select>; no picker package on the dependency list. */}
            <View style={styles.times} accessibilityRole="radiogroup" accessibilityLabel="Giờ học mỗi ngày">
              {TIMES.map((t) => (
                <PressScale
                  key={t}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: t === chosenTime }}
                  onPress={() => setTime(t)}
                  style={[styles.time, t === chosenTime && styles.timeOn]}
                >
                  <Text style={[styles.timeText, t === chosenTime && styles.timeTextOn]}>{t}</Text>
                </PressScale>
              ))}
            </View>
          </Rise>
          <Rise index={3}>
            <View testID="plan-remind" style={styles.remind}>
              <Icon name="bell" size={25.6} color={semantic.textStrong} />
              <View style={styles.remindBody}>
                <Text style={styles.remindTitle}>Nhận nhắc nhở học tập</Text>
                {/* Q491 (M7.3): the phone reminds, not an email. */}
                <Text style={styles.remindSub}>{REMINDER_COPY.plan(chosenTime)}</Text>
              </View>
              <Switch
                accessibilityLabel="Nhận nhắc nhở học tập"
                value={chosenReminder}
                onValueChange={setReminder}
                // Android's default thumb is a teal-on-teal tint; the mockup thumb is white on jade.
                trackColor={{ true: semantic.trackOn, false: semantic.trackOff }}
                thumbColor={color.paper}
                ios_backgroundColor={semantic.trackOff}
              />
            </View>
            <View testID="plan-tip" style={styles.tip}>
              <Icon name="sparkles" size={24} color={color.amber500} />
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          </Rise>
          {message ? <ErrorAlert message={MESSAGES[message]} /> : null}
          {explanation}
          {message === 'content_unavailable' || message === 'level_unavailable' ? (
            <Button
              variant="outline-navy"
              label="Chọn cấp độ khác"
              onPress={() =>
                router.replace(params.course ? '/onboarding/course' : `/onboarding/goal?purpose=${purpose}&band=${band}`)
              }
            />
          ) : null}
        </>
      )}
    </OnboardingFrame>
  );
}

const useStyles = makeStyles(({ semantic, card }) => ({
  minutes: { marginTop: 30, flexDirection: 'row', gap: 10 },
  minute: { flex: 1, alignItems: 'center', gap: 2, paddingTop: 22, paddingBottom: 20, paddingHorizontal: 4 },
  minuteValue: { fontFamily: font.sansBold, fontSize: 45.6, lineHeight: 46, letterSpacing: -0.9 },
  minuteUnit: { fontFamily: font.sansSemiBold, fontSize: fontSize.base },
  minuteLabel: { marginTop: 12, fontFamily: font.sans, fontSize: 13, color: semantic.textMuted },
  times: { marginTop: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: {
    minHeight: MIN_TOUCH,
    minWidth: 72,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: semantic.borderControl,
    backgroundColor: semantic.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeOn: { borderColor: semantic.textBrand, backgroundColor: semantic.surfaceFaint },
  timeText: { fontFamily: font.sansMedium, fontSize: fontSize.base, color: semantic.textStrong },
  timeTextOn: { color: semantic.textBrand },
  remind: {
    ...card,
    marginTop: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 18,
    paddingLeft: 18,
    paddingRight: 10,
    borderRadius: 14,
  },
  remindBody: { flex: 1 },
  remindTitle: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: semantic.textStrong },
  remindSub: { fontFamily: font.sans, fontSize: fontSize.xs, color: semantic.textMuted },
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
}));

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { requestJson } from '../../api/client';
import { parseCurrentGoal } from '../../api/onboarding-contract';
import { useSession } from '../../auth/session-context';
import { NetworkError } from '../../auth/session';
import { useResource } from '../../learn/use-resource';
import { OnboardingFrame, obStyles } from '../../onboarding/frame';
import { isPurpose } from '../../onboarding/goal-model';
import { RadioCard } from '../../onboarding/option';
import { savePlan, todayInVietnam } from '../../onboarding/plan-api';
import { color, font, fontSize, MIN_TOUCH, semantic } from '../../theme/tokens';
import { ErrorAlert } from '../../ui/alert';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { ScreenState } from '../../ui/screen-state';

const MINUTES = [
  { value: 10, label: 'Khởi đầu', tip: 'Học 10 phút mỗi ngày là khởi đầu nhẹ nhàng để hình thành thói quen.' },
  { value: 15, label: 'Cân bằng', tip: 'Học 15 phút mỗi ngày giúp bạn nhớ lâu hơn và tiến bộ bền vững.' },
  { value: 30, label: 'Tăng tốc', tip: 'Học 30 phút mỗi ngày giúp bạn tăng tốc và lên cấp nhanh hơn.' },
];
const TIMES = ['06:30', '07:00', '12:00', '18:00', '19:00', '20:00', '21:00', '22:00'];
const MESSAGES = {
  content_unavailable: 'Đã lưu mục tiêu nhưng cấp độ này chưa có bài học. Hãy chọn cấp độ khác.',
  level_unavailable: 'Cấp độ này chưa mở. Hãy chọn cấp độ khác.',
  conflict: 'Dữ liệu vừa thay đổi. Vui lòng thử lại.',
  failed: 'Chưa lưu được kế hoạch. Vui lòng thử lại.',
  offline: 'Không kết nối được. Kiểm tra mạng rồi thử lại.',
} as const;

/** onboarding-plan.html (step 3/5): minutes per day, time, reminder; saves goal + plan. */
export default function OnboardingPlan() {
  const session = useSession();
  const params = useLocalSearchParams<{ purpose?: string; band?: string; course?: string }>();
  const { data, status, retry } = useResource((s) => requestJson(s, '/onboarding/goals/current', parseCurrentGoal));
  const [minutes, setMinutes] = useState<number | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [reminder, setReminder] = useState<boolean | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<keyof typeof MESSAGES | null>(null);

  const saved = data ?? null;
  const chosenMinutes =
    minutes ?? (saved && MINUTES.some((m) => m.value === saved.dailyMinutes) ? saved.dailyMinutes : 15);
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
        router.replace('/home');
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
          <Button label={pending ? 'Đang lưu…' : 'Tiếp tục'} disabled={pending} onPress={() => void submit()} />
        ) : null
      }
    >
      {status === 'loading' && !data ? (
        <ScreenState status={status} onRetry={retry} />
      ) : (
        <>
          <View style={styles.minutes} accessibilityRole="radiogroup" accessibilityLabel="Số phút mỗi ngày">
            {MINUTES.map((m) => (
              <RadioCard
                key={m.value}
                label={`${m.value} phút, ${m.label}`}
                selected={m.value === chosenMinutes}
                onPress={() => setMinutes(m.value)}
                style={styles.minute}
              >
                <Text style={styles.minuteValue}>{m.value}</Text>
                <Text style={styles.minuteUnit}>phút</Text>
                <Text style={styles.minuteLabel}>{m.label}</Text>
              </RadioCard>
            ))}
          </View>
          <Text accessibilityRole="header" style={obStyles.h2}>
            Bạn muốn học vào lúc nào?
          </Text>
          {/* shortcut: chips instead of the mockup's <select>; no picker package on the dependency list. */}
          <View style={styles.times} accessibilityRole="radiogroup" accessibilityLabel="Giờ học mỗi ngày">
            {TIMES.map((t) => (
              <Pressable
                key={t}
                accessibilityRole="radio"
                accessibilityState={{ checked: t === chosenTime }}
                onPress={() => setTime(t)}
                style={[styles.time, t === chosenTime && styles.timeOn]}
              >
                <Text style={[styles.timeText, t === chosenTime && styles.timeTextOn]}>{t}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.remind}>
            <Icon name="bell" size={22} color={color.navy900} />
            <View style={styles.remindBody}>
              <Text style={styles.remindTitle}>Nhận nhắc nhở học tập</Text>
              <Text style={styles.remindSub}>Nhắc nhở sẽ được gửi khi tính năng ra mắt</Text>
            </View>
            <Switch
              accessibilityLabel="Nhận nhắc nhở học tập"
              value={chosenReminder}
              onValueChange={setReminder}
              trackColor={{ true: color.jade600, false: color.sand400 }}
            />
          </View>
          <View style={obStyles.note} accessibilityLiveRegion="polite">
            <Icon name="sparkles" size={18} color={color.jade700} />
            <Text style={obStyles.noteText}>{MINUTES.find((m) => m.value === chosenMinutes)?.tip}</Text>
          </View>
          {message ? <ErrorAlert message={MESSAGES[message]} /> : null}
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

const styles = StyleSheet.create({
  minutes: { marginTop: 22, flexDirection: 'row', gap: 10 },
  minute: { flex: 1, alignItems: 'center', gap: 2 },
  minuteValue: { fontFamily: font.sansBold, fontSize: 28, color: color.navy900 },
  minuteUnit: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
  minuteLabel: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.jade800 },
  times: { marginTop: 14, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: {
    minHeight: MIN_TOUCH,
    minWidth: 72,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: semantic.borderDefault,
    backgroundColor: semantic.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeOn: { borderColor: color.jade600, backgroundColor: color.jade50 },
  timeText: { fontFamily: font.sansMedium, fontSize: fontSize.base, color: color.navy900 },
  timeTextOn: { color: color.jade800 },
  remind: { marginTop: 22, flexDirection: 'row', alignItems: 'center', gap: 12 },
  remindBody: { flex: 1 },
  remindTitle: { fontFamily: font.sansSemiBold, fontSize: fontSize.base, color: color.navy900 },
  remindSub: { fontFamily: font.sans, fontSize: fontSize.sm, color: semantic.textMuted },
});

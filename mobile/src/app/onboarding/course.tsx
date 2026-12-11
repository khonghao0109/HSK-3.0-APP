import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { requestJson } from '../../api/client';
import { parseCourseList, parseEnrollment, type CourseSummary } from '../../api/learning-contract';
import { useSession } from '../../auth/session-context';
import { useResource } from '../../learn/use-resource';
import { OnboardingFrame, obStyles } from '../../onboarding/frame';
import { Radio, RadioCard } from '../../onboarding/option';
import { color, font, fontSize } from '../../theme/tokens';
import { ErrorAlert } from '../../ui/alert';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { ScreenState, StateBlock } from '../../ui/screen-state';

const RECOMMENDED = 'HSK3_TOPIC';

function defaultCourse(courses: CourseSummary[]): string | null {
  return (
    courses.find((c) => c.isCurrent)?.code ??
    courses.find((c) => c.code === RECOMMENDED)?.code ??
    courses[0]?.code ??
    null
  );
}

/** onboarding-course.html (step 1/5). */
export default function OnboardingCourse() {
  const session = useSession();
  const { data, status, retry } = useResource((s) => requestJson(s, '/learning/courses', parseCourseList));
  const [picked, setPicked] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const courses = data ?? [];
  const selected = picked ?? defaultCourse(courses);
  const selectedCourse = courses.find((c) => c.code === selected);
  // F6 (Q362, ADR-009 §4), like the web: every course but a topic course skips the goal screen.
  const skipsGoal = selectedCourse !== undefined && selectedCourse.kind !== 'topic';

  const next = async () => {
    if (!selectedCourse) return;
    setPending(true);
    setError(null);
    try {
      await requestJson(session, '/learning/current-course', parseEnrollment, {
        method: 'PUT',
        body: { courseCode: selectedCourse.code },
      });
      router.replace(
        skipsGoal
          ? `/onboarding/plan?purpose=hsk_exam&band=1&course=${encodeURIComponent(selectedCourse.code)}`
          : '/onboarding/goal',
      );
    } catch {
      setPending(false);
      setError('Chưa chọn được khoá. Vui lòng thử lại.');
    }
  };

  return (
    <OnboardingFrame
      step={1}
      back={null}
      title="Bạn muốn bắt đầu với khoá nào?"
      subtitle="Chọn một khoá để học trước. Có thể theo thêm hoặc đổi khoá bất cứ lúc nào."
      footer={
        courses.length > 0 ? (
          <Button label="Tiếp tục" disabled={pending || !selectedCourse} onPress={() => void next()} />
        ) : null
      }
    >
      {!data ? (
        <ScreenState status={status} onRetry={retry} />
      ) : courses.length === 0 ? (
        <StateBlock icon="layers" text="Chưa có khoá học nào mở. Vui lòng quay lại sau." />
      ) : (
        <>
          <View style={styles.list} accessibilityRole="radiogroup" accessibilityLabel="Khoá học">
            {courses.map((course) => {
              const on = course.code === selected;
              return (
                <RadioCard key={course.code} label={course.title} selected={on} onPress={() => setPicked(course.code)}>
                  <View style={styles.row}>
                    <View testID="course-icon" style={styles.icon}>
                      <Icon name={course.kind === 'textbook' ? 'book-open' : 'layers'} size={22} color={color.navy900} />
                    </View>
                    <View style={styles.body}>
                      {course.code === RECOMMENDED ? (
                        <View testID="course-rec" style={styles.rec}>
                          <Text style={styles.recText}>Gợi ý cho người mới</Text>
                        </View>
                      ) : null}
                      <Text style={styles.name}>{course.title}</Text>
                      {course.description ? <Text style={styles.desc}>{course.description}</Text> : null}
                    </View>
                    <Radio selected={on} />
                  </View>
                </RadioCard>
              );
            })}
          </View>
          <View testID="ob-note" style={obStyles.note} accessibilityLiveRegion="polite">
            <Icon name="info" size={18} color={color.jade800} />
            <Text style={obStyles.noteText}>
              {selectedCourse?.kind === 'textbook'
                ? 'Bước tiếp theo: chọn thời gian học mỗi ngày (khoá giáo trình không hỏi cấp HSK 3.0).'
                : skipsGoal
                  ? 'Bước tiếp theo: chọn thời gian học mỗi ngày (khoá chuyên ngành không hỏi cấp HSK 3.0).'
                  : 'Bước tiếp theo: chọn cấp HSK mục tiêu.'}
            </Text>
          </View>
          {error ? <ErrorAlert message={error} /> : null}
        </>
      )}
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  list: { marginTop: 20, gap: 12 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  icon: { width: 44, height: 44, borderRadius: 12, backgroundColor: color.navy100, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 3, alignItems: 'flex-start' },
  rec: { paddingHorizontal: 8, paddingVertical: 1, borderRadius: 999, backgroundColor: color.amber100 },
  recText: { fontFamily: font.sansSemiBold, fontSize: fontSize.xs, color: color.amberText },
  name: { fontFamily: font.sansBold, fontSize: fontSize.base, color: color.navy900 },
  desc: { fontFamily: font.sans, fontSize: fontSize.sm, lineHeight: 19, color: color.stone700 },
});

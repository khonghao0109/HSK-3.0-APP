/**
 * One "Đơn vị học" of a lesson, step by step (web topic-unit-flow / vocabulary-unit-flow, M7.7b Pha 2a):
 * Từ vựng = one card per word (vu-card), Ngữ pháp = one card per point (grammar-point),
 * Bài khoá = the whole text (key-text). The last step opens the result (unit-complete), which saves
 * the topic as done. The "chọn nghĩa" quiz and drills of Từ vựng belong to Pha 2c.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { LessonAudioProvider } from '../../audio/lesson-audio';
import { useSession } from '../../auth/session-context';
import { completeTopic, isExercisesRequired, loadLesson } from '../../learn/lesson-progress';
import { lessonUnits, nextUnit, type LessonUnit } from '../../learn/lesson-units';
import { unitBlocks } from '../../learn/topic-blocks';
import { useResource } from '../../learn/use-resource';
import { color, font, fontSize, MIN_TOUCH, radius, semantic, space } from '../../theme/tokens';
import { Button } from '../../ui/button';
import { Icon } from '../../ui/icon';
import { openUnit } from '../../ui/lesson-units-list';
import { ProgressBar } from '../../ui/progress';
import { ScreenState, StateBlock } from '../../ui/screen-state';
import { GrammarCard, KeyText, WordCard } from '../../ui/unit-blocks';

type Loaded = NonNullable<Awaited<ReturnType<typeof loadLesson>>>;

// Pops back to the lesson underneath; only without one in the stack does the lesson replace the unit.
const backToLesson = (lessonId: number) => router.dismissTo({ pathname: '/lesson/[id]', params: { id: String(lessonId) } });

export default function UnitScreen() {
  const params = useLocalSearchParams<{ topicId: string; lessonId: string }>();
  const topicId = Number(params.topicId);
  const lessonId = Number(params.lessonId);
  const { data, status, retry } = useResource((session) => loadLesson(session, lessonId));

  let content;
  if (status !== 'ready') content = <ScreenState status={status} onRetry={retry} />;
  else {
    const unit = data ? lessonUnits({ ...data.activity, words: data.words }, data.activity.state === 'locked').find((u) => u.topicId === topicId) : undefined;
    content =
      data && unit && !unit.locked ? (
        <UnitFlow key={topicId} data={data} unit={unit} lessonId={lessonId} />
      ) : (
        <StateBlock icon="book-open" title="Không mở được đơn vị học" text="Đơn vị này không tồn tại hoặc chưa mở.">
          <Button label="Về bài" variant="outline" size="md" onPress={() => backToLesson(lessonId)} />
        </StateBlock>
      );
  }
  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <StatusBar style="dark" />
      <LessonAudioProvider>{content}</LessonAudioProvider>
    </SafeAreaView>
  );
}

function UnitFlow({ data, unit, lessonId }: { data: Loaded; unit: LessonUnit; lessonId: number }) {
  const topic = data.activity.topics.find((t) => t.id === unit.topicId);
  const [index, setIndex] = useState(0);
  if (!topic) return null;
  const title = `${unit.title} · ${data.activity.lesson.title}`;
  const words = data.words.filter((word) => word.topicId === topic.id);
  const points = unit.kind === 'grammar' ? unitBlocks('grammar', topic.content) : [];
  // A Bài khoá, or an old grammar topic with only text blocks (the web shows those on its Ngữ pháp page, Q175).
  const passage = unit.kind === 'key_text' || (unit.kind === 'grammar' && points.length === 0) ? unitBlocks('key_text', topic.content) : [];
  const isGrammar = points.length > 0;
  const isPassage = passage.length > 0;
  const total = unit.kind === 'vocabulary' ? words.length : isPassage ? 1 : points.length;

  // Nothing to show: no step, so nothing is ever saved for it.
  if (total === 0) {
    return (
      <StateBlock icon="book-open" title="Đơn vị này chưa có nội dung" text="Bạn có thể quay lại bài học.">
        <Button label="Về bài" variant="outline" size="md" onPress={() => backToLesson(lessonId)} />
      </StateBlock>
    );
  }
  if (index >= total) {
    // The next unit as it will be once this one is done (web topic-unit-view.tsx).
    const topics = data.activity.topics.map((item) =>
      item.id === topic.id ? { ...item, progress: { status: 'done' as const, completionPercent: 100 } } : item,
    );
    const units = lessonUnits({ ...data.activity, topics, words: data.words }, false);
    return <UnitResult title={title} lessonId={lessonId} topicId={topic.id} next={nextUnit(units, topic.id)} />;
  }
  const shown = index + 1;
  return (
    <View style={styles.flex}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Thoát về bài học" onPress={() => backToLesson(lessonId)} style={styles.iconBtn}>
          <Icon name="x" size={22} strokeWidth={2} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.count} accessibilityLabel={`Bước ${shown} trên ${total}`}>{`${shown}/${total}`}</Text>
      </View>
      <View style={styles.progress}>
        <View style={styles.flex}>
          <ProgressBar label="Tiến độ đơn vị" value={Math.round((shown / total) * 100)} />
        </View>
        <Text style={styles.progressCount} importantForAccessibility="no">{`${shown}/${total}`}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.main}>
        {unit.kind === 'vocabulary' && words[index] ? <WordCard word={words[index]} /> : null}
        {isGrammar && points[index] ? <GrammarCard point={points[index]} index={index} total={points.length} /> : null}
        {isPassage ? <KeyText blocks={passage} /> : null}
      </ScrollView>
      <View style={styles.foot}>
        {isGrammar || isPassage ? (
          <Button label="Về bài" variant="outline" size="md" style={styles.flex} onPress={() => backToLesson(lessonId)} />
        ) : null}
        <Button
          label={isGrammar ? 'Đã hiểu' : isPassage ? 'Hoàn thành' : 'Tiếp'}
          size="md"
          trailing={isGrammar || isPassage ? 'check' : 'arrow-right'}
          style={styles.flex}
          onPress={() => setIndex((value) => value + 1)}
        />
      </View>
    </View>
  );
}

type Save = 'saving' | 'saved' | 'failed' | 'exercises';

/** unit-complete.html: saves the topic once; "Về bài" and "Đơn vị tiếp" wait for the save. */
export function UnitResult({ title, lessonId, topicId, next }: { title: string; lessonId: number; topicId: number; next: LessonUnit | null }) {
  const session = useSession();
  const [save, setSave] = useState<Save>('saving');
  const [attempt, setAttempt] = useState(0);
  // One write per attempt, even if the effect runs twice.
  const sent = useRef(-1);
  useEffect(() => {
    if (sent.current === attempt) return;
    sent.current = attempt;
    setSave('saving');
    completeTopic(session, lessonId, topicId).then(
      () => setSave('saved'),
      (error: unknown) => setSave(isExercisesRequired(error) ? 'exercises' : 'failed'),
    );
  }, [attempt, session, lessonId, topicId]);
  const busy = save === 'saving';
  // The navy result fills the safe areas too (unit-complete.html has no cream strips).
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.result, { marginTop: -insets.top, marginBottom: -insets.bottom, paddingTop: insets.top + space[5], paddingBottom: insets.bottom + space[5] }]}>
      <StatusBar style="light" />
      <Text style={styles.kicker}>Bạn đã hoàn thành đơn vị học</Text>
      <Text accessibilityRole="header" style={styles.resultTitle}>
        {title}
      </Text>
      {save === 'failed' ? (
        <View style={styles.failed} accessibilityRole="alert">
          <Text style={styles.failedText}>Chưa lưu được tiến độ.</Text>
          <Button label="Thử lại" size="md" variant="outline" onPress={() => setAttempt((value) => value + 1)} />
        </View>
      ) : null}
      {/* shortcut: mobile has no exercises yet, so such a unit cannot be saved here; Pha 2b replaces this with the exercises. */}
      {save === 'exercises' ? (
        <View style={styles.failed} accessible accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Text style={styles.failedText}>Đơn vị này còn bài tập. Bài tập trên ứng dụng sẽ có ở bản sau; bạn có thể làm trên web.</Text>
        </View>
      ) : null}
      <View style={styles.actions}>
        <Button
          label="Về bài"
          size="md"
          variant="outline"
          disabled={busy}
          style={[styles.flex, styles.resultBtn]}
          onPress={() => backToLesson(lessonId)}
        />
        {next && save !== 'exercises' ? (
          <Button
            label="Đơn vị tiếp"
            size="md"
            trailing="arrow-right"
            disabled={busy}
            style={[styles.flex, styles.resultBtn]}
            onPress={() => {
              router.back();
              openUnit(lessonId, next);
            }}
          />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: semantic.surfaceCanvas },
  flex: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: space[1] },
  iconBtn: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: font.sansBold, fontSize: fontSize.lg, color: semantic.textStrong },
  count: { minWidth: MIN_TOUCH, textAlign: 'right', paddingRight: space[2], fontFamily: font.sansBold, fontSize: fontSize.sm, color: semantic.textStrong },
  progress: { flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4] },
  progressCount: { fontFamily: font.sansBold, fontSize: fontSize.sm, color: semantic.textStrong },
  main: { padding: space[4], paddingBottom: space[6], gap: space[4] },
  foot: { flexDirection: 'row', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3] },
  result: { flex: 1, backgroundColor: color.navy900, padding: space[5], justifyContent: 'center', gap: space[3] },
  kicker: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: '#ffffff' },
  resultTitle: { fontFamily: font.sansBold, fontSize: 19.5, color: '#ffffff' },
  failed: { gap: space[2], padding: space[3], borderRadius: radius.md, backgroundColor: color.red100 },
  failedText: { fontFamily: font.sansSemiBold, fontSize: fontSize.sm, color: color.alertErrorText },
  actions: { flexDirection: 'row', gap: space[3], marginTop: space[4] },
  resultBtn: { minHeight: 48, borderRadius: 10 },
});
